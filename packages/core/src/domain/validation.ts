import type {
  AdminRallyConfig,
  AvailabilityHours,
  CheckInCondition,
  PublicRallyConfig,
  Reward,
  RewardUnlockCondition,
  SheetTheme,
} from "./models.js";

export interface LocalizationWarning {
  readonly path: string;
  readonly locale: string;
  readonly field: "name" | "description" | "hint";
  readonly message: string;
  readonly code: "missing_translation";
}

function hasLocalizedValue(value: unknown, locale: string): boolean {
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const localized = value as Record<string, unknown>;
  const exact = localized[locale];
  if (typeof exact === "string" && exact.trim() !== "") return true;
  const normalized = locale.replaceAll("_", "-").toLowerCase();
  return Object.entries(localized).some(
    ([key, item]) =>
      key.replaceAll("_", "-").toLowerCase() === normalized &&
      typeof item === "string" &&
      item.trim() !== "",
  );
}

/** Finds empty or absent spot translations for each explicitly requested locale. */
export function validateLocalizationCompleteness<
  TLocale extends string = string,
  TMeta extends Record<string, unknown> = Record<string, unknown>,
>(
  config: AdminRallyConfig<TLocale, TMeta>,
  targetLocales: readonly string[],
): ReadonlyArray<LocalizationWarning> {
  const warnings: LocalizationWarning[] = [];
  const fields = ["name", "description", "hint"] as const;
  config.spots.forEach((spot, index) => {
    for (const locale of targetLocales) {
      for (const field of fields) {
        const value = spot[field];
        if (value === undefined && field !== "name") continue;
        if (hasLocalizedValue(value, locale)) continue;
        warnings.push({
          path: `spots[${index}].${field}.${locale}`,
          locale,
          field,
          message: `A ${field} translation is missing for ${locale}.`,
          code: "missing_translation",
        });
      }
    }
  });
  return warnings;
}

export interface ValidationError {
  readonly path: string;
  readonly message: string;
  readonly code: string;
}

export type ParseResult<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly errors: ReadonlyArray<ValidationError> };

export class ConfigValidationError extends Error {
  readonly name = "ConfigValidationError";
  constructor(readonly errors: ReadonlyArray<ValidationError>) {
    super(errors.map((error) => `${error.path}: ${error.message}`).join("; "));
  }
}

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: RecordValue, key: string): boolean {
  return Object.hasOwn(value, key);
}

function add(errors: ValidationError[], path: string, message: string, code: string): void {
  errors.push({ path, message, code });
}

function requiredString(
  value: RecordValue,
  key: string,
  path: string,
  errors: ValidationError[],
): boolean {
  if (typeof value[key] !== "string" || value[key].length === 0) {
    add(errors, `${path}.${key}`, "A non-empty string is required.", "required_string");
    return false;
  }
  return true;
}

function optionalString(
  value: RecordValue,
  key: string,
  path: string,
  errors: ValidationError[],
): void {
  if (hasOwn(value, key) && value[key] !== undefined && typeof value[key] !== "string")
    add(errors, `${path}.${key}`, "Expected a string.", "invalid_type");
}

function optionalBoolean(
  value: RecordValue,
  key: string,
  path: string,
  errors: ValidationError[],
): void {
  if (hasOwn(value, key) && value[key] !== undefined && typeof value[key] !== "boolean")
    add(errors, `${path}.${key}`, "Expected a boolean.", "invalid_type");
}

function finiteNumber(
  value: RecordValue,
  key: string,
  path: string,
  errors: ValidationError[],
  minimum?: number,
): void {
  const item = value[key];
  if (typeof item !== "number" || !Number.isFinite(item)) {
    add(errors, `${path}.${key}`, "Expected a finite number.", "invalid_number");
  } else if (minimum !== undefined && item < minimum) {
    add(
      errors,
      `${path}.${key}`,
      `Expected a number greater than or equal to ${minimum}.`,
      "out_of_range",
    );
  }
}

