# @stamprally/core

Dependency-free domain models, immutable state transitions, storage adapters, browser detectors, and configuration parsers.

## Setup

```sh
pnpm add @stamprally/core
```

```ts
import { InMemoryStorage, StampRallyClient, type PublicRallyConfig } from "@stamprally/core";

const config: PublicRallyConfig = {
  id: "city-tour",
  version: "1",
  title: "City Tour",
  spots: [{ id: "station", orderIndex: 0, name: "Central Station", conditions: [{ type: "passcode" }] }],
  rewards: [],
};
const client = new StampRallyClient(config, { storage: new InMemoryStorage() });
await client.init();
```

Use `client.checkIn(spotId, proof)` and `client.claimReward(rewardId)` for participant actions. Connect a `syncAdapter` for server verification and inventory management.

## Configuration and progress

- Keep `AdminRallyConfig` private and publish `toPublicConfig(adminConfig)`, which removes verification secrets and server-only data.
- Validate external JSON with `safeParseAdminConfig` / `safeParsePublicConfig`; errors include field paths.
- Configure prerequisites, completion conditions, availability, and reward requirements. Use `getNextSpotSuggestions` for navigation suggestions and `analyzeRallyExperience` for preflight checks.
- Use `InMemoryStorage`, `LocalStorageAdapter`, or `IndexedDBAdapter` for progress storage.
- Admin passcode conditions accept `normalizeWidth: true` for full-width and half-width variants and `trim: true` for surrounding whitespace. Both default to `false`. Set `caseSensitive: false` separately to ignore case.

## Shared progress

Clients reload progress before each check-in. On browsers with Web Locks, tabs sharing the same origin, storage, rally and participant serialize updates. Without Web Locks, serialization is limited to the current JavaScript context. Subscribe with `client.subscribe(listener)` to refresh the UI on changes from another tab. Local storage uses storage events and IndexedDB uses BroadcastChannel.

With native localStorage and Web Locks queries, a short-lived lock records a fingerprint of the latest write for up to two seconds. A tab that still sees the previous value waits for the storage event before updating progress. This adds no keys to localStorage and does not require IndexedDB.

Removing a spot from the configuration hides its record and excludes it from progress and reward requirements. Restoring the same spot ID makes the record visible again. Calling `client.reset()` also clears hidden records.

## Offline and cloud sync

Pass an `OfflineQueue` scoped by `rallyId` and `userId` to retain pending operations. Sync replays them against the server state: accepted and permanent results leave the queue, while retryable failures remain pending. `queueCapabilities` reports persistence and multi-tab support; without Web Locks, trigger synchronization explicitly from the foreground tab.

Account linking and snapshot backup use a host-provided `CloudSyncAdapter`. See the [Google auth and cloud sync guide](https://github.com/nitta-a/stamprally-core-app/blob/main/docs/GOOGLE_AUTH_SYNC.md) for an integration example.

## Browser detectors

`getCurrentGeoContext`, `readNfcContext`, and `readQrContext` return typed results for unsupported environments, permission failures, timeouts, and device errors. Keep manual input fallbacks.

See the [feature guide](https://github.com/nitta-a/stamprally-core-app/blob/main/docs/GUIDE.md) for configuration and customization details.

## License

MIT
