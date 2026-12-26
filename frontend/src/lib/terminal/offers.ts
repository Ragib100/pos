import { useQuery } from "@tanstack/react-query";

import { api, call } from "@/lib/api/client";
import { toAsciiDigits } from "@/lib/decimal";
import type { PosDraft } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type ActivePromotionOut = components["schemas"]["ActivePromotionOut"];
export type OfferOut = components["schemas"]["OfferOut"];
export type ValidateIn = components["schemas"]["ValidateIn"];
export type ValidateOut = components["schemas"]["ValidateOut"];

export type CouponReasonKey =
  | "couponReason_NOT_FOUND"
  | "couponReason_INACTIVE"
  | "couponReason_NOT_STARTED"
  | "couponReason_NOT_NOW"
  | "couponReason_EXPIRED"
  | "couponReason_USED_UP"
  | "couponReason_CUSTOMER_REQUIRED"
  | "couponReason_CUSTOMER_LIMIT"
  | "couponReason_NOT_APPLICABLE"
  | "couponReason_INVALID";

export const offerKeys = {
  active: (branchId?: string) => ["promotions", "active", branchId ?? "current"] as const,
};

/** Normalizes a typed coupon code (trims, converts Bangla digits, upper-cases per D-104). */
export function normalizeCouponCode(raw: string): string {
  return toAsciiDigits(raw).trim().toUpperCase();
}

/** Builds the `coupons.validate` request body for the current POS draft (D-104, D-105). */
export function toCouponValidateBody(rawCode: string, draft: PosDraft): ValidateIn {
  const body: ValidateIn = {
    code: normalizeCouponCode(rawCode),
    customer_id: draft.customer?.id ?? null,
  };
  if (draft.lines.length > 0) {
    body.lines = draft.lines.map((line) => ({
      variant_id: line.item.variant_id,
      unit_id: line.unitId,
      quantity: line.quantity,
    }));
  }
  return body;
}

/** Maps a `coupons.validate` / `COUPON_INVALID` reason_code to a strict `posSale` translation key. */
export function couponReasonKey(reasonCode: string | null | undefined): CouponReasonKey {
  switch (reasonCode) {
    case "NOT_FOUND":
      return "couponReason_NOT_FOUND";
    case "INACTIVE":
      return "couponReason_INACTIVE";
    case "NOT_STARTED":
      return "couponReason_NOT_STARTED";
    case "NOT_NOW":
      return "couponReason_NOT_NOW";
    case "EXPIRED":
      return "couponReason_EXPIRED";
    case "USED_UP":
      return "couponReason_USED_UP";
    case "CUSTOMER_REQUIRED":
      return "couponReason_CUSTOMER_REQUIRED";
    case "CUSTOMER_LIMIT":
      return "couponReason_CUSTOMER_LIMIT";
    case "NOT_APPLICABLE":
      return "couponReason_NOT_APPLICABLE";
    default:
      return "couponReason_INVALID";
  }
}

/**
 * Loads currently active automatic promotions for the PG-40 offers banner (`promotions.active`).
 * Degrades gracefully to an empty list if the non-blocking banner call fails.
 */
export function useActivePromotions(branchId: string | undefined, enabled: boolean) {
  return useQuery<ActivePromotionOut[]>({
    queryKey: offerKeys.active(branchId),
    queryFn: async () => {
      try {
        return await call(
          api.GET("/api/v1/promotions/active", {
            params: { query: branchId ? { branch_id: branchId } : undefined },
          }),
        );
      } catch {
        return [];
      }
    },
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}