function nonNegativeInteger(
  value: RecordValue,
  key: string,
  path: string,
  errors: ValidationError[],
): void {
  const item = value[key];
  if (typeof item !== "number" || !Number.isFinite(item)) {
    add(errors, `${path}.${key}`, "Expected a finite number.", "invalid_number");
    return;
  }
  if (!Number.isInteger(item)) {
    add(errors, `${path}.${key}`, "Expected a non-negative integer.", "invalid_integer");
    return;
  }
  if (item < 0) add(errors, `${path}.${key}`, "Expected a non-negative integer.", "out_of_range");
}

function localizedText(value: unknown, path: string, errors: ValidationError[]): void {
  if (typeof value === "string") return;
  if (!isRecord(value)) {
    add(errors, path, "Expected a string or a locale map.", "invalid_localized_text");
    return;
  }
  for (const [locale, text] of Object.entries(value)) {
    if (typeof text !== "string")
      add(errors, `${path}.${locale}`, "Expected a string.", "invalid_type");
  }
}

function location(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a location object.", "invalid_type");
    return;
  }
  finiteNumber(value, "latitude", path, errors, -90);
  if (typeof value.latitude === "number" && value.latitude > 90)
    add(errors, `${path}.latitude`, "Expected a latitude between -90 and 90.", "out_of_range");
  finiteNumber(value, "longitude", path, errors, -180);
  if (typeof value.longitude === "number" && value.longitude > 180)
    add(errors, `${path}.longitude`, "Expected a longitude between -180 and 180.", "out_of_range");
  if (hasOwn(value, "address") && value.address !== undefined)
    localizedText(value.address, `${path}.address`, errors);
}

function completion(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a completion object.", "invalid_type");
    return;
  }
  if (!isRecord(value.condition)) {
    add(errors, `${path}.condition`, "Expected a completion condition.", "invalid_type");
    return;
  }
  const condition = value.condition;
  if (condition.type === "all_spots") return;
  if (condition.type === "stamp_count") {
    finiteNumber(condition, "count", `${path}.condition`, errors, 1);
    if (typeof condition.count === "number" && !Number.isInteger(condition.count))
      add(errors, `${path}.condition.count`, "Expected an integer.", "invalid_integer");
    return;
  }
  if (condition.type === "stamps") {
    if (!Array.isArray(condition.stampIds)) {
      add(errors, `${path}.condition.stampIds`, "Expected an array.", "invalid_type");
      return;
    }
    if (condition.stampIds.length === 0)
      add(errors, `${path}.condition.stampIds`, "At least one spot is required.", "empty_array");
    const seen = new Set<string>();
    condition.stampIds.forEach((stampId, index) => {
      if (typeof stampId !== "string" || stampId.length === 0)
        add(
          errors,
          `${path}.condition.stampIds[${index}]`,
          "Expected a non-empty string.",
          "required_string",
        );
      else if (seen.has(stampId))
        add(
          errors,
          `${path}.condition.stampIds[${index}]`,
          "Spot IDs must be unique.",
          "duplicate_spot_id",
        );
      else seen.add(stampId);
    });
    return;
  }
  add(errors, `${path}.condition.type`, "Unknown completion condition type.", "invalid_enum");
}

function theme(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a theme object.", "invalid_type");
    return;
  }
  for (const key of ["primaryColor", "cardBackgroundColor", "textColor"])
    requiredString(value, key, path, errors);
  optionalString(value, "backgroundColor", path, errors);
  optionalString(value, "backgroundImageUrl", path, errors);
  optionalString(value, "completedStampColor", path, errors);
  optionalString(value, "fontFamily", path, errors);
  const slotShape = value.slotShape;
  if (slotShape !== "circle" && slotShape !== "square" && slotShape !== "rounded")
    add(errors, `${path}.slotShape`, "Expected circle, square, or rounded.", "invalid_enum");
  finiteNumber(value, "gridColumns", path, errors, 1);
  if (typeof value.gridColumns === "number" && !Number.isInteger(value.gridColumns))
    add(errors, `${path}.gridColumns`, "Expected an integer.", "invalid_integer");
  if (hasOwn(value, "unclaimedOpacity")) {
    finiteNumber(value, "unclaimedOpacity", path, errors, 0);
    if (typeof value.unclaimedOpacity === "number" && value.unclaimedOpacity > 1)
      add(errors, `${path}.unclaimedOpacity`, "Expected a value between 0 and 1.", "out_of_range");
  }
}

