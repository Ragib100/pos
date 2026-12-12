import type { LookupItem } from "@/lib/catalog/lookup";
import type { components } from "@contracts/schema";

type AdjustmentIn = components["schemas"]["AdjustmentIn"];

export type AdjustmentRow = {
  key: string;
  item: LookupItem;
  batch_id: string;
  /** Signed change in the base unit: + found or added, − lost or damaged. */
  quantity_delta: string | null;
};

export type AdjustmentErrors = {
  reason?: string;
  items?: string;
  rows: Partial<Record<"batch_id" | "quantity_delta", string>>[];
};

export type AdjustmentMessages = {
  required: string;
  notZero: string;
  wholeNumber: string;
  batchRequired: string;
  noItems: string;
};

export function validateAdjustment(
  reasonId: string,
  rows: AdjustmentRow[],
  messages: AdjustmentMessages,
): AdjustmentErrors {
  const errors: AdjustmentErrors = { rows: [] };
  if (!reasonId) errors.reason = messages.required;
  if (rows.length === 0) errors.items = messages.noItems;
  errors.rows = rows.map((row) => {
    const problems: AdjustmentErrors["rows"][number] = {};
    if (!row.quantity_delta) problems.quantity_delta = messages.required;
    else if (Number(row.quantity_delta) === 0) problems.quantity_delta = messages.notZero;
    else if (!row.item.unit.allows_decimal && !Number.isInteger(Number(row.quantity_delta))) {
      problems.quantity_delta = messages.wholeNumber;
    }
    if (row.item.track_batches && !row.batch_id) problems.batch_id = messages.batchRequired;
    return problems;
  });
  return errors;
}

export function adjustmentValid(errors: AdjustmentErrors) {
  return !errors.reason && !errors.items && errors.rows.every((r) => Object.keys(r).length === 0);
}

export function adjustmentBody(
  branchId: string,
  reasonId: string,
  note: string,
  rows: AdjustmentRow[],
): AdjustmentIn {
  return {
    branch_id: branchId || undefined,
    reason_id: reasonId,
    note: note.trim(),
    items: rows.map((row) => ({
      variant_id: row.item.variant_id,
      batch_id: row.batch_id || null,
      quantity_delta: row.quantity_delta ?? "0",
    })),
  };
}
