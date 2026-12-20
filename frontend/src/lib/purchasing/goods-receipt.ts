import type { PickedVariant } from "@/lib/catalog/lookup";
import { MONEY_PLACES, QUANTITY_PLACES, toFixedPlaces } from "@/lib/decimal";
import {
  addMoney,
  formatScaled,
  isPositiveDecimal,
  lineUnits,
  parseScaled,
  subMoney,
  subQuantity,
} from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type SupplierOut = components["schemas"]["SupplierOut"];
export type POOut = components["schemas"]["POOut"];
export type POItemOut = components["schemas"]["POItemOut"];
export type GRIn = components["schemas"]["GRIn"];
export type GRItemIn = components["schemas"]["GRItemIn"];
export type GROut = components["schemas"]["GROut"];

export type GRUnitOption = {
  id: string;
  code: string;
  allowsDecimal: boolean;
};

export type GRLineDraft = {
  lineId: string;
  variantId: string;
  sku: string;
  name: string;
  unitId: string;
  unitCode: string;
  units: GRUnitOption[];
  purchaseOrderItemId: string | null;
  qtyOrdered: string | null;
  qtyAlreadyReceived: string | null;
  quantity: string;
  unitCost: string;
  trackBatches: boolean;
  hasExpiry: boolean;
  batchNo: string;
  expiryDate: string;
  manufacturedDate: string;
};

export const purchasingKeys = {
  suppliers: ["purchasing", "suppliers"] as const,
  supplierList: (filters: Record<string, string>) =>
    [...purchasingKeys.suppliers, "list", filters] as const,
  supplierDetail: (id: string) => [...purchasingKeys.suppliers, "detail", id] as const,
  supplierLedger: (id: string) => [...purchasingKeys.suppliers, "ledger", id] as const,
  supplierPayments: (id: string) => [...purchasingKeys.suppliers, "payments", id] as const,
  pos: ["purchasing", "pos"] as const,
  poList: (filters: Record<string, string>) => [...purchasingKeys.pos, "list", filters] as const,
  poDetail: (id: string) => [...purchasingKeys.pos, "detail", id] as const,
  receipts: ["purchasing", "receipts"] as const,
  receiptList: (filters: Record<string, string>) =>
    [...purchasingKeys.receipts, "list", filters] as const,
  receiptDetail: (id: string) => [...purchasingKeys.receipts, "detail", id] as const,
  purchaseReturns: ["purchasing", "returns"] as const,
  purchaseReturnList: (filters: Record<string, string>) =>
    [...purchasingKeys.purchaseReturns, "list", filters] as const,
};

/** D-094: Only `sent` and `partially_received` orders can be received against. */
export function isReceivablePO(po: Pick<POOut, "status">): boolean {
  return po.status === "sent" || po.status === "partially_received";
}

/** Pre-fills goods receipt lines from a purchase order with remaining unreceived quantities. */
export function grLinesFromPO(po: POOut): GRLineDraft[] {
  return po.items
    .map((item) => {
      const remaining = subQuantity(item.qty_ordered, item.qty_received);
      const hasRemaining = isPositiveDecimal(remaining, QUANTITY_PLACES);
      return {
        lineId: `po-${item.id}`,
        variantId: item.variant.id,
        sku: item.variant.sku,
        name: item.variant.name,
        unitId: item.unit.id,
        unitCode: item.unit.code,
        units: [{ id: item.unit.id, code: item.unit.code, allowsDecimal: true }],
        purchaseOrderItemId: item.id,
        qtyOrdered: item.qty_ordered,
        qtyAlreadyReceived: item.qty_received,
        quantity: hasRemaining ? remaining : "",
        unitCost: item.unit_cost,
        trackBatches: false,
        hasExpiry: false,
        batchNo: "",
        expiryDate: "",
        manufacturedDate: "",
      };
    })
    .filter((line) => isPositiveDecimal(line.quantity, QUANTITY_PLACES));
}

/** Builds a goods receipt line from a scanned or searched `PickedVariant`. */
export function grLineFromPicked(picked: PickedVariant, seq: number): GRLineDraft {
  const units = lineUnits(picked.item).map((u) => ({
    id: u.id,
    code: u.code,
    allowsDecimal: u.allowsDecimal,
  }));
  const chosen = units.find((u) => u.id === picked.unitId) ?? units[0];
  return {
    lineId: `scan-${seq}-${picked.item.variant_id}`,
    variantId: picked.item.variant_id,
    sku: picked.item.sku,
    name: picked.item.name,
    unitId: chosen.id,
    unitCode: chosen.code,
    units,
    purchaseOrderItemId: null,
    qtyOrdered: null,
    qtyAlreadyReceived: null,
    quantity: picked.quantity ?? "1",
    unitCost: "",
    trackBatches: picked.item.track_batches,
    hasExpiry: picked.item.has_expiry,
    batchNo: "",
    expiryDate: "",
    manufacturedDate: "",
  };
}