function externalReferences(value: unknown, path: string, errors: ValidationError[]): void {
  if (!Array.isArray(value)) {
    add(errors, path, "Expected an array.", "invalid_type");
    return;
  }
  value.forEach((item, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isRecord(item)) {
      add(errors, itemPath, "Expected an object.", "invalid_type");
      return;
    }
    requiredString(item, "type", itemPath, errors);
    requiredString(item, "id", itemPath, errors);
    optionalString(item, "url", itemPath, errors);
  });
}

function condition(
  value: unknown,
  path: string,
  errors: ValidationError[],
  isPublic: boolean,
): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a condition object.", "invalid_type");
    return;
  }
  const type = value.type;
  if (type === "qr") {
    if (isPublic) {
      if (hasOwn(value, "secretToken"))
        add(errors, `${path}.secretToken`, "Private field is not allowed.", "private_field");
    } else requiredString(value, "secretToken", path, errors);
    optionalString(value, "qrEntryUrl", path, errors);
    return;
  }
  if (type === "passcode") {
    if (isPublic) {
      for (const key of ["code", "caseSensitive", "normalizeWidth", "trim"])
        if (hasOwn(value, key))
          add(errors, `${path}.${key}`, "Private field is not allowed.", "private_field");
    } else {
      requiredString(value, "code", path, errors);
      for (const key of ["caseSensitive", "normalizeWidth", "trim"])
        optionalBoolean(value, key, path, errors);
    }
    return;
  }
  if (type === "gps") {
    finiteNumber(value, "latitude", path, errors);
    finiteNumber(value, "longitude", path, errors);
    finiteNumber(value, "radiusMeters", path, errors, 0);
    if (typeof value.radiusMeters === "number" && value.radiusMeters <= 0)
      add(errors, `${path}.radiusMeters`, "Expected a radius greater than 0.", "out_of_range");
    if (typeof value.latitude === "number" && (value.latitude < -90 || value.latitude > 90))
      add(errors, `${path}.latitude`, "Expected a latitude between -90 and 90.", "out_of_range");
    if (typeof value.longitude === "number" && (value.longitude < -180 || value.longitude > 180))
      add(
        errors,
        `${path}.longitude`,
        "Expected a longitude between -180 and 180.",
        "out_of_range",
      );
    return;
  }
  if (type === "nfc") {
    if (isPublic) {
      if (hasOwn(value, "tagId"))
        add(errors, `${path}.tagId`, "Private field is not allowed.", "private_field");
    } else requiredString(value, "tagId", path, errors);
    return;
  }
  if (type === "custom") {
    requiredString(value, "validatorName", path, errors);
    if (isPublic && hasOwn(value, "secretParams"))
      add(errors, `${path}.secretParams`, "Private field is not allowed.", "private_field");
    if (!isPublic && hasOwn(value, "secretParams") && !isRecord(value.secretParams))
      add(errors, `${path}.secretParams`, "Expected an object.", "invalid_type");
    return;
  }
  add(errors, `${path}.type`, "Unknown condition type.", "invalid_enum");
}

