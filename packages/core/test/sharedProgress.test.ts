import { indexedDB } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import {
  IndexedDBAdapter,
  InMemoryStorage,
  LocalStorageAdapter,
  type PublicRallyConfig,
  StampRallyClient,
  type StampStorage,
} from "../src/index.js";

const config: PublicRallyConfig = {
  id: "walk",
  version: "1",
  title: "Walk",
  spots: [
    { id: "a", orderIndex: 0, name: "A", conditions: [] },
    { id: "b", orderIndex: 1, name: "B", conditions: [] },
    { id: "c", orderIndex: 2, name: "C", conditions: [], prerequisites: ["a"] },
  ],
  rewards: [
    {
      id: "gift",
      title: "Gift",
      type: "digital",
      redemptionMethod: "manual_slide",
      requiredStampCount: 2,
    },
  ],
};
const clock = () => "2026-01-02T00:00:00.000Z";
function client(storage: StampStorage, rally = config) {
  return new StampRallyClient(rally, { storage, userId: "alice", clock });
}

describe("shared progress", () => {
  it("refreshes even when an earlier initialization is still reading an old snapshot", async () => {
    const storage = new InMemoryStorage();
    const stale = client(storage);
    let resume = () => {};
    const waiting = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const load = vi.spyOn(storage, "load").mockImplementationOnce(async () => {
      await waiting;
      return null;
    });
    const initializing = stale.init();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    await client(storage).checkIn("a", null);
    const visit = stale.checkIn("c", null);
    await new Promise((resolve) => setTimeout(resolve, 0));
    resume();
    await initializing;
    expect(await visit).toMatchObject({ ok: true });
    expect(stale.getState()?.records.map(({ stampId }) => stampId)).toEqual(["a", "c"]);
  });

  it("keeps the last known progress if a subsequent read switches to memory", async () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: vi.fn((key: string) => items.get(key) ?? null),
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    };
    const onWarning = vi.fn();
    const current = client(new LocalStorageAdapter({ storage, onWarning }));
    await current.checkIn("a", null);
    storage.getItem.mockImplementationOnce(() => {
      throw new Error("Storage no longer available.");
    });
    expect((await current.checkIn("c", null)).ok).toBe(true);
    expect(current.getState()?.records.map(({ stampId }) => stampId)).toEqual(["a", "c"]);
    expect(onWarning).toHaveBeenCalledOnce();
  });

  it("reads prerequisites, duplicate stamps, claims and resets from the latest storage", async () => {
    const storage = new InMemoryStorage();
    const first = client(storage);
    const second = client(storage);
    await Promise.all([first.init(), second.init()]);
    await first.checkIn("a", null);
    expect(await second.checkIn("c", null)).toMatchObject({ ok: true });
    expect(await first.checkIn("c", null)).toMatchObject({
      error: { code: "STAMP_ALREADY_ACQUIRED" },
    });
    expect(first.getState()?.records.map(({ stampId }) => stampId)).toEqual(["a", "c"]);
    expect(await first.claimReward("gift")).toMatchObject({ ok: true });
    await second.checkIn("b", null);
    expect((await client(storage).init()).rewards[0]?.status).toBe("CONSUMED");
    await first.reset();
    await second.checkIn("b", null);
    expect((await client(storage).init()).records.map((r) => r.stampId)).toEqual(["b"]);
  });

  it.each(["localStorage", "IndexedDB"])("serializes simultaneous %s updates", async (kind) => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    };
    const databaseName = crypto.randomUUID();
    function open() {
      if (kind === "IndexedDB") return client(new IndexedDBAdapter({ indexedDB, databaseName }));
      return client(new LocalStorageAdapter({ storage }));
    }
    const first = open();
    const second = open();
    await Promise.all([first.init(), second.init()]);
    const results = await Promise.all([first.checkIn("a", null), second.checkIn("b", null)]);
    expect(results.every(({ ok }) => ok)).toBe(true);
    expect((await open().init()).records.map((r) => r.stampId).sort()).toEqual(["a", "b"]);
    const duplicates = await Promise.all([first.checkIn("c", null), second.checkIn("c", null)]);
    expect(duplicates.filter(({ ok }) => ok)).toHaveLength(1);
    expect(duplicates).toContainEqual(
      expect.objectContaining({
        error: expect.objectContaining({ code: "STAMP_ALREADY_ACQUIRED" }),
      }),
    );
  });

  it("keeps inactive records through saves, without granting progress or leaking across users", async () => {
    const storage = new InMemoryStorage();
    const original = { stampId: "a", acquiredAt: "2026-01-01T00:00:00Z", metadata: { visit: 1 } };
    await storage.save({ ...(await client(storage).init()), records: [original] });
    const reduced = { ...config, spots: config.spots.filter(({ id }) => id !== "a") };
    const current = client(storage, reduced);
    expect((await current.init()).records).toEqual([]);
    await current.checkIn("b", null);
    expect(current.getState()?.records).toEqual([{ stampId: "b", acquiredAt: clock() }]);
    expect(current.getState()?.rewards[0]?.status).toBe("LOCKED");
    expect(await current.checkIn("c", null)).toMatchObject({
      error: { code: "PREREQUISITES_NOT_MET" },
    });
    await current.sync({ sync: async ({ state }) => state });
    await current.switchUser("bob");
    await current.checkIn("b", null);
    expect((await storage.load(config.id, "bob"))?.records).toHaveLength(1);
    const restored = await client(storage).init();
    expect(restored.records).toContainEqual(original);
    expect(restored.records).toHaveLength(2);
    expect(restored.rewards[0]?.status).toBe("AVAILABLE");
    await client(storage, reduced).reset();
    expect((await client(storage).init()).records).toEqual([]);
  });

  it("does not retry a failed operation or leave the next client waiting", async () => {
    const storage = new InMemoryStorage();
    const write = vi.spyOn(storage, "save").mockRejectedValueOnce(new Error("full"));
    const first = client(storage);
    const second = client(storage);
    await expect(first.checkIn("a", null)).rejects.toThrow("full");
    expect(await second.checkIn("b", null)).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledTimes(2);
    expect((await second.init()).records).toEqual([{ stampId: "b", acquiredAt: clock() }]);
  });

  it("falls back only if the browser denies the lock before starting the write", async () => {
    const denied = new DOMException("Blocked", "SecurityError");
    const request = vi.fn(
      async (_key: string, _options: LockOptions, run: () => Promise<unknown>) => run(),
    );
    request.mockRejectedValueOnce(denied);
    vi.stubGlobal("navigator", { locks: { request } });
    try {
      const storage = new InMemoryStorage();
      const current = client(storage);
      expect((await current.checkIn("a", null)).ok).toBe(true);
      const save = vi.spyOn(storage, "save").mockRejectedValueOnce(denied);
      await expect(current.checkIn("b", null)).rejects.toBe(denied);
      expect(save).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
