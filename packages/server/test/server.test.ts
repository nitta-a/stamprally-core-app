import { type AdminRallyConfig, toPublicConfig, type UserRallyState } from "@stamprally/core";
import { describe, expect, it, vi } from "vitest";
import {
  InMemoryServerPersistenceAdapter,
  runPersistenceAdapterComplianceTests,
  StampRallyServer,
} from "../src/index.js";

const config: AdminRallyConfig = {
  id: "rally",
  version: "1",
  title: "Rally",
  spots: [
    { id: "s1", orderIndex: 0, name: "Spot", conditions: [{ type: "passcode", code: "OPEN" }] },
  ],
  rewards: [
    {
      id: "r1",
      title: "Reward",
      type: "digital",
      redemptionMethod: "server_claim",
      requiredStampCount: 1,
      stockLimit: 1,
      userClaimLimit: 1,
      digitalContentUrl: "https://private.invalid",
    },
  ],
};
describe("StampRallyServer", () => {
  it("preserves a concurrent reward claim while verifying a check-in", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const first = new StampRallyServer(config, persistence);
    const user = "alice";
    const rallyId = config.id;
    const context = { type: "passcode", code: "OPEN" } as const;
    await first.checkIn({ rallyId, spotId: "s1", context, idempotencyKey: "s1" }, user);
    const condition = { type: "custom", validatorName: "verify" } as const;
    const spot = { id: "s2", name: "Second", orderIndex: 1, conditions: [condition] };
    const second = new StampRallyServer(
      { ...config, spots: [...config.spots, spot] },
      persistence,
      {
        customValidators: {
          verify: async () => {
            const claim = { rallyId, rewardId: "r1", idempotencyKey: "claim" };
            return (await first.claimReward(claim, user)).ok;
          },
        },
      },
    );
    const visit = {
      rallyId,
      spotId: "s2",
      idempotencyKey: "s2",
      context: { type: "custom", value: "s2" },
    } as const;
    expect((await second.checkIn(visit, user)).ok).toBe(true);
    const final = await persistence.getUserState(rallyId, user);
    expect(final?.records).toHaveLength(2);
    expect(final?.rewards[0]?.status).toBe("CONSUMED");
  });

  it("retains hidden stamps through check-ins and reevaluates rewards on configuration changes", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const spots = ["a", "b", "c"].map((id, orderIndex) => ({
      id,
      name: id,
      orderIndex,
      conditions: [],
    }));
    const rewards = config.rewards.map((reward) => ({
      ...reward,
      requiredStampCount: 2,
      stockLimit: 2,
      userClaimLimit: 2,
    }));
    const all = new StampRallyServer({ ...config, spots, rewards }, persistence);
    const subset = new StampRallyServer({ ...config, spots: spots.slice(1), rewards }, persistence);
    const visit = (server: StampRallyServer, spotId: string) =>
      server.checkIn(
        {
          rallyId: config.id,
          spotId,
          idempotencyKey: spotId,
          context: { type: "passcode", code: "visit" },
        },
        "user",
      );
    await visit(all, "a");
    const next = await visit(subset, "b");
    expect(next).toMatchObject({ ok: true, state: { rewards: [{ status: "LOCKED" }] } });
    expect((await persistence.getUserState(config.id, "user"))?.records).toHaveLength(2);
    expect((await all.sync(config.id, "user")).rewards[0]?.status).toBe("AVAILABLE");
    const request = { rallyId: config.id, rewardId: "r1", idempotencyKey: "subset" };
    expect((await subset.claimReward(request, "user")).ok).toBe(false);
    expect((await all.claimReward({ ...request, idempotencyKey: "all" }, "user")).ok).toBe(true);
    const repeat = { ...request, idempotencyKey: "repeat" };
    expect((await subset.claimReward(repeat, "user")).ok).toBe(false);
    expect(await persistence.getUserClaimCount(config.id, "user", "r1")).toBe(1);
  });

  it("checks availability using server time, not the request time", async () => {
    const timed: AdminRallyConfig = {
      ...config,
      availability: { startsAt: "2026-01-02T00:00:00Z" },
    };
    const server = new StampRallyServer(timed, new InMemoryServerPersistenceAdapter(), {
      now: () => "2026-01-01T00:00:00Z",
    });
    const result = await server.checkIn(
      {
        rallyId: "rally",
        spotId: "s1",
        context: { type: "passcode", code: "OPEN" },
        idempotencyKey: "closed",
        now: "2026-01-03T00:00:00Z",
      },
      "user",
    );
    expect(result).toMatchObject({ ok: false, code: "RALLY_UNAVAILABLE" });
    const closed: AdminRallyConfig = {
      ...config,
      spots: config.spots.map((spot) => ({
        ...spot,
        availability: { timezone: "UTC", weekly: [] },
      })),
    };
    const closedServer = new StampRallyServer(closed, new InMemoryServerPersistenceAdapter());
    const closedResult = await closedServer.checkIn(
      {
        rallyId: "rally",
        spotId: "s1",
        context: { type: "passcode", code: "OPEN" },
        idempotencyKey: "closed-spot",
      },
      "user",
    );
    expect(closedResult).toMatchObject({ ok: false, code: "SPOT_UNAVAILABLE" });
  });
  it("applies a trusted auth context over a caller-supplied userId", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(config, persistence);
    const result = await server.checkIn(
      {
        rallyId: "rally",
        userId: "attacker",
        spotId: "s1",
        context: { type: "passcode", code: "OPEN" },
        idempotencyKey: "trusted-context",
      },
      { authenticatedUserId: "trusted-user", sessionId: "session-1" },
    );
    expect(result.ok).toBe(true);
    expect(result.ok && result.state.userId).toBe("trusted-user");
    expect(await persistence.getUserState("rally", "attacker")).toBeNull();
  });

  it("accepts any matching check-in condition on a multi-condition spot", async () => {
    const multiConfig: AdminRallyConfig = {
      ...config,
      spots: [
        {
          id: "s1",
          orderIndex: 0,
          name: "Spot",
          conditions: [
            { type: "qr", secretToken: "QR-TOKEN" },
            { type: "passcode", code: "FALLBACK" },
          ],
        },
      ],
    };
    const server = new StampRallyServer(multiConfig, new InMemoryServerPersistenceAdapter());
    const result = await server.checkIn(
      {
        rallyId: "rally",
        spotId: "s1",
        context: { type: "passcode", code: "FALLBACK" },
        idempotencyKey: "fallback-passcode",
      },
      "user-1",
    );
    expect(result.ok).toBe(true);
  });

  it("unlocks rewards whose stamp conditions are met by the check-in", async () => {
    const stampConfig: AdminRallyConfig = {
      ...config,
      spots: [
        ...config.spots,
        {
          id: "s2",
          orderIndex: 1,
          name: "Spot 2",
          conditions: [{ type: "passcode", code: "TWO" }],
        },
      ],
      rewards: [
        {
          id: "s2-badge",
          title: "Spot 2 badge",
          type: "digital",
          redemptionMethod: "server_claim",
          requiredStampCount: 1,
          conditions: [{ type: "stamps", stampIds: ["s2"] }],
        },
      ],
    };
    const server = new StampRallyServer(stampConfig, new InMemoryServerPersistenceAdapter());
    const first = await server.checkIn(
      {
        rallyId: "rally",
        spotId: "s1",
        context: { type: "passcode", code: "OPEN" },
        idempotencyKey: "stamp-condition-s1",
      },
      "user-1",
    );
    expect(first.ok && first.state.rewards[0]?.status).toBe("LOCKED");
    const second = await server.checkIn(
      {
        rallyId: "rally",
        spotId: "s2",
        context: { type: "passcode", code: "TWO" },
        idempotencyKey: "stamp-condition-s2",
      },
      "user-1",
    );
    expect(second.ok && second.state.rewards[0]?.status).toBe("AVAILABLE");
    const claim = await server.claimReward(
      { rallyId: "rally", rewardId: "s2-badge", idempotencyKey: "stamp-condition-claim" },
      "user-1",
    );
    expect(claim.ok).toBe(true);
  });

  it("uses the trusted auth context for syncProgress", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(config, persistence);
    await server.checkIn({
      rallyId: "rally",
      userId: "trusted-user",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "trusted-sync-check",
    });
    const result = await server.syncProgress(
      { rallyId: "rally", userId: "attacker" },
      { authenticatedUserId: "trusted-user" },
    );
    expect(result.currentState.userId).toBe("trusted-user");
    expect(result.currentState.records).toHaveLength(1);
    expect(await persistence.getUserState("rally", "attacker")).toBeNull();
  });

  it("applies the trusted identity to every operation in a sync batch", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(config, persistence);
    const result = await server.syncProgress(
      {
        rallyId: "rally",
        userId: "attacker",
        operations: [
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              userId: "attacker",
              spotId: "s1",
              context: { type: "passcode", code: "OPEN" },
              idempotencyKey: "batch-check-in",
            },
          },
        ],
      },
      { authenticatedUserId: "trusted-user" },
    );
    expect(result.currentState.userId).toBe("trusted-user");
    expect(result.currentState.records).toHaveLength(1);
    expect(await persistence.getUserState("rally", "attacker")).toBeNull();
  });

  it("contains an unexpected operation exception and continues the batch", async () => {
    const batchConfig = {
      ...config,
      spots: [
        { id: "s1", orderIndex: 0, name: "Broken", conditions: [] },
        { id: "s2", orderIndex: 1, name: "Healthy", conditions: [] },
      ],
    } satisfies AdminRallyConfig;
    const persistence = new InMemoryServerPersistenceAdapter();
    const persistCheckIn = persistence.executeCheckInTransaction.bind(persistence);
    vi.spyOn(persistence, "executeCheckInTransaction").mockImplementation(
      async (params, mutation) => {
        if (params.spotId === "s1") throw new Error("database connection lost");
        return persistCheckIn(params, mutation);
      },
    );
    const server = new StampRallyServer(batchConfig, persistence);

    const result = await server.syncProgress(
      {
        rallyId: "rally",
        operations: [
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s1",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "throws",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s2",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "succeeds",
            },
          },
        ],
      },
      "user",
    );

    expect(result.results).toEqual([
      expect.objectContaining({
        operationId: "checkIn:rally:user:succeeds",
        status: "ACCEPTED",
        resourceId: "s2",
      }),
      expect.objectContaining({
        operationId: "checkIn:rally:user:throws",
        status: "FAILED_RETRYABLE",
        resourceId: "s1",
        error: "database connection lost",
      }),
    ]);
    expect(result.currentState.records.map((record) => record.stampId)).toEqual(["s2"]);
  });

  it("contains an invalid operation and continues the batch", async () => {
    const batchConfig = {
      ...config,
      spots: [
        { id: "s1", orderIndex: 0, name: "Invalid", conditions: [] },
        { id: "s2", orderIndex: 1, name: "Healthy", conditions: [] },
      ],
    } satisfies AdminRallyConfig;
    const server = new StampRallyServer(batchConfig, new InMemoryServerPersistenceAdapter());
    const result = await server.syncProgress(
      {
        rallyId: "rally",
        operations: [
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s1",
              context: undefined as never,
              idempotencyKey: "invalid",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s2",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "valid",
            },
          },
        ],
      },
      "user",
    );

    expect(result.results.map((item) => item.status)).toEqual(["FAILED_RETRYABLE", "ACCEPTED"]);
    expect(result.results[0]).toMatchObject({
      resourceId: "s1",
      error: "Request validation failed.",
    });
    expect(result.currentState.records.map((record) => record.stampId)).toEqual(["s2"]);
  });

  it("sorts a sync batch by timestamp and operation id", async () => {
    const batchConfig = {
      ...config,
      spots: [
        { id: "s1", orderIndex: 0, name: "First", conditions: [] },
        { id: "s2", orderIndex: 1, name: "Second", conditions: [] },
        { id: "s3", orderIndex: 2, name: "Third", conditions: [] },
      ],
    } satisfies AdminRallyConfig;
    const server = new StampRallyServer(batchConfig, new InMemoryServerPersistenceAdapter(), {
      now: () => "2026-01-01T00:00:03.000Z",
    });
    const result = await server.syncProgress(
      {
        rallyId: "rally",
        operations: [
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s3",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "z",
              now: "2026-01-01T00:00:02.000Z",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s2",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "b",
              now: "2026-01-01T00:00:01.000Z",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s1",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "a",
              now: "2026-01-01T00:00:01.000Z",
            },
          },
        ],
      },
      "user",
    );

    expect(result.results.map((item) => item.resourceId)).toEqual(["s1", "s2", "s3"]);
    expect(result.currentState.records.map((record) => record.stampId)).toEqual(["s1", "s2", "s3"]);
  });

  it("normalizes string and object auth inputs like a trusted context", async () => {
    const stringServer = new StampRallyServer(config, new InMemoryServerPersistenceAdapter());
    const objectServer = new StampRallyServer(config, new InMemoryServerPersistenceAdapter());
    const request = {
      rallyId: "rally",
      spotId: "s1",
      context: { type: "passcode" as const, code: "OPEN" },
      idempotencyKey: "auth-form",
    };
    const stringResult = await stringServer.checkIn(request, "same-user");
    const objectResult = await objectServer.checkIn(request, { userId: "same-user" });

    expect(stringResult).toMatchObject({ ok: true, state: { userId: "same-user" } });
    expect(objectResult).toMatchObject({ ok: true, state: { userId: "same-user" } });
  });

  it("returns per-operation results and continues independent operations after rejection", async () => {
    const batchConfig = {
      ...config,
      spots: [
        {
          id: "s1",
          orderIndex: 0,
          name: "First",
          conditions: [{ type: "passcode", code: "OPEN" }],
        },
        { id: "s2", orderIndex: 1, name: "Independent", conditions: [] },
        { id: "s3", orderIndex: 2, name: "Dependent", prerequisites: ["s1"], conditions: [] },
      ],
    } satisfies AdminRallyConfig;
    const server = new StampRallyServer(batchConfig, new InMemoryServerPersistenceAdapter());
    const result = await server.syncProgress(
      {
        rallyId: "rally",
        operations: [
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s1",
              context: { type: "passcode", code: "WRONG" },
              idempotencyKey: "reject-first",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s2",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "accept-independent",
            },
          },
          {
            kind: "checkIn",
            request: {
              rallyId: "rally",
              spotId: "s3",
              context: { type: "passcode", code: "ANY" },
              idempotencyKey: "reject-dependent",
            },
          },
        ],
      },
      { authenticatedUserId: "user" },
    );
    expect(result.results.map((item) => item.status)).toEqual([
      "ACCEPTED",
      "REJECTED_PERMANENT",
      "REJECTED_PERMANENT",
    ]);
    expect(result.results[0]).toMatchObject({
      resourceId: "s2",
      action: "CHECK_IN",
    });
    expect(result.results[1]).toMatchObject({
      resourceId: "s3",
      errorCode: "PREREQUISITES_NOT_MET",
    });
    expect(result.results[2]).toMatchObject({ resourceId: "s1", errorCode: "INVALID_PROOF" });
    expect(result.currentState.records.map((record) => record.stampId)).toEqual(["s2"]);
    expect(result.syncTimestamp).toBeTypeOf("number");
  });

  it("throws when a configured secondary stock key is unsupported", async () => {
    class UnsupportedSecondaryPersistence extends InMemoryServerPersistenceAdapter {
      override readonly supportsSecondaryStock = false;
    }
    const secondaryConfig = {
      ...config,
      rewards: config.rewards.map((reward) => ({ ...reward, secondaryStockKey: "secondary" })),
      inventory: { secondary: 1 },
    };
    const server = new StampRallyServer(secondaryConfig, new UnsupportedSecondaryPersistence());
    await expect(
      server.claimReward({
        rallyId: "rally",
        userId: "alice",
        rewardId: "r1",
        idempotencyKey: "unsupported-secondary",
      }),
    ).rejects.toThrow("SECONDARY_STOCK_UNSUPPORTED");
  });

  it("rejects inventory claims when the adapter opts out of inventory storage", async () => {
    class UnsupportedInventoryPersistence extends InMemoryServerPersistenceAdapter {
      override readonly supportsRewardStock = false;
    }
    const persistence = new UnsupportedInventoryPersistence();
    const server = new StampRallyServer(config, persistence);
    const result = await server.claimReward(
      { rallyId: "rally", userId: "alice", rewardId: "r1", idempotencyKey: "unsupported" },
      { authenticatedUserId: "alice" },
    );
    expect(result).toMatchObject({ code: "INVENTORY_STORAGE_NOT_IMPLEMENTED" });
  });

  it("validates direct API boundaries and exposes the secure anonymous default", async () => {
    const server = new StampRallyServer(config, new InMemoryServerPersistenceAdapter());
    await expect(
      server.checkIn({
        rallyId: "other-rally",
        userId: "alice",
        spotId: "s1",
        context: { type: "passcode", code: "OPEN" },
        idempotencyKey: "wrong-rally",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      errors: [{ path: "rallyId", code: "INVALID_VALUE" }],
    });
    const gpsServer = new StampRallyServer(
      {
        ...config,
        spots: [
          {
            id: "gps",
            orderIndex: 0,
            name: "GPS",
            conditions: [{ type: "gps", latitude: 0, longitude: 0, radiusMeters: 10 }],
          },
        ],
      },
      new InMemoryServerPersistenceAdapter(),
    );
    await expect(
      gpsServer.checkIn({
        rallyId: "rally",
        userId: "alice",
        spotId: "gps",
        context: { type: "gps", latitude: 91, longitude: 0 },
        idempotencyKey: "invalid-gps",
      }),
    ).rejects.toMatchObject({
      errors: [{ path: "proof.latitude", code: "INVALID_RANGE" }],
    });
    const response = await server.handle(
      new Request("https://example.test/check-in", {
        method: "POST",
        body: JSON.stringify({
          rallyId: "rally",
          spotId: "s1",
          context: { type: "passcode", code: "OPEN" },
          idempotencyKey: "secure-anonymous",
        }),
      }),
    );
    expect(response.status).toBe(401);
  });

  it("runs the public persistence adapter compliance suite", async () => {
    await expect(
      runPersistenceAdapterComplianceTests(async () => new InMemoryServerPersistenceAdapter()),
    ).resolves.toBeUndefined();
  });

  it("atomically decrements shared and per-reward inventory", async () => {
    const sharedConfig = {
      ...config,
      inventoryMode: "shared" as const,
      inventory: { sharedStock: 1 },
    };
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(sharedConfig, persistence);
    await server.checkIn({
      rallyId: "rally",
      userId: "alice",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "shared-check-a",
    });
    await server.checkIn({
      rallyId: "rally",
      userId: "bob",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "shared-check-b",
    });
    const first = await server.claimReward({
      rallyId: "rally",
      userId: "alice",
      rewardId: "r1",
      idempotencyKey: "shared-claim-a",
    });
    const second = await server.claimReward({
      rallyId: "rally",
      userId: "bob",
      rewardId: "r1",
      idempotencyKey: "shared-claim-b",
    });
    expect(first).toMatchObject({ ok: true, inventory: { sharedRemaining: 0 } });
    expect(second).toMatchObject({ ok: false, code: "OUT_OF_STOCK" });
    expect((await server.sync("rally", "bob")).inventory?.sharedRemaining).toBe(0);
  });

  it("returns structured validation errors and scopes anonymous sessions", async () => {
    const gpsConfig = {
      ...config,
      spots: [
        {
          id: "s1",
          orderIndex: 0,
          name: "GPS",
          conditions: [{ type: "gps" as const, latitude: 0, longitude: 0, radiusMeters: 10 }],
        },
      ],
    };
    const server = new StampRallyServer(gpsConfig, new InMemoryServerPersistenceAdapter(), {
      anonymousPolicy: "session_scoped",
    });
    const invalid = await server.handle(
      new Request("https://example.test/check-in", {
        method: "POST",
        body: JSON.stringify({
          rallyId: "rally",
          spotId: "s1",
          context: { type: "gps", latitude: 91, longitude: 0 },
          idempotencyKey: "invalid",
        }),
      }),
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: "VALIDATION_FAILED",
      details: [{ path: "proof.latitude", code: "INVALID_RANGE" }],
    });
    const unauthorized = await server.handle(
      new Request("https://example.test/check-in", {
        method: "POST",
        body: JSON.stringify({
          rallyId: "rally",
          spotId: "s1",
          context: { type: "gps", latitude: 0, longitude: 0 },
          idempotencyKey: "no-session",
        }),
      }),
    );
    expect(unauthorized.status).toBe(401);
    const session = "123e4567-e89b-42d3-a456-426614174000";
    const authorized = await server.handle(
      new Request("https://example.test/check-in", {
        method: "POST",
        headers: { "X-Anonymous-Session-Id": session },
        body: JSON.stringify({
          rallyId: "rally",
          spotId: "s1",
          context: { type: "gps", latitude: 0, longitude: 0 },
          idempotencyKey: "session",
        }),
      }),
    );
    expect(authorized.status).toBe(200);
    expect((await authorized.json()).state.userId).toBe(session);
  });
  it("keeps check-in state, audit, and idempotency atomic", async () => {
    class FailingAuditPersistence extends InMemoryServerPersistenceAdapter {
      override async recordAuditLog(): Promise<void> {
        throw new Error("audit unavailable");
      }
    }
    const persistence = new FailingAuditPersistence();
    const server = new StampRallyServer(config, persistence);
    const result = await server.checkIn({
      rallyId: "rally",
      userId: "alice",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "check-atomic",
    });
    expect(result).toMatchObject({ ok: false, code: "PERSISTENCE_FAILED" });
    expect(await persistence.getUserState("rally", "alice")).toBeNull();
    expect(persistence.getAuditLogs()).toHaveLength(0);
    expect(
      await persistence.getIdempotentResult("rally", "check-in:rally:alice:check-atomic"),
    ).toBeNull();
  });

  it("ignores body identity and client time at the HTTP boundary", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(config, persistence, {
      now: () => "2026-02-03T04:05:06.000Z",
      anonymousPolicy: "shared_global_opt_in_insecure",
    });
    const response = await server.handle(
      new Request("https://example.test/rally/check-in", {
        method: "POST",
        body: JSON.stringify({
          rallyId: "rally",
          userId: "attacker",
          spotId: "s1",
          context: { type: "passcode", code: "OPEN" },
          idempotencyKey: "http-check",
          now: "1999-01-01T00:00:00.000Z",
        }),
      }),
    );
    const body = (await response.json()) as {
      readonly ok: boolean;
      readonly state?: UserRallyState;
    };
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.state?.userId).toBe("anonymous");
    expect(body.state?.records[0]?.acquiredAt).toBe("2026-02-03T04:05:06.000Z");
  });

  it("uses the authenticated identity instead of the body identity", async () => {
    const persistence = new InMemoryServerPersistenceAdapter();
    const server = new StampRallyServer(config, persistence, {
      authenticate: () => "trusted-user",
    });
    const response = await server.handle(
      new Request("https://example.test/rally/check-in", {
        method: "POST",
        body: JSON.stringify({
          rallyId: "rally",
          userId: "attacker",
          spotId: "s1",
          context: { type: "passcode", code: "OPEN" },
          idempotencyKey: "auth-check",
        }),
      }),
    );
    const body = (await response.json()) as { readonly state?: UserRallyState };
    expect(body.state?.userId).toBe("trusted-user");
  });

  it("compensates stock and user state when the success audit write fails", async () => {
    class FailingAuditPersistence extends InMemoryServerPersistenceAdapter {
      #auditCalls = 0;
      override async recordAuditLog(): Promise<void> {
        this.#auditCalls += 1;
        if (this.#auditCalls > 1) throw new Error("audit unavailable");
        await super.recordAuditLog({
          id: "check-in-audit",
          timestamp: "2026-01-01T00:00:00.000Z",
          rallyId: "rally",
          userId: "alice",
          action: "CHECK_IN",
          resourceId: "s1",
          status: "SUCCESS",
          idempotencyKey: "check-compensation",
        });
      }
    }
    const persistence = new FailingAuditPersistence({ stocks: { r1: 1 } });
    const server = new StampRallyServer(config, persistence);
    await server.checkIn({
      rallyId: "rally",
      userId: "alice",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "check-compensation",
    });
    const result = await server.claimReward({
      rallyId: "rally",
      userId: "alice",
      rewardId: "r1",
      idempotencyKey: "claim-compensation",
    });
    expect(result).toMatchObject({ ok: false, code: "PERSISTENCE_FAILED" });
    expect(await persistence.getRewardStock("rally", "r1")).toBe(1);
    expect(await persistence.getUserClaimCount("rally", "alice", "r1")).toBe(0);
    expect(persistence.getClaimRecords()).toHaveLength(0);
    expect((await persistence.getUserState("rally", "alice"))?.rewards[0]?.status).toBe(
      "AVAILABLE",
    );
  });

  it("claims one stocked reward atomically and is idempotent", async () => {
    const persistence = new InMemoryServerPersistenceAdapter({ stocks: { r1: 1 } });
    const server = new StampRallyServer(config, persistence);
    const check = await server.checkIn({
      rallyId: "rally",
      userId: "alice",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "check",
    });
    expect(check.ok).toBe(true);
    const request = { rallyId: "rally", userId: "alice", rewardId: "r1", idempotencyKey: "claim" };
    const first = await server.claimReward(request);
    const second = await server.claimReward(request);
    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
    expect(await persistence.getUserClaimCount("rally", "alice", "r1")).toBe(1);
    expect(persistence.getClaimRecords()).toHaveLength(1);
    expect(persistence.getClaimRecords()[0]?.ticketNumber).toBeTruthy();
    expect(toPublicConfig(config).rewards[0]).not.toHaveProperty("digitalContentUrl");
  });

  it("keeps locks, stock, and idempotency values isolated by rally", async () => {
    const persistence = new InMemoryServerPersistenceAdapter({
      stocks: { "rally-a:r1": 1, "rally-b:r1": 2 },
    });
    expect(await persistence.acquireLock("rally-a", "same", 1_000)).toBe(true);
    expect(await persistence.acquireLock("rally-b", "same", 1_000)).toBe(true);
    expect(await persistence.decrementRewardStock("rally-a", "r1")).toEqual({
      success: true,
      remainingStock: 0,
    });
    expect(await persistence.getRewardStock("rally-b", "r1")).toBe(2);
    await persistence.saveIdempotentResult("rally-a", "same", { rally: "a" }, 1_000);
    expect(await persistence.getIdempotentResult("rally-b", "same")).toBeNull();
  });

  it("serializes concurrent claims against one stock unit", async () => {
    const persistence = new InMemoryServerPersistenceAdapter({ stocks: { r1: 1 } });
    const server = new StampRallyServer(config, persistence);
    await server.checkIn({
      rallyId: "rally",
      userId: "alice",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "check-concurrent",
    });
    await server.checkIn({
      rallyId: "rally",
      userId: "bob",
      spotId: "s1",
      context: { type: "passcode", code: "OPEN" },
      idempotencyKey: "check-concurrent-b",
    });
    const [first, second] = await Promise.all([
      server.claimReward({
        rallyId: "rally",
        userId: "alice",
        rewardId: "r1",
        idempotencyKey: "claim-a",
      }),
      server.claimReward({
        rallyId: "rally",
        userId: "bob",
        rewardId: "r1",
        idempotencyKey: "claim-b",
      }),
    ]);
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(
      [first, second].some(
        (result) => !result.ok && (result.code === "OUT_OF_STOCK" || result.code === "CONFLICT"),
      ),
    ).toBe(true);
  });
});