function unlockCondition(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected an unlock condition object.", "invalid_type");
    return;
  }
  if (value.type === "stamp_count") {
    finiteNumber(value, "count", path, errors, 0);
    return;
  }
  if (value.type === "stamps") {
    if (!Array.isArray(value.stampIds))
      add(errors, `${path}.stampIds`, "Expected an array.", "invalid_type");
    else
      value.stampIds.forEach((item, index) => {
        if (typeof item !== "string" || item.length === 0)
          add(
            errors,
            `${path}.stampIds[${index}]`,
            "Expected a non-empty string.",
            "required_string",
          );
      });
    return;
  }
  if (value.type === "all" || value.type === "any") {
    if (!Array.isArray(value.conditions))
      add(errors, `${path}.conditions`, "Expected an array.", "invalid_type");
    else
      value.conditions.forEach((item, index) => {
        unlockCondition(item, `${path}.conditions[${index}]`, errors);
      });
    return;
  }
  add(errors, `${path}.type`, "Unknown unlock condition type.", "invalid_enum");
}

function spot(value: unknown, path: string, errors: ValidationError[], isPublic: boolean): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a spot object.", "invalid_type");
    return;
  }
  requiredString(value, "id", path, errors);
  finiteNumber(value, "orderIndex", path, errors, 0);
  if (typeof value.orderIndex === "number" && !Number.isInteger(value.orderIndex))
    add(errors, `${path}.orderIndex`, "Expected an integer.", "invalid_integer");
  localizedText(value.name, `${path}.name`, errors);
  for (const key of ["description", "hint"])
    if (hasOwn(value, key)) localizedText(value[key], `${path}.${key}`, errors);
  for (const key of ["imageUrl", "iconUrl", "redirectUrlAfterClaim"])
    optionalString(value, key, path, errors);
  if (hasOwn(value, "location") && value.location !== undefined)
    location(value.location, `${path}.location`, errors);
  if (hasOwn(value, "availability") && value.availability !== undefined)
    spotAvailability(value.availability, `${path}.availability`, errors);
  if (hasOwn(value, "externalReferences") && value.externalReferences !== undefined)
    externalReferences(value.externalReferences, `${path}.externalReferences`, errors);
  if (hasOwn(value, "prerequisites") && value.prerequisites !== undefined) {
    if (!Array.isArray(value.prerequisites))
      add(errors, `${path}.prerequisites`, "Expected an array.", "invalid_type");
    else
      value.prerequisites.forEach((item, index) => {
        if (typeof item !== "string" || item.length === 0)
          add(
            errors,
            `${path}.prerequisites[${index}]`,
            "Expected a non-empty string.",
            "required_string",
          );
      });
  }
  if (!Array.isArray(value.conditions))
    add(errors, `${path}.conditions`, "Expected an array.", "invalid_type");
  else
    value.conditions.forEach((item, index) => {
      condition(item, `${path}.conditions[${index}]`, errors, isPublic);
    });
}

function timezone(value: unknown, path: string, errors: ValidationError[]): void {
  if (typeof value !== "string") {
    add(errors, path, "Expected a timezone string.", "invalid_type");
    return;
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
  } catch {
    add(errors, path, "Expected a valid IANA timezone.", "invalid_timezone");
  }
}

function availabilityHours(value: unknown, path: string, errors: ValidationError[]): void {
  if (!Array.isArray(value)) {
    add(errors, path, "Expected an array of hours.", "invalid_type");
    return;
  }
  const valid: AvailabilityHours[] = [];
  value.forEach((item, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isRecord(item)) {
      add(errors, itemPath, "Expected an hours object.", "invalid_type");
      return;
    }
    const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (typeof item.opensAt !== "string" || !timePattern.test(item.opensAt))
      add(errors, `${itemPath}.opensAt`, "Expected a time in HH:mm format.", "invalid_time");
    if (typeof item.closesAt !== "string" || !timePattern.test(item.closesAt))
      add(errors, `${itemPath}.closesAt`, "Expected a time in HH:mm format.", "invalid_time");
    if (typeof item.opensAt === "string" && typeof item.closesAt === "string")
      valid.push({ opensAt: item.opensAt, closesAt: item.closesAt });
  });
  const toMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const segments: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = valid.map(
    ({ opensAt, closesAt }) => {
      const start = toMinutes(opensAt);
      const end = toMinutes(closesAt);
      if (end === start) return [[0, 1440]];
      return end > start
        ? [[start, end]]
        : [
            [start, 1440],
            [0, end],
          ];
    },
  );
  for (let first = 0; first < segments.length; first += 1)
    for (let second = first + 1; second < segments.length; second += 1)
      if (
        segments[first]?.some(([start, end]) =>
          segments[second]?.some(([otherStart, otherEnd]) => start < otherEnd && otherStart < end),
        )
      )
        add(errors, path, "Hours must not overlap.", "overlapping_hours");
}