/** Exact BigInt line total (`quantity * unitCost`, rounded half-up to 2 decimals). */
export function grLineTotal(quantity: string, unitCost: string): string {
  const qty = parseScaled(quantity, QUANTITY_PLACES);
  const cost = parseScaled(unitCost, MONEY_PLACES);
  if (qty === null || cost === null || qty <= BigInt(0) || cost < BigInt(0)) return "0.00";
  const rounded = (qty * cost + BigInt(500)) / BigInt(1000);
  return formatScaled(rounded, MONEY_PLACES);
}

/** Exact BigInt receipt subtotal and grand total (`subtotal - discount + sd + vat`). */
export function grTotals(
  lines: GRLineDraft[],
  adjustments: { discount?: string; sd?: string; vat?: string } = {},
): { subtotal: string; total: string } {
  let subtotal = "0.00";
  for (const line of lines) {
    if (!isPositiveDecimal(line.quantity, QUANTITY_PLACES)) continue;
    subtotal = addMoney(subtotal, grLineTotal(line.quantity, line.unitCost));
  }
  const discount = adjustments.discount?.trim() || "0.00";
  const sd = adjustments.sd?.trim() || "0.00";
  const vat = adjustments.vat?.trim() || "0.00";
  const total = addMoney(addMoney(subMoney(subtotal, discount), sd), vat);
  return { subtotal, total };
}

export type GRLineIssue = "qty_positive" | "cost_invalid" | "batch_required" | "expiry_required";

export function validateGRLines(lines: GRLineDraft[]): {
  valid: boolean;
  lineIssues: Record<string, GRLineIssue[]>;
} {
  const lineIssues: Record<string, GRLineIssue[]> = {};
  let hasIssue = false;

  for (const line of lines) {
    const issues: GRLineIssue[] = [];
    if (!isPositiveDecimal(line.quantity, QUANTITY_PLACES)) {
      issues.push("qty_positive");
    }
    const costUnits = parseScaled(line.unitCost, MONEY_PLACES);
    if (costUnits === null || costUnits < BigInt(0)) {
      issues.push("cost_invalid");
    }
    if (line.trackBatches && !line.batchNo.trim()) {
      issues.push("batch_required");
    }
    if (line.hasExpiry && !line.expiryDate.trim()) {
      issues.push("expiry_required");
    }
    if (issues.length > 0) {
      lineIssues[line.lineId] = issues;
      hasIssue = true;
    }
  }

  return {
    valid: lines.length > 0 && !hasIssue,
    lineIssues,
  };
}

/** Builds the `goods_receipts.create` request body (API.md 4.13, D-094). */
export function toGRCreateBody(args: {
  clientRequestId: string;
  supplierId: string;
  purchaseOrderId?: string | null;
  supplierInvoiceNo?: string;
  discountTotal?: string;
  sdTotal?: string;
  vatTotal?: string;
  lines: GRLineDraft[];
}): GRIn {
  const items: GRItemIn[] = args.lines.map((line) => ({
    variant_id: line.variantId,
    unit_id: line.unitId,
    quantity: line.quantity.trim(),
    unit_cost: toFixedPlaces(line.unitCost, MONEY_PLACES),
    ...(line.purchaseOrderItemId ? { purchase_order_item_id: line.purchaseOrderItemId } : {}),
    ...(line.batchNo.trim() ? { batch_no: line.batchNo.trim() } : {}),
    ...(line.expiryDate.trim() ? { expiry_date: line.expiryDate.trim() } : {}),
    ...(line.manufacturedDate.trim() ? { manufactured_date: line.manufacturedDate.trim() } : {}),
  }));

  const body: GRIn = {
    client_request_id: args.clientRequestId,
    supplier_id: args.supplierId,
    items,
  };
  if (args.purchaseOrderId) body.purchase_order_id = args.purchaseOrderId;
  if (args.supplierInvoiceNo?.trim()) body.supplier_invoice_no = args.supplierInvoiceNo.trim();
  if (args.discountTotal?.trim()) {
    body.discount_total = toFixedPlaces(args.discountTotal, MONEY_PLACES);
  }
  if (args.sdTotal?.trim()) {
    body.sd_total = toFixedPlaces(args.sdTotal, MONEY_PLACES);
  }
  if (args.vatTotal?.trim()) {
    body.vat_total = toFixedPlaces(args.vatTotal, MONEY_PLACES);
  }
  return body;
}
