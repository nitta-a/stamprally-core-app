import { verifyPasscode } from "../detectors/index.js";
import type {
  AdminRallyConfig,
  CheckInCondition,
  Result,
  Reward,
  RewardState,
  RewardUnlockCondition,
  StampError,
  StampRallyState,
  StampRecord,
  VerificationContext,
} from "../domain/index.js";
import { evaluateRallyAvailability, evaluateSpotAvailability } from "./availability.js";
import { evaluateConditionDetailed } from "./evaluate.js";
import { getActiveStampIds } from "./progress.js";
import { createUniqueClaimTicketNumber } from "./rewards.js";

export interface DeterministicallySortableOperation {
  readonly operationId: string;
  readonly timestamp: number;
}

/** Sorts operations independently of queue insertion order or network arrival order. */
export function sortOperationsDeterministically<T extends DeterministicallySortableOperation>(
  operations: ReadonlyArray<T>,
): T[] {
  return [...operations].sort((left, right) => {
    if (left.timestamp !== right.timestamp) return left.timestamp - right.timestamp;
    return left.operationId.localeCompare(right.operationId);
  });
}

export type RewardConsumeError =
  | {
      readonly code: "NOT_AVAILABLE" | "ALREADY_CONSUMED" | "OUT_OF_STOCK" | "REWARD_NOT_FOUND";
      readonly rewardId: string;
    }
  | { readonly code: "INVALID_PASSCODE"; readonly rewardId: string; readonly message: string }
  | { readonly code: "EXPIRED"; readonly rewardId: string }
  | { readonly code: "USER_LIMIT_REACHED"; readonly rewardId: string };
export interface ConsumeRewardParams {
  readonly reward: Reward;
  readonly currentState: RewardState;
  readonly inputPasscode?: string;
  readonly staffId?: string;
  readonly now: string;
  readonly userRedemptionCount?: number;
}
function unlockConditionMet(
  condition: RewardUnlockCondition,
  stampIds: ReadonlySet<string>,
  count: number,
): boolean {
  if (condition.type === "stamp_count") return count >= condition.count;
  if (condition.type === "stamps") return condition.stampIds.every((id) => stampIds.has(id));
  const results = condition.conditions.map((child) => unlockConditionMet(child, stampIds, count));
  return condition.type === "all" ? results.every(Boolean) : results.some(Boolean);
}
export type ConsumeResult = Result<RewardState, RewardConsumeError>;
export function reconcileRewardStates(
  rewards: ReadonlyArray<Reward>,
  currentStates: ReadonlyArray<RewardState>,
  acquiredStampCount: number,
  now: string,
  acquiredStampIds: ReadonlySet<string> = new Set(),
): ReadonlyArray<RewardState> {
  const states = new Map(currentStates.map((state) => [state.rewardId, state]));
  return rewards.map((reward) => {
    const current = states.get(reward.id);
    if (current?.status === "CONSUMED" || current?.status === "EXPIRED") return current;
    if (reward.validUntil !== undefined && Date.parse(reward.validUntil) <= Date.parse(now))
      return { rewardId: reward.id, status: "EXPIRED" };
    if (reward.stockLimit !== undefined && (current?.redeemedCount ?? 0) >= reward.stockLimit)
      return { rewardId: reward.id, status: "EXPIRED" };
    if (
      acquiredStampCount >= reward.requiredStampCount &&
      (reward.conditions ?? []).every((condition) =>
        unlockConditionMet(condition, acquiredStampIds, acquiredStampCount),
      )
    )
      return {
        rewardId: reward.id,
        status: "AVAILABLE",
        ...(current?.unlockedAt === undefined
          ? { unlockedAt: now }
          : { unlockedAt: current.unlockedAt }),
      };
    return { rewardId: reward.id, status: "LOCKED" };
  });
}
export function consumeReward(params: ConsumeRewardParams): ConsumeResult {
  const { reward, currentState } = params;
  if (currentState.status === "CONSUMED")
    return { ok: false, error: { code: "ALREADY_CONSUMED", rewardId: reward.id } };
  if (currentState.status !== "AVAILABLE")
    return { ok: false, error: { code: "NOT_AVAILABLE", rewardId: reward.id } };
  if (reward.validUntil !== undefined && Date.parse(reward.validUntil) <= Date.parse(params.now))
    return { ok: false, error: { code: "EXPIRED", rewardId: reward.id } };
  if (reward.stockLimit !== undefined && (currentState.redeemedCount ?? 0) >= reward.stockLimit)
    return { ok: false, error: { code: "OUT_OF_STOCK", rewardId: reward.id } };
  if (
    reward.userClaimLimit !== undefined &&
    (params.userRedemptionCount ?? currentState.userRedemptionCount ?? 0) >= reward.userClaimLimit
  )
    return { ok: false, error: { code: "USER_LIMIT_REACHED", rewardId: reward.id } };
  if (reward.redemptionMethod === "staff_passcode") {
    if (
      reward.staffPasscode !== undefined &&
      !verifyPasscode(params.inputPasscode ?? "", { code: reward.staffPasscode }).success
    )
      return {
        ok: false,
        error: {
          code: "INVALID_PASSCODE",
          rewardId: reward.id,
          message: "The passcode is invalid.",
        },
      };
    if (reward.staffPasscode === undefined && (params.inputPasscode ?? "").trim() === "")
      return {
        ok: false,
        error: {
          code: "INVALID_PASSCODE",
          rewardId: reward.id,
          message: "The passcode is invalid.",
        },
      };
  }
  if (reward.redemptionMethod === "view_only") return { ok: true, value: currentState };
  return {
    ok: true,
    value: {
      ...currentState,
      status: "CONSUMED",
      consumedAt: params.now,
      claimTicketNumber: createUniqueClaimTicketNumber(reward.id, params.now),
      redeemedCount: (currentState.redeemedCount ?? 0) + 1,
      ...(params.staffId === undefined ? {} : { consumedByStaffId: params.staffId }),
    },
  };
}