function spotAvailability(value: unknown, path: string, errors: ValidationError[]): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected an availability object.", "invalid_type");
    return;
  }
  if (hasOwn(value, "timezone")) timezone(value.timezone, `${path}.timezone`, errors);
  if (hasOwn(value, "weekly")) {
    if (!Array.isArray(value.weekly))
      add(errors, `${path}.weekly`, "Expected an array.", "invalid_type");
    else {
      const weekdays = new Set<number>();
      value.weekly.forEach((item, index) => {
        const itemPath = `${path}.weekly[${index}]`;
        if (!isRecord(item)) {
          add(errors, itemPath, "Expected a weekday schedule.", "invalid_type");
          return;
        }
        const day = item.dayOfWeek;
        if (typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6)
          add(
            errors,
            `${itemPath}.dayOfWeek`,
            "Expected a weekday from 0 to 6.",
            "invalid_weekday",
          );
        else if (weekdays.has(day))
          add(errors, `${itemPath}.dayOfWeek`, "Weekday is duplicated.", "duplicate_weekday");
        else weekdays.add(day);
        availabilityHours(item.hours, `${itemPath}.hours`, errors);
      });
      const schedules = value.weekly.filter(isRecord);
      for (const schedule of schedules) {
        if (typeof schedule.dayOfWeek !== "number" || !Array.isArray(schedule.hours)) continue;
        const nextSchedule = schedules.find(
          (candidate) => candidate.dayOfWeek === ((schedule.dayOfWeek as number) + 1) % 7,
        );
        if (nextSchedule === undefined || !Array.isArray(nextSchedule.hours)) continue;
        for (const period of schedule.hours) {
          if (
            !isRecord(period) ||
            typeof period.opensAt !== "string" ||
            typeof period.closesAt !== "string" ||
            period.closesAt > period.opensAt
          )
            continue;
          for (const nextPeriod of nextSchedule.hours) {
            if (
              isRecord(nextPeriod) &&
              typeof nextPeriod.opensAt === "string" &&
              nextPeriod.opensAt < period.closesAt
            )
              add(
                errors,
                `${path}.weekly`,
                "Overnight hours must not overlap the next day's hours.",
                "overlapping_hours",
              );
          }
        }
      }
    }
  }
  if (hasOwn(value, "exceptions")) {
    if (!Array.isArray(value.exceptions))
      add(errors, `${path}.exceptions`, "Expected an array.", "invalid_type");
    else {
      const dates = new Set<string>();
      value.exceptions.forEach((item, index) => {
        const itemPath = `${path}.exceptions[${index}]`;
        if (!isRecord(item)) {
          add(errors, itemPath, "Expected an exception object.", "invalid_type");
          return;
        }
        const date = item.date;
        if (
          typeof date !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
          new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date
        )
          add(errors, `${itemPath}.date`, "Expected a date in YYYY-MM-DD format.", "invalid_date");
        else if (dates.has(date))
          add(errors, `${itemPath}.date`, "Date is duplicated.", "duplicate_exception");
        else dates.add(date);
        optionalBoolean(item, "closed", itemPath, errors);
        if (hasOwn(item, "hours")) availabilityHours(item.hours, `${itemPath}.hours`, errors);
      });
    }
  }
}

