import { describe, expect, it } from "vitest";
import {
  parseAdminConfig,
  safeParseAdminConfig,
  safeParsePublicConfig,
  toPublicConfig,
  updateLocalizedField,
  validateRallyConfigRelations,
} from "../src/index.js";

const validAdmin = {
  id: "rally",
  version: "1",
  title: { ja: "ラリー", en: "Rally" },
  spots: [
    {
      id: "spot-1",
      orderIndex: 0,
      name: { ja: "入口", en: "Entrance" },
      conditions: [
        { type: "passcode", code: "OPEN" },
        { type: "gps", latitude: 35.6, longitude: 139.7, radiusMeters: 50 },
      ],
    },
  ],
  rewards: [],
} as const;

describe("configuration parsing", () => {
  it.each(["normalizeWidth", "trim"])("accepts a boolean %s only on private passcodes", (key) => {
    const config = (value: unknown) => ({
      ...validAdmin,
      spots: [
        {
          ...validAdmin.spots[0],
          conditions: [{ type: "passcode", code: "OPEN", [key]: value }],
        },
      ],
    });
    expect(safeParseAdminConfig(config("yes")).success).toBe(false);
    const admin = parseAdminConfig(config(true));
    const publicConfig = toPublicConfig(admin);
    expect(publicConfig.spots[0]?.conditions).toEqual([{ type: "passcode" }]);
    const invalid = safeParsePublicConfig({
      ...publicConfig,
      spots: [{ ...publicConfig.spots[0], conditions: [{ type: "passcode", [key]: true }] }],
    });
    expect(invalid.success).toBe(false);
  });

  it("validates availability timezones, hours, and rally date ranges", () => {
    const result = safeParseAdminConfig({
      ...validAdmin,
      availability: {
        startsAt: "2026-09-27T00:00:00Z",
        endsAt: "2026-09-26T00:00:00Z",
        timezone: "Invalid/Zone",
      },
      spots: [
        {
          ...validAdmin.spots[0],
          availability: {
            timezone: "UTC",
            weekly: [
              {
                dayOfWeek: 7,
                hours: [
                  { opensAt: "10:00", closesAt: "12:00" },
                  { opensAt: "11:00", closesAt: "13:00" },
                ],
              },
            ],
          },
        },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.errors.map(({ code }) => code)).toEqual(
        expect.arrayContaining([
          "invalid_availability_range",
          "invalid_timezone",
          "invalid_weekday",
          "overlapping_hours",
        ]),
      );
  });
  it("rejects negative and fractional inventory values", () => {
    const result = safeParseAdminConfig({
      id: "rally",
      version: "1",
      title: "Rally",
      inventory: { sharedStock: -1, global: 1.5, reward: 0 },
      spots: [],
      rewards: [
        {
          id: "reward",
          title: "Reward",
          type: "digital",
          redemptionMethod: "server_claim",
          requiredStampCount: 0,
          stockLimit: -2,
        },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.errors.map((error) => error.path)).toEqual(
        expect.arrayContaining([
          "$.inventory.sharedStock",
          "$.inventory.global",
          "rewards[0].stockLimit",
        ]),
      );
  });
  it("returns a typed value for valid admin configuration", () => {
    expect(parseAdminConfig(validAdmin).id).toBe("rally");
  });

  it("reports nested field paths", () => {
    const result = safeParseAdminConfig({
      ...validAdmin,
      spots: [{ ...validAdmin.spots[0], conditions: [{ type: "gps", latitude: 200 }] }],
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.errors.map((error) => error.path)).toContain(
        "spots[0].conditions[0].longitude",
      );
  });

  it("rejects private fields in public configuration", () => {
    const result = safeParsePublicConfig({ ...validAdmin, staffPasscode: "secret" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors[0]?.code).toBe("private_field");
  });

  it("validates public location and completion fields", () => {
    const result = safeParseAdminConfig({
      ...validAdmin,
      completion: { condition: { type: "stamps", stampIds: ["spot-1", "spot-1"] } },
      spots: [{ ...validAdmin.spots[0], location: { latitude: 91, longitude: 139 } }],
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.errors.map((error) => error.path)).toEqual(
        expect.arrayContaining([
          "spots[0].location.latitude",
          "$.completion.condition.stampIds[1]",
        ]),
      );
  });

  it("preserves location and completion in the public projection", () => {
    const config = {
      ...validAdmin,
      completion: { condition: { type: "stamp_count" as const, count: 1 } },
      spots: [
        { ...validAdmin.spots[0], location: { latitude: 35, longitude: 139, address: "Tokyo" } },
      ],
    };
    expect(toPublicConfig(parseAdminConfig(config))).toMatchObject({
      completion: config.completion,
      spots: [{ location: config.spots[0]?.location }],
    });
  });
});

describe("localized updates", () => {
  it("preserves other locale values immutably", () => {
    const current = { ja: "日本語", en: "English" } as const;
    const next = updateLocalizedField(current, "ja", "更新");
    expect(next).toEqual({ ja: "更新", en: "English" });
    expect(current).toEqual({ ja: "日本語", en: "English" });
  });
});

describe("configuration relationships", () => {
  it("filters duplicate IDs, missing prerequisites, duplicate order indexes, and reward references", () => {
    const errors = validateRallyConfigRelations({
      ...validAdmin,
      spots: [
        { ...validAdmin.spots[0], id: "duplicate", orderIndex: 0, prerequisites: ["missing"] },
        { ...validAdmin.spots[0], id: "duplicate", orderIndex: 0 },
      ],
      rewards: [
        {
          id: "reward",
          title: "Reward",
          type: "digital",
          redemptionMethod: "view_only",
          requiredStampCount: 0,
          conditions: [{ type: "stamps", stampIds: ["missing"] }],
        },
        {
          id: "reward",
          title: "Reward 2",
          type: "digital",
          redemptionMethod: "view_only",
          requiredStampCount: 0,
        },
      ],
    });
    expect(errors.map((error) => error.code)).toEqual(
      expect.arrayContaining([
        "duplicate_spot_id",
        "missing_prerequisite",
        "duplicate_order_index",
        "missing_reward_spot",
        "duplicate_reward_id",
      ]),
    );
  });

  it("detects prerequisite cycles", () => {
    const errors = validateRallyConfigRelations({
      ...validAdmin,
      spots: [
        { ...validAdmin.spots[0], id: "a", prerequisites: ["b"] },
        { ...validAdmin.spots[0], id: "b", prerequisites: ["a"], orderIndex: 1 },
      ],
    });
    expect(errors.some((error) => error.code === "cyclic_prerequisites")).toBe(true);
  });

  it("enforces semantic opacity, inventory-key, and reward-count constraints", () => {
    const invalidTheme = safeParseAdminConfig({
      ...validAdmin,
      theme: {
        primaryColor: "#000",
        cardBackgroundColor: "#fff",
        textColor: "#000",
        slotShape: "rounded",
        gridColumns: 3,
        unclaimedOpacity: 1.1,
      },
    });
    expect(invalidTheme.success).toBe(false);
    if (!invalidTheme.success)
      expect(invalidTheme.errors.map((error) => error.code)).toContain("out_of_range");

    const result = safeParseAdminConfig({
      ...validAdmin,
      inventory: { sharedStock: 1 },
      rewards: [
        {
          id: "reward",
          title: "Reward",
          type: "digital",
          redemptionMethod: "view_only",
          requiredStampCount: 2,
          stockKey: "missing",
        },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.errors.map((error) => error.code)).toEqual(
        expect.arrayContaining(["missing_inventory_key", "required_stamp_count_exceeds_spots"]),
      );
  });
});
