import { describe, expect, it } from "vitest";

import { settingsSchema, toForm, toPatch, type ShopSettings } from "./settings-schema";

const messages = {
  required: "Required",
  wholeNumber: "Whole number",
  invalidNumber: "Enter a number",
  tooManyDecimals: "Too many decimals",
  negativeNotAllowed: "Negative",
  scaleTotal: "Must add up to 10",
  scalePrefixInvalid: "Two digits, not 20",
};

const settings: ShopSettings = {
  vat_regime: "standard",
  turnover_tax_percent: "4.00",
  service_charge_percent: "0.00",
  return_days: 7,
  stock_policy: "warn_allow",
  idle_lock_minutes: 5,
  approval_minutes: 5,
  digits: "bn",
  loyalty_rule: { points_per_amount: "100.00", point_value: "1.00" },
  expiry_warning_days: 30,
  scale_barcode: null,
};

describe("settings form", () => {
  it("round-trips the server's settings", () => {
    expect(toPatch(toForm(settings))).toEqual(settings);
    const withScale = {
      ...settings,
      scale_barcode: {
        prefix: "21",
        item_digits: 5,
        value_type: "weight" as const,
        value_digits: 5,
      },
    };
    expect(toPatch(toForm(withScale))).toEqual(withScale);
  });

  it("accepts valid values and reports field errors", () => {
    const schema = settingsSchema(messages);
    expect(schema.safeParse(toForm(settings)).success).toBe(true);

    const bad = schema.safeParse({
      ...toForm(settings),
      idle_lock_minutes: "0",
      approval_minutes: "61",
      service_charge_percent: "1.234",
      scale_enabled: true,
      scale_prefix: "20",
      scale_item_digits: "5",
      scale_value_digits: "4",
    });
    expect(bad.success).toBe(false);
    const issues = Object.fromEntries(bad.error!.issues.map((i) => [i.path.join("."), i.message]));
    expect(issues).toEqual({
      idle_lock_minutes: "Whole number (1–120)",
      approval_minutes: "Whole number (1–60)",
      service_charge_percent: "Too many decimals",
      scale_prefix: "Two digits, not 20",
      scale_value_digits: "Must add up to 10",
    });
  });

  it("sends decimals as strings and turns the scale off with null", () => {
    const patch = toPatch({
      ...toForm(settings),
      service_charge_percent: "১০.৫",
      scale_enabled: false,
    });
    expect(patch.service_charge_percent).toBe("10.5");
    expect(patch.scale_barcode).toBeNull();
  });
});