function reward(value: unknown, path: string, errors: ValidationError[], isPublic: boolean): void {
  if (!isRecord(value)) {
    add(errors, path, "Expected a reward object.", "invalid_type");
    return;
  }
  requiredString(value, "id", path, errors);
  localizedText(value.title, `${path}.title`, errors);
  if (hasOwn(value, "description")) localizedText(value.description, `${path}.description`, errors);
  if (value.type !== "digital" && value.type !== "in_person")
    add(errors, `${path}.type`, "Unknown reward type.", "invalid_enum");
  if (
    !["manual_slide", "staff_passcode", "view_only", "server_claim"].includes(
      String(value.redemptionMethod),
    )
  )
    add(errors, `${path}.redemptionMethod`, "Unknown redemption method.", "invalid_enum");
  nonNegativeInteger(value, "requiredStampCount", path, errors);
  for (const key of ["stockLimit", "userClaimLimit"]) {
    if (hasOwn(value, key) && value[key] !== undefined) {
      nonNegativeInteger(value, key, path, errors);
    }
  }
  optionalString(value, "stockKey", path, errors);
  optionalString(value, "secondaryStockKey", path, errors);
  optionalString(value, "validUntil", path, errors);
  if (typeof value.validUntil === "string" && Number.isNaN(Date.parse(value.validUntil)))
    add(errors, `${path}.validUntil`, "Expected a valid date string.", "invalid_date");
  if (isPublic) {
    for (const key of ["staffPasscode", "digitalContentUrl"])
      if (hasOwn(value, key))
        add(errors, `${path}.${key}`, "Private field is not allowed.", "private_field");
  } else {
    optionalString(value, "staffPasscode", path, errors);
    optionalString(value, "digitalContentUrl", path, errors);
  }
  if (hasOwn(value, "conditions") && value.conditions !== undefined) {
    if (!Array.isArray(value.conditions))
      add(errors, `${path}.conditions`, "Expected an array.", "invalid_type");
    else
      value.conditions.forEach((item, index) => {
        unlockCondition(item, `${path}.conditions[${index}]`, errors);
      });
  }
}

function validate(value: unknown, isPublic: boolean): ReadonlyArray<ValidationError> {
  const errors: ValidationError[] = [];
  if (!isRecord(value)) {
    add(errors, "$", "Expected a configuration object.", "invalid_type");
    return errors;
  }
  requiredString(value, "id", "$", errors);
  requiredString(value, "version", "$", errors);
  localizedText(value.title, "$.title", errors);
  if (hasOwn(value, "description")) localizedText(value.description, "$.description", errors);
  if (hasOwn(value, "theme") && value.theme !== undefined) theme(value.theme, "$.theme", errors);
  if (hasOwn(value, "completion") && value.completion !== undefined)
    completion(value.completion, "$.completion", errors);
  if (hasOwn(value, "availability") && value.availability !== undefined) {
    if (!isRecord(value.availability))
      add(errors, "$.availability", "Expected an availability object.", "invalid_type");
    else {
      const availability = value.availability;
      for (const key of ["startsAt", "endsAt"] as const) {
        if (hasOwn(availability, key) && availability[key] !== undefined) {
          if (
            typeof availability[key] !== "string" ||
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
              availability[key] as string,
            ) ||
            !Number.isFinite(Date.parse(availability[key] as string))
          )
            add(errors, `$.availability.${key}`, "Expected an ISO 8601 date-time.", "invalid_date");
        }
      }
      if (
        typeof availability.startsAt === "string" &&
        typeof availability.endsAt === "string" &&
        Date.parse(availability.endsAt) <= Date.parse(availability.startsAt)
      )
        add(
          errors,
          "$.availability.endsAt",
          "End must be after start.",
          "invalid_availability_range",
        );
      if (hasOwn(availability, "timezone"))
        timezone(availability.timezone, "$.availability.timezone", errors);
    }
  }
  if (!Array.isArray(value.spots)) add(errors, "spots", "Expected an array.", "invalid_type");
  else
    value.spots.forEach((item, index) => {
      spot(item, `spots[${index}]`, errors, isPublic);
    });
  if (!Array.isArray(value.rewards)) add(errors, "rewards", "Expected an array.", "invalid_type");
  else
    value.rewards.forEach((item, index) => {
      reward(item, `rewards[${index}]`, errors, isPublic);
    });
  if (!isPublic) {
    optionalString(value, "staffPasscode", "$", errors);
    if (hasOwn(value, "inventory") && value.inventory !== undefined) {
      if (!isRecord(value.inventory))
        add(errors, "$.inventory", "Expected an object.", "invalid_type");
      else {
        for (const [key, item] of Object.entries(value.inventory)) {
          if (key === "global") {
            add(
              errors,
              "$.inventory.global",
              "Use sharedStock instead of global.",
              "deprecated_field",
            );
            continue;
          }
          if (item !== undefined) nonNegativeInteger(value.inventory, key, "$.inventory", errors);
        }
        if (hasOwn(value.inventory, "sharedStock") && hasOwn(value.inventory, "global"))
          add(
            errors,
            "$.inventory",
            "sharedStock and global cannot be configured together.",
            "conflicting_fields",
          );
      }
    }
    if (
      hasOwn(value, "inventoryMode") &&
      value.inventoryMode !== undefined &&
      value.inventoryMode !== "shared" &&
      value.inventoryMode !== "per_reward"
    )
      add(errors, "$.inventoryMode", "Expected shared or per_reward.", "invalid_enum");
    if (
      hasOwn(value, "serverMetadata") &&
      value.serverMetadata !== undefined &&
      !isRecord(value.serverMetadata)
    )
      add(errors, "$.serverMetadata", "Expected an object.", "invalid_type");
    if (
      hasOwn(value, "publicMetadata") &&
      value.publicMetadata !== undefined &&
      !isRecord(value.publicMetadata)
    )
      add(errors, "$.publicMetadata", "Expected an object.", "invalid_type");
    optionalString(value, "serverEndpoint", "$", errors);
  } else {
    for (const key of ["staffPasscode", "serverMetadata", "inventory", "inventoryMode"])
      if (hasOwn(value, key))
        add(errors, `$.${key}`, "Private field is not allowed.", "private_field");
    optionalString(value, "serverEndpoint", "$", errors);
  }
  return errors;
}

