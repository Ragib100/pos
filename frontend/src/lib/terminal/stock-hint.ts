import { daysUntil, expiryState } from "@/components/inventory/inventory-api";
import type { LookupItem } from "@/lib/catalog/lookup";
import type { components } from "@contracts/schema";

export type StockLookup = components["schemas"]["StockLookupOut"];
export type LookupBatch = components["schemas"]["LookupBatchOut"];

export type HintBatch = LookupBatch & {
  daysLeft: number | null;
  state: "expired" | "soon" | "ok" | null;
};

/** Batches as `stock.lookup` sends them (first expiring first), with days left and state. */
export function hintBatches(lookup: StockLookup | undefined, today = new Date()): HintBatch[] {
  return (lookup?.batches ?? []).map((batch) => {
    const daysLeft = daysUntil(batch.expiry_date, today);
    return { ...batch, daysLeft, state: expiryState(daysLeft) };
  });
}

/**
 * The batch to sell from by default (PG-40): the first-expiring batch that is not expired and
 * has stock. Expired batches are never chosen for you; null when there is none to choose.
 */
export function defaultBatch(batches: HintBatch[]): HintBatch | null {
  return batches.find((b) => b.state !== "expired" && Number(b.quantity) > 0) ?? null;
}

/** Quantity in the base unit: a pack unit multiplies by its size. */
export function toBaseQuantity(item: LookupItem, unitId: string, quantity: string | null): number {
  const amount = Number(quantity ?? "1");
  if (unitId === item.unit.id) return amount;
  const pack = item.units.find((u) => u.unit_id === unitId);
  return amount * Number(pack?.factor_to_base ?? "1");
}

export type StockWarning = "out" | "short" | "expired" | null;

/**
 * Warning for the cashier (PG-40): nothing on hand, less than the quantity being sold, or an
 * expired batch chosen. Items that do not track stock never warn. The sale itself follows the
 * shop's negative-stock policy on the server; this only informs.
 */
export function stockWarning(
  item: Pick<LookupItem, "stock_on_hand">,
  onHand: string | null | undefined,
  baseQuantity: number,
  batch: Pick<HintBatch, "quantity" | "state"> | null,
): StockWarning {
  if (item.stock_on_hand === null && (onHand === null || onHand === undefined)) return null;
  if (batch?.state === "expired") return "expired";
  const available = Number(batch ? batch.quantity : (onHand ?? item.stock_on_hand ?? "0"));
  if (available <= 0) return "out";
  if (baseQuantity > available) return "short";
  return null;
}
