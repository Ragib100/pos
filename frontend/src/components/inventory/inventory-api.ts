import { useQuery } from "@tanstack/react-query";

import { api, call, results } from "@/lib/api/client";
import type { components } from "@contracts/schema";

type S = components["schemas"];
export type Level = S["LevelOut"];
export type Batch = S["BatchOut"];
export type Movement = S["MovementOut"];
export type Adjustment = S["AdjustmentOut"];
export type Reason = S["ReasonOut"];
export type Count = S["CountOut"];
export type CountItem = S["CountItemOut"];
export type VariantRef = S["VariantRef"];

export const MOVEMENT_TYPES = [
  "sale",
  "return",
  "purchase",
  "purchase_return",
  "adjustment",
  "transfer_out",
  "transfer_in",
  "count_correction",
  "opening",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

/** Expiring tab default (PG-26). */
export const EXPIRING_DAYS = 30;

export const stockKeys = {
  all: ["stock"] as const,
  levels: (filters: object) => ["stock", "levels", filters] as const,
  batches: (filters: object) => ["stock", "batches", filters] as const,
  movements: (filters: object) => ["stock", "movements", filters] as const,
  adjustments: (filters: object) => ["stock", "adjustments", filters] as const,
  adjustment: (id: string) => ["stock", "adjustment", id] as const,
  reasons: ["stock", "reasons"] as const,
  counts: (filters: object) => ["stock", "counts", filters] as const,
  count: (id: string) => ["stock", "count", id] as const,
};

export type LevelFilters = {
  branch_id?: string;
  category_id?: string;
  q?: string;
  low_stock?: boolean;
  expiring_within_days?: number;
  variant_id?: string;
};

export function useLevels(filters: LevelFilters, enabled = true) {
  return useQuery({
    queryKey: stockKeys.levels(filters),
    queryFn: () =>
      call(api.GET("/api/v1/stock/levels", { params: { query: filters } })).then(results),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useReasons() {
  return useQuery({
    queryKey: stockKeys.reasons,
    queryFn: () => call(api.GET("/api/v1/adjustment-reasons")).then(results),
  });
}

/** "Product · variant" for a stock row; the variant part only when it has its own name. */
export function itemName(variant: VariantRef, locale: string) {
  const product =
    locale === "bn" && variant.product_name_bn ? variant.product_name_bn : variant.product_name;
  return variant.name && variant.name !== product ? `${product} · ${variant.name}` : product;
}

/** True when the quantity is at or under the minimum (a minimum of 0 or none never warns). */
export function isLow(level: Pick<Level, "quantity_on_hand" | "min_stock">) {
  const min = Number(level.min_stock ?? 0);
  return min > 0 && Number(level.quantity_on_hand) <= min;
}

/** Expired, expiring within the window, or fine; null when the batch has no expiry. */
export function expiryState(daysToExpiry: number | null | undefined, window = EXPIRING_DAYS) {
  if (daysToExpiry === null || daysToExpiry === undefined) return null;
  if (daysToExpiry < 0) return "expired" as const;
  if (daysToExpiry <= window) return "soon" as const;
  return "ok" as const;
}

/** Whole days from today (in the browser's zone) to an ISO date; negative when past. */
export function daysUntil(isoDate: string | null | undefined, today = new Date()): number | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - start) / 86_400_000);
}

/** The count's differences: counted minus expected, for rows that have been counted. */
export function countDifference(
  item: Pick<CountItem, "system_qty" | "counted_qty">,
): number | null {
  if (item.counted_qty === null || item.counted_qty === undefined || item.counted_qty === "")
    return null;
  return Number(item.counted_qty) - Number(item.system_qty);
}

export function countProgress(items: Pick<CountItem, "counted_qty">[]) {
  const counted = items.filter((i) => i.counted_qty !== null && i.counted_qty !== undefined).length;
  return { counted, total: items.length };
}