/** Validates relationships that can only be checked after all entities exist. */
export function validateRallyConfigRelations(
  config: AdminRallyConfig | PublicRallyConfig,
): ReadonlyArray<ValidationError> {
  const errors: ValidationError[] = [];
  const spotIds = new Set<string>();
  const rewardIds = new Set<string>();
  const orderIndexes = new Map<number, number>();

  config.spots.forEach((spot, index) => {
    if (spotIds.has(spot.id))
      add(errors, `spots[${index}].id`, "Spot ID must be unique.", "duplicate_spot_id");
    spotIds.add(spot.id);
    const previousIndex = orderIndexes.get(spot.orderIndex);
    if (previousIndex !== undefined)
      add(
        errors,
        `spots[${index}].orderIndex`,
        `orderIndex duplicates spots[${previousIndex}].`,
        "duplicate_order_index",
      );
    else orderIndexes.set(spot.orderIndex, index);
    if (spot.orderIndex < 0)
      add(
        errors,
        `spots[${index}].orderIndex`,
        "orderIndex must not be negative.",
        "negative_order_index",
      );
    spot.prerequisites?.forEach((prerequisite, prerequisiteIndex) => {
      if (
        !spotIds.has(prerequisite) &&
        !config.spots.some((candidate) => candidate.id === prerequisite)
      )
        add(
          errors,
          `spots[${index}].prerequisites[${prerequisiteIndex}]`,
          "Prerequisite spot does not exist.",
          "missing_prerequisite",
        );
    });
  });

  const completionCondition = config.completion?.condition;
  if (completionCondition?.type === "stamps") {
    const knownSpotIds = new Set(config.spots.map((spot) => spot.id));
    completionCondition.stampIds.forEach((stampId, stampIndex) => {
      if (!knownSpotIds.has(stampId))
        add(
          errors,
          `completion.condition.stampIds[${stampIndex}]`,
          "Referenced spot does not exist.",
          "missing_completion_spot",
        );
    });
  }

  config.rewards.forEach((reward, index) => {
    if (rewardIds.has(reward.id))
      add(errors, `rewards[${index}].id`, "Reward ID must be unique.", "duplicate_reward_id");
    rewardIds.add(reward.id);
    const visit = (condition: RewardUnlockCondition, path: string): void => {
      if (condition.type === "stamps")
        condition.stampIds.forEach((stampId, stampIndex) => {
          if (!spotIds.has(stampId))
            add(
              errors,
              `${path}.stampIds[${stampIndex}]`,
              "Referenced spot does not exist.",
              "missing_reward_spot",
            );
        });
      else if (condition.type === "all" || condition.type === "any")
        condition.conditions.forEach((nested, nestedIndex) => {
          visit(nested, `${path}.conditions[${nestedIndex}]`);
        });
    };
    reward.conditions?.forEach((condition, conditionIndex) => {
      visit(condition, `rewards[${index}].conditions[${conditionIndex}]`);
    });
    if (reward.requiredStampCount > config.spots.length)
      add(
        errors,
        `rewards[${index}].requiredStampCount`,
        "requiredStampCount cannot exceed the number of spots.",
        "required_stamp_count_exceeds_spots",
      );
    const inventory = "inventory" in config ? config.inventory : undefined;
    for (const [field, key] of [
      ["stockKey", reward.stockKey],
      ["secondaryStockKey", reward.secondaryStockKey],
    ] as const) {
      if (
        key !== undefined &&
        ((key === "__shared__" && inventory?.sharedStock === undefined) ||
          (key !== "__shared__" && inventory?.[key] === undefined))
      )
        add(
          errors,
          `rewards[${index}].${field}`,
          "Referenced inventory key does not exist.",
          "missing_inventory_key",
        );
    }
  });

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const cycleNodes = new Set<string>();
  const visitSpot = (spotId: string): void => {
    if (visiting.has(spotId)) {
      cycleNodes.add(spotId);
      return;
    }
    if (visited.has(spotId)) return;
    visiting.add(spotId);
    const spot = config.spots.find((candidate) => candidate.id === spotId);
    spot?.prerequisites?.forEach(visitSpot);
    visiting.delete(spotId);
    visited.add(spotId);
  };
  config.spots.forEach((spot) => {
    visitSpot(spot.id);
  });
  cycleNodes.forEach((spotId) => {
    const index = config.spots.findIndex((spot) => spot.id === spotId);
    add(
      errors,
      `spots[${index}].prerequisites`,
      "Prerequisites must form a DAG.",
      "cyclic_prerequisites",
    );
  });
  return errors;
}

