import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type AzureTableClient,
  AzureTableStorageAdapter,
  runPersistenceAdapterComplianceTests,
  StampRallyServer,
} from "../src/index.js";

type Actions = Parameters<AzureTableClient["submitTransaction"]>[0];
type Stored = Actions[number][1] & { etag: string };

function createTable() {
  const rows = new Map<string, Stored>();
  let revision = 0;
  const table: AzureTableClient = {
    async getEntity(partition, key) {
      const row = rows.get(`${partition}/${key}`);
      if (row === undefined) throw { statusCode: 404 };
      return row;
    },
    async submitTransaction(actions) {
      const pending = new Map<string, Stored>();
      for (const [method, entity, , options] of actions) {
        const { partitionKey, rowKey } = entity;
        const id = `${partitionKey}/${rowKey}`;
        const current = rows.get(id);
        if (method === "create" && current) throw { statusCode: 409 };
        if (method === "update" && current?.etag !== options?.etag) throw { statusCode: 412 };
        if (partitionKey !== actions[0]?.[1].partitionKey || pending.has(id))
          throw new Error("Invalid entity group.");
        pending.set(id, { ...entity, etag: String(++revision) });
      }
      for (const [id, row] of pending) rows.set(id, row);
      return { subResponses: [...pending.values()].map(({ etag }) => ({ etag, status: 204 })) };
    },
    async deleteEntity(partition, key, { etag }) {
      const id = `${partition}/${key}`;
      if (rows.get(id)?.etag !== etag) throw { statusCode: 412 };
      rows.delete(id);
    },
  };
  return { table, rows, adapter: new AzureTableStorageAdapter(table) };
}

afterEach(() => vi.useRealTimers());

describe("AzureTableStorageAdapter", () => {
  it("distinguishes a missing entity from an unavailable table and rejects malformed counts", async () => {
    const { table, adapter } = createTable();
    const get = vi.spyOn(table, "getEntity");
    get.mockRejectedValueOnce({ statusCode: 404, details: { errorCode: "TableNotFound" } });
    await expect(adapter.getUserState("walk", "alice")).rejects.toThrow("Failed to read");
    get.mockRejectedValueOnce({ statusCode: 404, details: { errorCode: "ResourceNotFound" } });
    expect(await adapter.getUserState("walk", "alice")).toBeNull();
    get.mockResolvedValueOnce({ etag: "1", payload: "-1" });
    await expect(adapter.getRewardStock("walk", "gift")).rejects.toThrow(
      "Invalid Azure Table count",
    );
  });

  it("satisfies the persistence contract, including a race for the last shared item", async () => {
    await runPersistenceAdapterComplianceTests(async () => createTable().adapter);
  });

  it("isolates rallies, expires results and cannot release another owner's lock", async () => {
    vi.useFakeTimers();
    const { table, adapter } = createTable();
    const other = new AzureTableStorageAdapter(table);
    expect(await adapter.acquireLock("a/b", "k", 1000)).toBe(true);
    expect(await other.acquireLock("a/b", "k", 1000)).toBe(false);
    expect(await other.acquireLock("a%2Fb", "k", 1000)).toBe(true);
    await adapter.saveIdempotentResult("a/b", "id", { ok: true }, 1000);
    expect(await other.getIdempotentResult("a/b", "id")).toEqual({ ok: true });
    expect(await other.getIdempotentResult("a%2Fb", "id")).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(await other.getIdempotentResult("a/b", "id")).toBeNull();
    expect(await adapter.acquireLock("a/b", "k", 1000)).toBe(false);
    expect(await other.acquireLock("a/b", "k", 1000)).toBe(true);
    await adapter.releaseLock("a/b", "k");
    expect(await adapter.acquireLock("a/b", "k", 1000)).toBe(false);
    await other.releaseLock("a/b", "k");
    expect(await adapter.acquireLock("a/b", "k", 1000)).toBe(true);
  });

  it("persists successful and rejected server operations once without their proofs", async () => {
    const { table, adapter, rows } = createTable();
    const config = {
      id: "walk",
      title: "Walk",
      version: "1",
      spots: [
        {
          id: "gate",
          orderIndex: 0,
          name: "Gate",
          conditions: [{ type: "qr", secretToken: "valid-input" }],
        },
      ],
      rewards: [
        {
          id: "gift",
          title: "Gift",
          type: "digital",
          redemptionMethod: "server_claim",
          requiredStampCount: 1,
          stockLimit: 2,
        },
      ],
    } as const;
    const server = new StampRallyServer(config, adapter);
    const request = {
      rallyId: config.id,
      spotId: "gate",
      context: { type: "qr", token: "valid-input" },
      idempotencyKey: "visit",
    } as const;
    const invalid = { ...request, context: { ...request.context, token: "invalid-input" } };
    expect((await server.checkIn(invalid, "bob")).ok).toBe(false);
    expect((await server.checkIn(request, "bob")).ok).toBe(false);
    expect(await adapter.getUserState(config.id, "bob")).toBeNull();
    const checked = await server.checkIn(request, "alice");
    expect(checked.ok).toBe(true);
    const claim = { rallyId: config.id, rewardId: "gift", idempotencyKey: "claim" };
    const claimed = await server.claimReward(claim, "alice");
    expect(claimed.ok).toBe(true);
    const reopened = new StampRallyServer(config, new AzureTableStorageAdapter(table));
    expect(await reopened.claimReward(claim, "alice")).toEqual(claimed);
    expect(await adapter.getUserClaimCount(config.id, "alice", "gift")).toBe(1);
    expect(await adapter.getRewardStock(config.id, "gift")).toBe(1);
    const entities = [...rows.values()];
    expect(entities.filter(({ rowKey }) => rowKey.startsWith("audit:"))).toHaveLength(3);
    expect(JSON.stringify(entities)).not.toContain("-input");
    expect(await adapter.decrementRewardStock(config.id, "gift")).toEqual({
      success: true,
      remainingStock: 0,
    });
    expect((await adapter.decrementRewardStock(config.id, "gift")).success).toBe(false);
  });

  it("submits one atomic batch and propagates failed writes without exposing service details", async () => {
    const { table, adapter, rows } = createTable();
    const submit = vi
      .spyOn(table, "submitTransaction")
      .mockRejectedValueOnce(new Error("private details"));
    const rallyId = "walk";
    const userId = "user";
    const timestamp = "2026-01-01T00:00:00.000Z";
    const params = {
      rallyId,
      userId,
      timestamp: Date.parse(timestamp),
      spotId: "gate",
      idempotencyKey: "check",
      initialUserState: { rallyId, userId, records: [], rewards: [], updatedAt: timestamp },
    };
    const outcome = await adapter.executeCheckInTransaction(params, ({ userState }) => ({
      nextUserState: userState,
      result: { ok: true },
      auditLog: {
        id: "audit",
        timestamp,
        rallyId,
        userId,
        resourceId: "gate",
        idempotencyKey: "check",
        action: "CHECK_IN",
        status: "SUCCESS",
      },
    }));
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0]?.[0]).toHaveLength(3);
    expect(outcome.success).toBe(false);
    expect(outcome.error).not.toContain("private details");
    expect(rows.size).toBe(0);
  });
});
