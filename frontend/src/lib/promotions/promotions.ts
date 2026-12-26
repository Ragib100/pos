import { MONEY_PLACES, toAsciiDigits, toFixedPlaces } from "@/lib/decimal";
import { normalizeCouponCode } from "@/lib/terminal/offers";
import { isPositiveDecimal, parseScaled } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type PromotionOut = components["schemas"]["PromotionOut"];
export type PromotionIn = components["schemas"]["PromotionIn"];
export type PromotionPatch = components["schemas"]["PatchedPromotionPatch"];
export type PromoType = components["schemas"]["PromoTypeEnum"];
export type PromotionScope = components["schemas"]["PromotionScopeEnum"];
export type TargetIn = components["schemas"]["TargetIn"];
export type TargetOut = components["schemas"]["TargetOut"];
export type CouponOut = components["schemas"]["CouponOut"];
export type CouponIn = components["schemas"]["CouponIn"];
export type CouponPatch = components["schemas"]["PatchedCouponPatch"];
export type RedemptionOut = components["schemas"]["RedemptionOut"];

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

export const promotionKeys = {
  all: ["promotions"] as const,
  list: (filters: Record<string, string>) => [...promotionKeys.all, "list", filters] as const,
  detail: (id: string) => [...promotionKeys.all, "detail", id] as const,
  coupons: ["coupons"] as const,
  couponList: (filters: Record<string, string>) =>
    [...promotionKeys.coupons, "list", filters] as const,
  couponDetail: (id: string) => [...promotionKeys.coupons, "detail", id] as const,
  couponRedemptions: (id: string) => [...promotionKeys.coupons, "redemptions", id] as const,
};

export type PromotionTargetDraft = {
  id: string;
  variantId: string;
  variantLabel: string;
  categoryId: string;
  branchId: string;
};

export type PromotionFormValues = {
  name: string;
  promoType: PromoType;
  scope: PromotionScope;
  percent: string;
  amount: string;
  buyQty: string;
  freeQty: string;
  minAmount: string;
  minRewardMode: "percent" | "amount";
  startsAt: string;
  endsAt: string;
  weekdays: number[];
  fromTime: string;
  toTime: string;
  priority: string;
  isStackable: boolean;
  status: "active" | "inactive";
  targets: PromotionTargetDraft[];
};

/** Converts an ISO timestamp to `YYYY-MM-DDTHH:MM` for `<input type="datetime-local">`. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const match = iso.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return match ? match[1] : "";
}

/** Converts a `YYYY-MM-DDTHH:MM` input string to an ISO-8601 timestamp string. */
export function localInputToIso(local: string): string {
  const trimmed = local.trim();
  if (!trimmed) return "";
  return trimmed.length === 16 ? `${trimmed}:00Z` : trimmed;
}

export function emptyPromotionForm(defaultStartDate: string): PromotionFormValues {
  return {
    name: "",
    promoType: "percent",
    scope: "item",
    percent: "10.00",
    amount: "",
    buyQty: "2",
    freeQty: "1",
    minAmount: "500.00",
    minRewardMode: "percent",
    startsAt: `${defaultStartDate}T00:00`,
    endsAt: "",
    weekdays: [],
    fromTime: "",
    toTime: "",
    priority: "10",
    isStackable: false,
    status: "active",
    targets: [],
  };
}

