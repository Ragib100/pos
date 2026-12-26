import { describe, expect, it } from "vitest";

import { pickFromSearch } from "@/lib/catalog/lookup";
import {
  addPickedToCart,
  emptyPosDraft,
  toPreviewBody,
  toSaleCreateBody,
  toSaleUpdateBody,
} from "@/lib/terminal/pos-cart";
import { makeLookupItem } from "@/test/fixtures";

import { couponReasonKey, normalizeCouponCode, toCouponValidateBody } from "./offers";

describe("offers and coupon helpers", () => {
  it("normalizes coupon codes including Bangla digits and whitespace (D-104)", () => {
    expect(normalizeCouponCode("  eid-2026 ")).toBe("EID-2026");
    expect(normalizeCouponCode("save১০")).toBe("SAVE10");
  });

  it("builds coupons.validate body and forwards coupon_code in sale payloads", () => {
    let draft = emptyPosDraft("req-promo-1");
    draft = addPickedToCart(draft, pickFromSearch(makeLookupItem({ variant_id: "v-1" }))).draft;
    draft = {
      ...draft,
      couponCode: "save10",
      customer: {
        id: "cust-1",
        name: "Karim",
        phone: "01711000001",
        group: null,
        loyalty_points: 0,
        due_balance: "0.00",
        store_credit_balance: "0.00",
        credit_limit: "0.00",
      },
    };

    expect(toCouponValidateBody(" save10 ", draft)).toEqual({
      code: "SAVE10",
      customer_id: "cust-1",
      lines: [{ variant_id: "v-1", unit_id: "u-kg", quantity: "1" }],
    });
    expect(toPreviewBody(draft).coupon_code).toBe("SAVE10");
    expect(toSaleCreateBody(draft, "held").coupon_code).toBe("SAVE10");
    expect(toSaleUpdateBody(draft).coupon_code).toBe("SAVE10");
  });

  it("maps every D-104 coupon reason_code to a translation key", () => {
    expect(couponReasonKey("NOT_FOUND")).toBe("couponReason_NOT_FOUND");
    expect(couponReasonKey("INACTIVE")).toBe("couponReason_INACTIVE");
    expect(couponReasonKey("NOT_STARTED")).toBe("couponReason_NOT_STARTED");
    expect(couponReasonKey("NOT_NOW")).toBe("couponReason_NOT_NOW");
    expect(couponReasonKey("EXPIRED")).toBe("couponReason_EXPIRED");
    expect(couponReasonKey("USED_UP")).toBe("couponReason_USED_UP");
    expect(couponReasonKey("CUSTOMER_REQUIRED")).toBe("couponReason_CUSTOMER_REQUIRED");
    expect(couponReasonKey("CUSTOMER_LIMIT")).toBe("couponReason_CUSTOMER_LIMIT");
    expect(couponReasonKey("NOT_APPLICABLE")).toBe("couponReason_NOT_APPLICABLE");
    expect(couponReasonKey("UNKNOWN")).toBe("couponReason_INVALID");
    expect(couponReasonKey(null)).toBe("couponReason_INVALID");
  });
});
