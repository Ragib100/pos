import { EXPIRING_DAYS, type Batch, type Reason } from "./inventory-api";

export type ExpiringBatchQuery = {
  branch_id?: string;
  expired?: boolean;
  expiring_within_days?: number;
};

/** Maps PG-32 URL filters into `stock.batches` query parameters. */
export function expiringBatchQuery(
  filters: Record<"days" | "expired_only" | "branch_id", string>,
): ExpiringBatchQuery {
  const expiredOnly = filters.expired_only === "true" || filters.expired_only === "1";
  const parsed = Number(filters.days);
  const days = Number.isInteger(parsed) && parsed > 0 && parsed <= 3650 ? parsed : EXPIRING_DAYS;
  return {
    branch_id: filters.branch_id || undefined,
    expired: expiredOnly ? true : undefined,
    expiring_within_days: expiredOnly ? undefined : days,
  };
}

export type WriteOffPrefill = {
  branchId: string;
  variantId: string;
  sku: string;
  name: string;
  unitCode: string;
  batchId: string;
  batchNo: string;
  quantity: string;
};

/** Builds the PG-29 prefilled adjustment link for writing off an expiring/expired batch (PG-32). */
export function writeOffHref(batch: Batch, branchId: string): string {
  const params = new URLSearchParams();
  params.set("write_off", "1");
  if (branchId) params.set("branch_id", branchId);
  params.set("variant_id", batch.variant.id);
  params.set("sku", batch.variant.sku);
  params.set("name", batch.variant.product_name || batch.variant.name);
  params.set("unit", batch.variant.unit_code);
  params.set("batch_id", batch.batch_id);
  params.set("batch_no", batch.batch_no);
  params.set("qty", batch.quantity);
  return `/admin/stock/adjustments?${params.toString()}`;
}

/** Parses PG-32 write-off query params on PG-29 (`/admin/stock/adjustments`). */
export function parseWriteOffParams(params: Pick<URLSearchParams, "get">): WriteOffPrefill | null {
  if (params.get("write_off") !== "1") return null;
  const variantId = params.get("variant_id") ?? "";
  const batchId = params.get("batch_id") ?? "";
  if (!variantId || !batchId) return null;
  return {
    branchId: params.get("branch_id") ?? "",
    variantId,
    sku: params.get("sku") ?? "",
    name: params.get("name") ?? "",
    unitCode: params.get("unit") ?? "pcs",
    batchId,
    batchNo: params.get("batch_no") ?? "",
    quantity: params.get("qty") ?? "",
  };
}

/** Picks the best adjustment reason for a write-off (e.g. "Expired", "Write off", "Damaged"). */
export function pickWriteOffReasonId(reasons: readonly Reason[]): string {
  const expired = reasons.find((r) => /expir|মেয়াদ/i.test(`${r.name} ${r.name_bn}`));
  if (expired) return expired.id;
  const writeOff = reasons.find((r) => /write|waste|damage|নষ্ট/i.test(`${r.name} ${r.name_bn}`));
  return writeOff?.id ?? "";
}