export function promotionFormFromOut(promo: PromotionOut): PromotionFormValues {
  const cfg = (promo.config && typeof promo.config === "object" ? promo.config : {}) as Record<
    string,
    unknown
  >;
  const sched = (
    promo.schedule && typeof promo.schedule === "object" ? promo.schedule : {}
  ) as Record<string, unknown>;
  const weekdays = Array.isArray(sched.weekdays)
    ? sched.weekdays.filter((d): d is number => typeof d === "number" && d >= 1 && d <= 7)
    : [];
  const hasAmount = typeof cfg.amount === "string" || typeof cfg.amount === "number";

  return {
    name: promo.name,
    promoType:
      promo.promo_type === "fixed" ||
      promo.promo_type === "bogo" ||
      promo.promo_type === "min_purchase"
        ? promo.promo_type
        : "percent",
    scope: promo.scope === "category" || promo.scope === "bill" ? promo.scope : "item",
    percent: cfg.percent != null ? String(cfg.percent) : "",
    amount: cfg.amount != null ? String(cfg.amount) : "",
    buyQty: cfg.buy_qty != null ? String(cfg.buy_qty) : "2",
    freeQty: cfg.free_qty != null ? String(cfg.free_qty) : "1",
    minAmount: cfg.min_amount != null ? String(cfg.min_amount) : "",
    minRewardMode: hasAmount && cfg.percent == null ? "amount" : "percent",
    startsAt: isoToLocalInput(promo.starts_at),
    endsAt: isoToLocalInput(promo.ends_at),
    weekdays,
    fromTime: typeof sched.from_time === "string" ? sched.from_time : "",
    toTime: typeof sched.to_time === "string" ? sched.to_time : "",
    priority: String(promo.priority),
    isStackable: promo.is_stackable,
    status: promo.status === "inactive" ? "inactive" : "active",
    targets: promo.targets.map((tgt, idx) => ({
      id: `tgt-${idx}`,
      variantId: tgt.variant_id ?? "",
      variantLabel: tgt.variant_id ?? "",
      categoryId: tgt.category_id ?? "",
      branchId: tgt.branch_id ?? "",
    })),
  };
}

export type PromotionFormIssue =
  | "name_required"
  | "bogo_scope_invalid"
  | "percent_invalid"
  | "amount_invalid"
  | "bogo_qty_invalid"
  | "min_amount_invalid"
  | "starts_at_required"
  | "schedule_time_pair"
  | "priority_invalid";

function isValidPercent(raw: string): boolean {
  const units = parseScaled(raw, MONEY_PLACES);
  return units !== null && units > BigInt(0) && units <= BigInt(10000);
}

