import { isStampRallyState, type UserRallyState } from "@stamprally/core";
import type { AuditLog } from "./index.js";
import type {
  CheckInTransactionMutation,
  CheckInTransactionParams,
  ClaimRewardMutationContext,
  ClaimRewardTransactionMutation,
  ClaimRewardTransactionParams,
  ServerPersistenceAdapter,
  UserClaimRecord,
} from "./persistence.js";

type Entity = { partitionKey: string; rowKey: string; payload: string; expiresAt?: string };
type Write =
  | ["create", Entity]
  | ["update", Entity, "Replace", { etag: string }]
  | ["upsert", Entity, "Replace"];

/** The subset of @azure/data-tables TableClient used by the adapter. */
export interface AzureTableClient {
  getEntity(
    partitionKey: string,
    rowKey: string,
  ): Promise<{ etag: string; payload?: unknown; expiresAt?: unknown }>;
  submitTransaction(actions: Write[]): Promise<{
    subResponses: ReadonlyArray<{ status: number; etag?: string }>;
  }>;
  deleteEntity(partitionKey: string, rowKey: string, options: { etag: string }): Promise<unknown>;
}

interface Row {
  readonly etag: string;
  readonly value: unknown;
  readonly expired: boolean;
}

function key(...parts: string[]): string {
  return parts.map(encodeURIComponent).join(":");
}

function status(error: unknown): unknown {
  if (typeof error === "object" && error !== null && "statusCode" in error) return error.statusCode;
  return undefined;
}

function isMissingEntity(error: unknown): boolean {
  if (status(error) !== 404 || typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "TableNotFound") return false;
  if (
    "details" in error &&
    typeof error.details === "object" &&
    error.details !== null &&
    "errorCode" in error.details
  )
    return error.details.errorCode === "ResourceNotFound";
  return true;
}

function write(
  rallyId: string,
  rowKey: string,
  value: unknown,
  previous: Row | null | undefined,
  ttlMs?: number,
): Write {
  const payload = JSON.stringify(value);
  if (payload === undefined || payload.length > 32_768)
    throw new Error("Invalid Azure Table payload size.");
  const entity: Entity = { partitionKey: key(rallyId), rowKey, payload };
  if (ttlMs !== undefined)
    entity.expiresAt = new Date(Date.now() + Math.max(1, ttlMs)).toISOString();
  if (previous === undefined) return ["upsert", entity, "Replace"];
  if (previous === null) return ["create", entity];
  return ["update", entity, "Replace", { etag: previous.etag }];
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid Azure Table count.");
  return value;
}

function readState(value: unknown, rallyId: string, userId: string): UserRallyState {
  if (!isStampRallyState(value) || value.rallyId !== rallyId || value.userId !== userId)
    throw new Error("Invalid Azure Table user state.");
  return value;
}

function stockWrite(
  writes: Write[],
  rallyId: string,
  stockKey: string,
  row: Row | null,
  current: number | null,
  next: number | null,
): void {
  if ((current === null) !== (next === null)) throw new Error("Invalid stock transition.");
  if (next !== null) writes.push(write(rallyId, key("stock", stockKey), count(next), row));
}

function claimWrites(record: UserClaimRecord, claims: Row | null): Write[] {
  const { rallyId, userId, rewardId, ticketNumber } = record;
  const total = claims === null ? 0 : count(claims.value);
  return [
    write(rallyId, key("count", userId, rewardId), total + 1, claims),
    write(rallyId, key("claim", userId, rewardId, ticketNumber), record, null),
  ];
}

/** Uses one Azure Table partition per rally and conditional writes for shared rows. */
export class AzureTableStorageAdapter implements ServerPersistenceAdapter {
  readonly supportsRewardStock = true;
  readonly supportsSecondaryStock = true;
  readonly #table: AzureTableClient;
  readonly #locks = new Map<string, string>();

  constructor(table: AzureTableClient) {
    this.#table = table;
  }

