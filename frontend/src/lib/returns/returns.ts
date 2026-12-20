import { MONEY_PLACES, QUANTITY_PLACES } from "@/lib/decimal";
import {
  addMoney,
  formatScaled,
  isPositiveDecimal,
  parseScaled,
  subMoney,
  toPaymentsIn,
  type CartLine,
  type PaymentLineDraft,
  type PaymentMethodOut,
  type SaleSummaryOut,
} from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type ReturnableOut = components["schemas"]["ReturnableOut"];
export type ReturnableLineOut = components["schemas"]["ReturnableLineOut"];
export type ReturnCreateIn = components["schemas"]["ReturnCreateIn"];
export type ReturnLineIn = components["schemas"]["ReturnLineIn"];
export type ReturnOut = components["schemas"]["ReturnOut"];
export type ReturnSummaryOut = components["schemas"]["ReturnSummaryOut"];
export type SlipOut = components["schemas"]["SlipOut"];
export type RefundType = components["schemas"]["RefundTypeEnum"];
export type ItemCondition = components["schemas"]["ItemConditionEnum"];

export type ReturnLineDraft = {
  saleItemId: string;
  name: string;
  soldQty: string;
  returnedQty: string;
  returnableQty: string;
  unitPrice: string;
  quantity: string;
  condition: ItemCondition;
};

export const returnKeys = {
  all: ["returns"] as const,
  returnable: (saleId: string) => [...returnKeys.all, "returnable", saleId] as const,
  list: (filters: Record<string, string>) => [...returnKeys.all, "list", filters] as const,
  detail: (returnId: string) => [...returnKeys.all, "detail", returnId] as const,
  slip: (returnId: string) => [...returnKeys.all, "slip", returnId] as const,
};

/** Builds editable return line drafts from `sales.returnable`. */
export function buildReturnLineDrafts(lines: ReturnableLineOut[]): ReturnLineDraft[] {
  return lines.map((line) => ({
    saleItemId: line.sale_item_id,
    name: line.name,
    soldQty: line.sold_qty,
    returnedQty: line.returned_qty,
    returnableQty: line.returnable_qty,
    unitPrice: line.unit_price,
    quantity: "",
    condition: "good",
  }));
}

/** Exact scaled BigInt estimate of a single return line (`qty * unit_price`, rounded half-up to 2dp). */
export function estimateReturnLineAmount(quantity: string, unitPrice: string): string {
  const qty = parseScaled(quantity, QUANTITY_PLACES);
  const price = parseScaled(unitPrice, MONEY_PLACES);
  if (qty === null || price === null || qty <= BigInt(0) || price <= BigInt(0)) return "0.00";
  const rounded = (qty * price + BigInt(500)) / BigInt(1000);
  return formatScaled(rounded, MONEY_PLACES);
}

/** Exact estimated refund total across all selected return lines. */
export function estimateReturnTotal(lines: ReturnLineDraft[]): string {
  let total = BigInt(0);
  for (const line of lines) {
    if (!isPositiveDecimal(line.quantity, QUANTITY_PLACES)) continue;
    const amt = parseScaled(estimateReturnLineAmount(line.quantity, line.unitPrice), MONEY_PLACES);
    if (amt !== null) total += amt;
  }
  return formatScaled(total, MONEY_PLACES);
}

/** Validates return lines: at least one positive quantity, and none exceeding `returnableQty`. */
export function validateReturnLines(lines: ReturnLineDraft[]): {
  selected: ReturnLineIn[];
  exceededIds: string[];
} {
  const selected: ReturnLineIn[] = [];
  const exceededIds: string[] = [];
  for (const line of lines) {
    if (!line.quantity.trim()) continue;
    const qty = parseScaled(line.quantity, QUANTITY_PLACES);
    const max = parseScaled(line.returnableQty, QUANTITY_PLACES) ?? BigInt(0);
    if (qty === null || qty <= BigInt(0)) continue;
    if (qty > max) {
      exceededIds.push(line.saleItemId);
    } else {
      selected.push({
        sale_item_id: line.saleItemId,
        quantity: line.quantity.trim(),
        item_condition: line.condition,
      });
    }
  }
  return { selected, exceededIds };
}

/** Exact difference for an exchange: positive means customer pays extra; negative means cash back. */
export function exchangeDifference(exchangeGrandTotal: string, returnTotal: string): string {
  return subMoney(exchangeGrandTotal, returnTotal);
}