export interface ProcessStampValue {
  readonly nextState: StampRallyState;
  readonly events: ReadonlyArray<{ readonly type: "stampAcquired"; readonly record: StampRecord }>;
}
function satisfiesConditions(
  conditions: ReadonlyArray<CheckInCondition>,
  context: VerificationContext,
): Result<null, "INVALID_PROOF" | "CUSTOM_VALIDATION_FAILED"> {
  if (conditions.length === 0) return { ok: true, value: null };
  let sawCustom = false;
  for (const condition of conditions) {
    if (condition.type === "custom") {
      sawCustom = true;
      continue;
    }
    if (evaluateConditionDetailed(condition, context).ok) return { ok: true, value: null };
  }
  return {
    ok: false,
    error: sawCustom ? "CUSTOM_VALIDATION_FAILED" : "INVALID_PROOF",
  };
}
export function processStamp(
  state: StampRallyState,
  config: AdminRallyConfig,
  spotId: string,
  context: VerificationContext,
  now: string,
): Result<ProcessStampValue, StampError> {
  const spot = config.spots.find((item) => item.id === spotId);
  if (spot === undefined) return { ok: false, error: { code: "SPOT_NOT_FOUND", spotId } };
  if (state.records.some((record) => record.stampId === spotId))
    return { ok: false, error: { code: "STAMP_ALREADY_ACQUIRED", spotId } };
  if (
    config.availability !== undefined &&
    evaluateRallyAvailability(config.availability, now).status !== "OPEN"
  )
    return { ok: false, error: { code: "RALLY_UNAVAILABLE", spotId } };
  if (
    spot.availability !== undefined &&
    evaluateSpotAvailability(spot.availability, now).status !== "OPEN"
  )
    return { ok: false, error: { code: "SPOT_UNAVAILABLE", spotId } };
  const acquired = getActiveStampIds(state, config);
  if (spot.prerequisites?.some((id) => !acquired.has(id)))
    return { ok: false, error: { code: "PREREQUISITES_NOT_MET", spotId } };
  const check = satisfiesConditions(spot.conditions, context);
  if (!check.ok)
    return {
      ok: false,
      error:
        check.error === "CUSTOM_VALIDATION_FAILED"
          ? {
              code: "CUSTOM_VALIDATION_FAILED",
              spotId,
              message: "Custom validation requires an async validator.",
            }
          : { code: "INVALID_PROOF", spotId },
    };
  const record: StampRecord = { stampId: spotId, acquiredAt: now };
  const records = [...state.records, record];
  acquired.add(spotId);
  const rewards = reconcileRewardStates(
    config.rewards,
    state.rewards,
    acquired.size,
    now,
    acquired,
  );
  return {
    ok: true,
    value: {
      nextState: { ...state, records, rewards, updatedAt: now },
      events: [{ type: "stampAcquired", record }],
    },
  };
}
