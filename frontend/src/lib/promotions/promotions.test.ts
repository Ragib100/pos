import { describe, expect, it } from "vitest";

import {
  emptyCouponForm,
  emptyPromotionForm,
  isValidCouponCode,
  toCouponCreateBody,
  toCouponPatchBody,
  toPromotionBody,
  validatePromotionForm,
} from "./promotions";

describe("promotion and coupon helpers", () => {
  it("validates promotion rules including D-104 bogo scope and schedule time pairs", () => {
    const form = emptyPromotionForm("2026-12-26");
    form.name = "BOGO Offer";
    form.promoType = "bogo";
    form.scope = "bill";
    form.fromTime = "10:00";
    form.toTime = "";
    const issues = validatePromotionForm(form);
    expect(issues).toContain("bogo_scope_invalid");
    expect(issues).toContain("schedule_time_pair");

    form.scope = "item";
    form.toTime = "18:00";
    form.weekdays = [5, 6];
    form.targets = [
      { id: "t1", variantId: "v-1", variantLabel: "Rice", categoryId: "", branchId: "b-1" },
    ];
    expect(validatePromotionForm(form)).toEqual([]);

    expect(toPromotionBody(form)).toMatchObject({
      name: "BOGO Offer",
      promo_type: "bogo",
      scope: "item",
      config: { buy_qty: 2, free_qty: 1 },
      schedule: { weekdays: [5, 6], from_time: "10:00", to_time: "18:00" },
      priority: 10,
      targets: [{ variant_id: "v-1", branch_id: "b-1" }],
    });
  });

  it("serializes min_purchase config with decimal strings", () => {
    const form = emptyPromotionForm("2026-12-26");
    form.name = "Spend 500 Save 50";
    form.promoType = "min_purchase";
    form.scope = "bill";
    form.minAmount = "500";
    form.minRewardMode = "amount";
    form.amount = "50";
    expect(validatePromotionForm(form)).toEqual([]);
    expect(toPromotionBody(form).config).toEqual({ min_amount: "500.00", amount: "50.00" });
  });

  it("validates coupon codes and locks code/promotion on patch when used (D-104)", () => {
    expect(isValidCouponCode("eid_2026")).toBe(true);
    expect(isValidCouponCode("ab")).toBe(false);
    expect(isValidCouponCode("BAD CODE!")).toBe(false);

    const c = emptyCouponForm();
    c.promotionId = "p-1";
    c.code = " save-10 ";
    c.usageLimit = "100";
    c.perCustomerLimit = "2";
    expect(toCouponCreateBody(c)).toMatchObject({
      promotion_id: "p-1",
      code: "SAVE-10",
      usage_limit: 100,
      per_customer_limit: 2,
    });

    const usedPatch = toCouponPatchBody(c, true);
    expect(usedPatch.code).toBeUndefined();
    expect(usedPatch.promotion_id).toBeUndefined();
    expect(usedPatch.usage_limit).toBe(100);
  });
});