/** Builds the `returns.create` body (API.md 4.12, D-051, D-103). */
export function toReturnCreateBody(args: {
  clientRequestId: string;
  sale: Pick<SaleSummaryOut, "id" | "customer">;
  lines: ReturnLineIn[];
  refundType: RefundType;
  cashMethodId?: string | null;
  reason: string;
  approvalId?: string | null;
  exchange?: {
    clientRequestId: string;
    lines: CartLine[];
    paymentLines?: PaymentLineDraft[];
    methodsById?: Map<string, PaymentMethodOut>;
  } | null;
}): ReturnCreateIn {
  const body: ReturnCreateIn = {
    client_request_id: args.clientRequestId,
    sale_id: args.sale.id,
    lines: args.lines,
    refund_type: args.refundType,
  };
  if (args.refundType === "cash_back" && args.cashMethodId) {
    body.refund_payment_method_id = args.cashMethodId;
  }
  if (args.reason.trim()) {
    body.reason = args.reason.trim();
  }
  if (args.approvalId) {
    body.approval_id = args.approvalId;
  }
  if (args.refundType === "exchange" && args.exchange) {
    const payments =
      args.exchange.paymentLines &&
      args.exchange.paymentLines.length > 0 &&
      args.exchange.methodsById
        ? toPaymentsIn(args.exchange.paymentLines, args.exchange.methodsById)
        : undefined;
    body.exchange_sale = {
      client_request_id: args.exchange.clientRequestId,
      status: "completed",
      customer_id: args.sale.customer?.id ?? null,
      lines: args.exchange.lines.map((line) => ({
        variant_id: line.item.variant_id,
        unit_id: line.unitId,
        quantity: line.quantity,
        ...(line.item.track_batches && line.batchId ? { batch_id: line.batchId } : {}),
      })),
      ...(payments ? { payments } : {}),
    };
  }
  return body;
}

/** Renders an English plain-text thermal refund slip / credit note (D-059, D-060). */
export function formatSlipText(slip: SlipOut, width = 42): string {
  const hr = "-".repeat(width);
  const pad = (left: string, right: string) => {
    const space = Math.max(1, width - left.length - right.length);
    return `${left}${" ".repeat(space)}${right}`;
  };
  const out: string[] = [];
  out.push(slip.shop.name.toUpperCase());
  if (slip.branch.name) out.push(slip.branch.name);
  if (slip.shop.bin_number) out.push(`BIN: ${slip.shop.bin_number}`);
  out.push(hr);
  out.push(slip.credit_note_no ? "CREDIT NOTE (MUSHAK 6.7)" : "REFUND SLIP");
  out.push(pad("Return #:", slip.return_no));
  if (slip.credit_note_no) out.push(pad("Credit Note:", slip.credit_note_no));
  out.push(pad("Original Bill:", slip.bill_no));
  if (slip.exchange_bill_no) out.push(pad("Exchange Bill:", slip.exchange_bill_no));
  out.push(pad("Register:", slip.register_name));
  out.push(pad("Cashier:", slip.processed_by_name));
  out.push(pad("Date:", slip.returned_at.slice(0, 16).replace("T", " ")));
  if (slip.buyer?.name || slip.buyer?.bin) {
    out.push(hr);
    if (slip.buyer.name) out.push(`Buyer: ${slip.buyer.name}`);
    if (slip.buyer.bin) out.push(`Buyer BIN: ${slip.buyer.bin}`);
  }
  out.push(hr);
  for (const line of slip.lines) {
    out.push(line.name);
    out.push(
      pad(
        `  ${line.quantity} ${line.unit} x ${line.unit_price} (${line.item_condition})`,
        line.refund_amount,
      ),
    );
  }
  out.push(hr);
  if (isPositiveDecimal(slip.sd_total, MONEY_PLACES)) {
    out.push(pad("SD:", slip.sd_total));
  }
  if (isPositiveDecimal(slip.tax_total, MONEY_PLACES)) {
    out.push(pad("VAT:", slip.tax_total));
  }
  out.push(pad("REFUND TOTAL:", `Tk ${slip.refund_total}`));
  out.push(pad("Refund Type:", slip.refund_type.replace("_", " ")));
  out.push(pad("Cash Paid Out:", `Tk ${slip.paid_out}`));
  if (slip.reason) {
    out.push(hr);
    out.push(`Reason: ${slip.reason}`);
  }
  return out.join("\n");
}

/** Exact BigInt summary over a list of returns for PG-56 report tiles. */
export function returnsTotals(rows: ReturnSummaryOut[]): {
  count: number;
  refundTotal: string;
  cashBackCount: number;
  storeCreditCount: number;
  exchangeCount: number;
} {
  let refundTotal = "0.00";
  let cashBackCount = 0;
  let storeCreditCount = 0;
  let exchangeCount = 0;
  for (const row of rows) {
    refundTotal = addMoney(refundTotal, row.refund_total);
    if (row.refund_type === "cash_back") cashBackCount += 1;
    else if (row.refund_type === "store_credit") storeCreditCount += 1;
    else if (row.refund_type === "exchange") exchangeCount += 1;
  }
  return {
    count: rows.length,
    refundTotal,
    cashBackCount,
    storeCreditCount,
    exchangeCount,
  };
}