function isWholeBetween(raw: string, min: number, max: number): boolean {
  const digits = toAsciiDigits(raw).trim();
  if (!/^\d+$/.test(digits)) return false;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

export function validatePromotionForm(v: PromotionFormValues): PromotionFormIssue[] {
  const issues: PromotionFormIssue[] = [];
  if (!v.name.trim()) issues.push("name_required");
  if (v.promoType === "bogo" && v.scope === "bill") issues.push("bogo_scope_invalid");

  if (v.promoType === "percent") {
    if (!isValidPercent(v.percent)) issues.push("percent_invalid");
  } else if (v.promoType === "fixed") {
    if (!isPositiveDecimal(v.amount, MONEY_PLACES)) issues.push("amount_invalid");
  } else if (v.promoType === "bogo") {
    if (!isWholeBetween(v.buyQty, 1, 1000) || !isWholeBetween(v.freeQty, 1, 1000)) {
      issues.push("bogo_qty_invalid");
    }
  } else if (v.promoType === "min_purchase") {
    if (!isPositiveDecimal(v.minAmount, MONEY_PLACES)) issues.push("min_amount_invalid");
    if (v.minRewardMode === "percent") {
      if (!isValidPercent(v.percent)) issues.push("percent_invalid");
    } else if (!isPositiveDecimal(v.amount, MONEY_PLACES)) {
      issues.push("amount_invalid");
    }
  }

  if (!v.startsAt.trim()) issues.push("starts_at_required");
  if (Boolean(v.fromTime.trim()) !== Boolean(v.toTime.trim())) {
    issues.push("schedule_time_pair");
  }
  const priorityStr = toAsciiDigits(v.priority).trim();
  if (!/^-?\d+$/.test(priorityStr)) issues.push("priority_invalid");

  return issues;
}

/** Builds a `PromotionIn` payload matching D-104 config, schedule, and target rules. */
export function toPromotionBody(v: PromotionFormValues): PromotionIn {
  let config: Record<string, unknown>;
  if (v.promoType === "percent") {
    config = { percent: toFixedPlaces(v.percent, MONEY_PLACES) };
  } else if (v.promoType === "fixed") {
    config = { amount: toFixedPlaces(v.amount, MONEY_PLACES) };
  } else if (v.promoType === "bogo") {
    config = {
      buy_qty: Number(toAsciiDigits(v.buyQty).trim()),
      free_qty: Number(toAsciiDigits(v.freeQty).trim()),
    };
  } else {
    config = {
      min_amount: toFixedPlaces(v.minAmount, MONEY_PLACES),
      ...(v.minRewardMode === "percent"
        ? { percent: toFixedPlaces(v.percent, MONEY_PLACES) }
        : { amount: toFixedPlaces(v.amount, MONEY_PLACES) }),
    };
  }

  const schedule: Record<string, unknown> = {};
  if (v.weekdays.length > 0) schedule.weekdays = [...v.weekdays].sort((a, b) => a - b);
  if (v.fromTime.trim() && v.toTime.trim()) {
    schedule.from_time = v.fromTime.trim();
    schedule.to_time = v.toTime.trim();
  }

  const targets: TargetIn[] = [];
  for (const tgt of v.targets) {
    if (v.scope === "item" && tgt.variantId) {
      targets.push({
        variant_id: tgt.variantId,
        branch_id: tgt.branchId || null,
      });
    } else if (v.scope === "category" && tgt.categoryId) {
      targets.push({
        category_id: tgt.categoryId,
        branch_id: tgt.branchId || null,
      });
    } else if (v.scope === "bill" && tgt.branchId) {
      targets.push({ branch_id: tgt.branchId });
    }
  }

  return {
    name: v.name.trim(),
    promo_type: v.promoType,
    scope: v.scope,
    config,
    starts_at: localInputToIso(v.startsAt),
    ends_at: v.endsAt.trim() ? localInputToIso(v.endsAt) : null,
    schedule: Object.keys(schedule).length > 0 ? schedule : {},
    priority: Number(toAsciiDigits(v.priority).trim()),
    is_stackable: v.isStackable,
    status: v.status,
    targets,
  };
}

// ---------------------------------------------------------------------------
// Coupons (D-104, PG-65)
// ---------------------------------------------------------------------------

export type CouponFormValues = {
  promotionId: string;
  code: string;
  usageLimit: string;
  perCustomerLimit: string;
  validFrom: string;
  expiresAt: string;
  status: "active" | "inactive";
};

export function emptyCouponForm(): CouponFormValues {
  return {
    promotionId: "",
    code: "",
    usageLimit: "",
    perCustomerLimit: "",
    validFrom: "",
    expiresAt: "",
    status: "active",
  };
}

export function couponFormFromOut(c: CouponOut): CouponFormValues {
  return {
    promotionId: c.promotion.id,
    code: c.code,
    usageLimit: c.usage_limit != null ? String(c.usage_limit) : "",
    perCustomerLimit: c.per_customer_limit != null ? String(c.per_customer_limit) : "",
    validFrom: isoToLocalInput(c.valid_from),
    expiresAt: isoToLocalInput(c.expires_at),
    status: c.status === "inactive" ? "inactive" : "active",
  };
}

/** D-104: coupon codes are 3 to 50 characters of A-Z, 0-9, `-`, and `_`. */
export function isValidCouponCode(raw: string): boolean {
  return /^[A-Z0-9_-]{3,50}$/.test(normalizeCouponCode(raw));
}

function parseOptionalLimit(raw: string): number | null {
  const digits = toAsciiDigits(raw).trim();
  if (!digits) return null;
  if (!/^[1-9]\d*$/.test(digits)) return null;
  return Number(digits);
}

export function toCouponCreateBody(v: CouponFormValues): CouponIn {
  return {
    promotion_id: v.promotionId,
    code: normalizeCouponCode(v.code),
    usage_limit: parseOptionalLimit(v.usageLimit),
    per_customer_limit: parseOptionalLimit(v.perCustomerLimit),
    valid_from: v.validFrom.trim() ? localInputToIso(v.validFrom) : null,
    expires_at: v.expiresAt.trim() ? localInputToIso(v.expiresAt) : null,
    status: v.status,
  };
}

export function toCouponPatchBody(v: CouponFormValues, isUsed: boolean): CouponPatch {
  const patch: CouponPatch = {
    usage_limit: parseOptionalLimit(v.usageLimit),
    per_customer_limit: parseOptionalLimit(v.perCustomerLimit),
    valid_from: v.validFrom.trim() ? localInputToIso(v.validFrom) : null,
    expires_at: v.expiresAt.trim() ? localInputToIso(v.expiresAt) : null,
    status: v.status,
  };
  // D-104: A used coupon keeps its code and promotion.
  if (!isUsed) {
    patch.promotion_id = v.promotionId;
    patch.code = normalizeCouponCode(v.code);
  }
  return patch;
}
