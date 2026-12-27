import type { StorageLike } from "./storage.js";

// WebKit can grant the next Web Lock before localStorage updates the other tab's cache.
// Publish a short-lived fingerprint in a separate lock, without persisting participant data.
const visibilityWindowMs = 2_000;
const releases = new Map<string, () => void>();

async function fingerprint(value: string | null): Promise<string> {
  if (value === null) return "removed";
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

async function latestRevision(storage: StorageLike, key: string) {
  if (typeof window === "undefined" || storage !== window.localStorage) return;
  const locks = window.navigator.locks;
  if (!locks?.query || !locks.request) return;
  const prefix = `stamprally:revision:${await fingerprint(key)}:`;
  const { held } = await locks.query();
  const now = Date.now();
  let expiresAt = now;
  let digest: string | undefined;
  for (const { name } of held ?? []) {
    if (!name?.startsWith(prefix)) continue;
    const [time, hash] = name.slice(prefix.length).split(":");
    const expires = Number(time);
    if (
      Number.isSafeInteger(expires) &&
      expires > expiresAt &&
      expires <= now + 2 * visibilityWindowMs &&
      hash
    ) {
      expiresAt = expires;
      digest = hash;
    }
  }
  return { locks, prefix, expiresAt, digest };
}

export async function recordStorageWrite(storage: StorageLike, key: string, value: string | null) {
  try {
    const revision = await latestRevision(storage, key);
    if (!revision) return;
    const { locks, prefix, expiresAt } = revision;
    const expires = Math.max(Date.now() + visibilityWindowMs, expiresAt + 1);
    const name = `${prefix}${expires}:${await fingerprint(value)}`;
    await new Promise<void>((ready, reject) => {
      const hold = () =>
        new Promise<void>((release) => {
          releases.get(prefix)?.();
          const finish = () => {
            clearTimeout(timer);
            releases.delete(prefix);
            release();
          };
          const timer = setTimeout(finish, visibilityWindowMs);
          releases.set(prefix, finish);
          ready();
        });
      void locks.request(name, { mode: "shared" }, hold).catch(reject);
    });
  } catch {
    // A restricted LockManager must not turn a successful localStorage write into a failure.
  }
}

function waitForChange(storage: StorageLike, key: string, value: string | null, remaining: number) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      resolve();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) finish();
    };
    const timer = setTimeout(finish, remaining);
    window.addEventListener("storage", onStorage);
    if (storage.getItem(key) !== value) finish();
  });
}

export async function readLatestStorage(storage: StorageLike, key: string): Promise<string | null> {
  const deadline = Date.now() + visibilityWindowMs;
  for (;;) {
    const revision = await latestRevision(storage, key).catch(() => undefined);
    const value = storage.getItem(key);
    if (!revision?.digest || (await fingerprint(value)) === revision.digest) return value;
    // A direct write by another application may also replace the value. The marker is temporary.
    const remaining = Math.min(deadline, revision.expiresAt) - Date.now();
    if (remaining <= 0) return value;
    await waitForChange(storage, key, value, remaining);
  }
}