export function safeParseAdminConfig(input: unknown): ParseResult<AdminRallyConfig> {
  const errors: ValidationError[] = [...validate(input, false)];
  if (errors.length === 0) errors.push(...validateRallyConfigRelations(input as AdminRallyConfig));
  return errors.length === 0
    ? { success: true, data: input as AdminRallyConfig }
    : { success: false, errors };
}

export function parseAdminConfig(input: unknown): AdminRallyConfig {
  const result = safeParseAdminConfig(input);
  if (!result.success) throw new ConfigValidationError(result.errors);
  return result.data;
}

export function safeParsePublicConfig(input: unknown): ParseResult<PublicRallyConfig> {
  const errors: ValidationError[] = [...validate(input, true)];
  if (errors.length === 0) errors.push(...validateRallyConfigRelations(input as PublicRallyConfig));
  return errors.length === 0
    ? { success: true, data: input as PublicRallyConfig }
    : { success: false, errors };
}

export function parsePublicConfig(input: unknown): PublicRallyConfig {
  const result = safeParsePublicConfig(input);
  if (!result.success) throw new ConfigValidationError(result.errors);
  return result.data;
}

export type {
  AdminRallyConfig,
  CheckInCondition,
  PublicRallyConfig,
  Reward,
  RewardUnlockCondition,
  SheetTheme,
};
