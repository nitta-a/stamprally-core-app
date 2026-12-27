import type { PasscodeCondition } from "../domain/models.js";

export interface PasscodeCheckResult {
  readonly success: boolean;
  readonly message?: string;
}
export function normalizePasscode(input: string, caseSensitive = false): string {
  const normalized = input.normalize("NFKC").trim();
  return caseSensitive ? normalized : normalized.toUpperCase();
}

export function matchesPasscode(input: string, condition: PasscodeCondition): boolean {
  const normalize = (value: string) => {
    // Limit compatibility folding to width variants, keeping other symbols such as ① distinct.
    if (condition.normalizeWidth)
      value = value.replace(/[\u3000\uff01-\uffee]+/gu, (part) => part.normalize("NFKC"));
    if (condition.trim) value = value.trim();
    if (condition.caseSensitive === false) return value.toLocaleLowerCase();
    return value;
  };
  const code = normalize(condition.code);
  return code !== "" && normalize(input) === code;
}

export function verifyPasscode(
  inputCode: string,
  condition: PasscodeCondition,
): PasscodeCheckResult {
  const success =
    condition.normalizeWidth === undefined && condition.trim === undefined
      ? normalizePasscode(inputCode, condition.caseSensitive) ===
        normalizePasscode(condition.code, condition.caseSensitive)
      : matchesPasscode(inputCode, {
          caseSensitive: false,
          normalizeWidth: true,
          trim: true,
          ...condition,
        });
  if (success) return { success };
  return { success, message: "The passcode is invalid." };
}