  async #read(rallyId: string, rowKey: string): Promise<Row | null> {
    try {
      const { etag, payload, expiresAt } = await this.#table.getEntity(key(rallyId), rowKey);
      if (!etag || etag === "*" || typeof payload !== "string") throw new Error();
      if (
        expiresAt !== undefined &&
        (typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt)))
      )
        throw new Error();
      const value: unknown = JSON.parse(payload);
      return {
        etag,
        value,
        expired: typeof expiresAt === "string" && Date.parse(expiresAt) <= Date.now(),
      };
    } catch (error) {
      if (isMissingEntity(error)) return null;
      throw new Error("Failed to read Azure Table entity.");
    }
  }

  async #commit(writes: Write[]) {
    const { subResponses } = await this.#table.submitTransaction(writes);
    if (
      subResponses.length !== writes.length ||
      subResponses.some(({ status }) => status < 200 || status >= 300)
    )
      throw new Error("Azure Table transaction failed.");
    return subResponses;
  }

  async acquireLock(rallyId: string, lockKey: string, ttlMs: number): Promise<boolean> {
    // A late release on this instance must never delete a newer owner's lease.
    if (this.#locks.has(key(rallyId, lockKey))) return false;
    const rowKey = key("lock", lockKey);
    const previous = await this.#read(rallyId, rowKey);
    if (previous !== null && !previous.expired) return false;
    try {
      const [response] = await this.#commit([write(rallyId, rowKey, true, previous, ttlMs)]);
      if (!response?.etag) throw new Error();
      this.#locks.set(key(rallyId, lockKey), response.etag);
      return true;
    } catch (error) {
      if (status(error) === 409 || status(error) === 412) return false;
      throw new Error("Failed to acquire Azure Table lock.");
    }
  }

  async releaseLock(rallyId: string, lockKey: string): Promise<void> {
    const id = key(rallyId, lockKey);
    const etag = this.#locks.get(id);
    if (etag === undefined) return;
    this.#locks.delete(id);
    try {
      await this.#table.deleteEntity(key(rallyId), key("lock", lockKey), { etag });
    } catch (error) {
      if (status(error) !== 404 && status(error) !== 412)
        throw new Error("Failed to release Azure Table lock.");
    }
  }

  async getUserState(rallyId: string, userId: string): Promise<UserRallyState | null> {
    const row = await this.#read(rallyId, key("user", userId));
    if (row === null) return null;
    return readState(row.value, rallyId, userId);
  }

  async saveUserState(rallyId: string, userId: string, state: UserRallyState): Promise<void> {
    readState(state, rallyId, userId);
    await this.#commit([write(rallyId, key("user", userId), state, undefined)]);
  }

  async getIdempotentResult<T>(rallyId: string, id: string): Promise<T | null> {
    const row = await this.#read(rallyId, key("result", id));
    if (row === null || row.expired) return null;
    return row.value as T;
  }

  async saveIdempotentResult<T>(
    rallyId: string,
    id: string,
    result: T,
    ttlMs: number,
  ): Promise<void> {
    await this.#commit([write(rallyId, key("result", id), result, undefined, ttlMs)]);
  }

  async getRewardStock(rallyId: string, rewardId: string): Promise<number | null> {
    const row = await this.#read(rallyId, key("stock", rewardId));
    if (row === null) return null;
    return count(row.value);
  }

  async decrementRewardStock(rallyId: string, rewardId: string) {
    const rowKey = key("stock", rewardId);
    const row = await this.#read(rallyId, rowKey);
    if (row === null) return { success: true, remainingStock: Number.POSITIVE_INFINITY };
    const current = count(row.value);
    if (current === 0) return { success: false, remainingStock: 0 };
    const remainingStock = current - 1;
    await this.#commit([write(rallyId, rowKey, remainingStock, row)]);
    return { success: true, remainingStock };
  }

  async getUserClaimCount(rallyId: string, userId: string, rewardId: string): Promise<number> {
    const row = await this.#read(rallyId, key("count", userId, rewardId));
    if (row === null) return 0;
    return count(row.value);
  }

  async recordUserClaim(record: UserClaimRecord): Promise<void> {
    const { rallyId, userId, rewardId } = record;
    const claims = await this.#read(rallyId, key("count", userId, rewardId));
    await this.#commit(claimWrites(record, claims));
  }

  async recordAuditLog(log: AuditLog): Promise<void> {
    await this.#commit([write(log.rallyId, key("audit", log.id), log, null)]);
  }

  async #transaction(
    params: CheckInTransactionParams | ClaimRewardTransactionParams,
    mutate: (state: UserRallyState, writes: Write[]) => Promise<CheckInTransactionMutation>,
  ) {
    const {
      rallyId,
      userId,
      idempotencyKey,
      initialUserState,
      idempotencyTtlMs = 86_400_000,
    } = params;
    try {
      const userKey = key("user", userId);
      const [user, previous] = await Promise.all([
        this.#read(rallyId, userKey),
        idempotencyKey === undefined ? null : this.#read(rallyId, key("result", idempotencyKey)),
      ]);
      if (previous !== null && !previous.expired) return { success: true };
      const current = readState(user === null ? initialUserState : user.value, rallyId, userId);
      const writes: Write[] = [];
      const { nextUserState, auditLog, error, result } = await mutate(current, writes);
      if (auditLog.rallyId !== rallyId || auditLog.userId !== userId) throw new Error();
      if (error === undefined) {
        readState(nextUserState, rallyId, userId);
        writes.push(write(rallyId, userKey, nextUserState, user));
      }
      writes.push(write(rallyId, key("audit", auditLog.id), auditLog, null));
      if (idempotencyKey !== undefined && result !== undefined)
        writes.push(
          write(rallyId, key("result", idempotencyKey), result, previous, idempotencyTtlMs),
        );
      await this.#commit(writes);
      if (error !== undefined) return { success: false, error };
      return { success: true };
    } catch (error) {
      if (status(error) === 409 || status(error) === 412)
        return { success: false, error: "CONFLICT" };
      return { success: false, error: "Azure Table transaction failed." };
    }
  }

  executeCheckInTransaction(
    params: CheckInTransactionParams,
    mutation: (current: { readonly userState: UserRallyState }) => CheckInTransactionMutation,
  ) {
    return this.#transaction(params, async (userState) => mutation({ userState }));
  }

  executeClaimRewardTransaction(
    params: ClaimRewardTransactionParams,
    mutation: (current: ClaimRewardMutationContext) => ClaimRewardTransactionMutation,
  ) {
    return this.#transaction(params, async (userState, writes) => {
      const {
        rallyId,
        userId,
        rewardId,
        stockKey = rewardId,
        secondaryStockKey,
        timestamp,
      } = params;
      const shared = stockKey === "__shared__";
      const {
        initialStock = shared ? params.sharedStockLimit : params.rewardStockLimit,
        initialSecondaryStock = params.rewardStockLimit,
      } = params;
      const [primary, secondary, claims] = await Promise.all([
        this.#read(rallyId, key("stock", stockKey)),
        secondaryStockKey === undefined
          ? null
          : this.#read(rallyId, key("stock", secondaryStockKey)),
        this.#read(rallyId, key("count", userId, rewardId)),
      ]);
      const stock = primary === null ? initialStock : count(primary.value);
      const secondaryStock = secondary === null ? initialSecondaryStock : count(secondary.value);
      const rewardStock = shared ? secondaryStock : stock;
      const next = mutation({
        userState,
        stock,
        rewardStock,
        sharedStock: shared ? stock : null,
        primaryStock: rewardStock,
        secondaryStock,
        claimCount: claims === null ? 0 : count(claims.value),
      });
      if (next.error !== undefined) return next;
      stockWrite(writes, rallyId, stockKey, primary, stock, next.nextStock);
      if (secondaryStockKey !== undefined && next.nextSecondaryStock !== undefined)
        stockWrite(
          writes,
          rallyId,
          secondaryStockKey,
          secondary,
          secondaryStock,
          next.nextSecondaryStock,
        );
      const reward = next.nextUserState.rewards.find(({ rewardId: id }) => id === rewardId);
      if (reward?.claimTicketNumber !== undefined) {
        const record = {
          rallyId,
          userId,
          rewardId,
          ticketNumber: reward.claimTicketNumber,
          timestamp,
        };
        writes.push(...claimWrites(record, claims));
      }
      return next;
    });
  }
}
