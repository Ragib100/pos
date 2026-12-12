import type { LookupItem } from "@/lib/catalog/lookup";
import type { components } from "@contracts/schema";

type OpeningIn = components["schemas"]["OpeningIn"];

export type OpeningRow = {
  key: string;
  item: LookupItem;
  unit_id: string;
  quantity: string | null;
  unit_cost: string | null;
  batch_no: string;
  expiry_date: string;
};

export type OpeningRowErrors = Partial<
  Record<"quantity" | "unit_cost" | "batch_no" | "expiry_date", string>
>;

export type OpeningMessages = {
  required: string;
  positive: string;
  wholeNumber: string;
  batchRequired: string;
  expiryRequired: string;
};

export function newOpeningRow(item: LookupItem, key: string): OpeningRow {
  return {
    key,
    item,
    unit_id: item.unit.id,
    quantity: null,
    unit_cost: null,
    batch_no: "",
    expiry_date: "",
  };
}

/** Units a row may be counted in: the base unit and the item's pack units. */
export function unitOptions(item: LookupItem) {
  return [
    { id: item.unit.id, code: item.unit.code, allows_decimal: item.unit.allows_decimal },
    ...item.units.map((u) => ({ id: u.unit_id, code: u.code, allows_decimal: u.allows_decimal })),
  ];
}

/** Row problems by field; an empty object when the row is fine (FR-I-01). */
export function validateOpeningRow(row: OpeningRow, messages: OpeningMessages): OpeningRowErrors {
  const errors: OpeningRowErrors = {};
  const unit = unitOptions(row.item).find((u) => u.id === row.unit_id);
  if (!row.quantity) errors.quantity = messages.required;
  else if (!(Number(row.quantity) > 0)) errors.quantity = messages.positive;
  else if (unit && !unit.allows_decimal && !Number.isInteger(Number(row.quantity))) {
    errors.quantity = messages.wholeNumber;
  }
  if (row.unit_cost === null || row.unit_cost === "") errors.unit_cost = messages.required;
  else if (Number(row.unit_cost) < 0) errors.unit_cost = messages.positive;
  if (row.item.track_batches && !row.batch_no.trim()) errors.batch_no = messages.batchRequired;
  if (row.item.has_expiry && !row.expiry_date) errors.expiry_date = messages.expiryRequired;
  return errors;
}

export function hasErrors(errors: OpeningRowErrors[]) {
  return errors.some((e) => Object.keys(e).length > 0);
}

/** `stock.opening` body. The same `clientRequestId` is reused for a retry of the same grid (D-032). */
export function openingBody(
  rows: OpeningRow[],
  branchId: string,
  clientRequestId: string,
): OpeningIn {
  return {
    client_request_id: clientRequestId,
    branch_id: branchId || undefined,
    items: rows.map((row) => ({
      variant_id: row.item.variant_id,
      quantity: row.quantity ?? "0",
      unit_cost: row.unit_cost ?? "0",
      unit_id: row.unit_id === row.item.unit.id ? null : row.unit_id,
      ...(row.item.track_batches || row.item.has_expiry ? { batch_no: row.batch_no.trim() } : {}),
      ...(row.item.has_expiry ? { expiry_date: row.expiry_date || null } : {}),
    })),
  };
}
