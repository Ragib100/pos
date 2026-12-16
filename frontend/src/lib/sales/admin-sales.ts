import { addMoney, type SaleSummaryOut } from "@/lib/terminal/pos-cart";
import type { SalesListQuery, SaleStatusFilter } from "@/lib/terminal/sales-api";
import type { components } from "@contracts/schema";

export type PaymentMethodCode = components["schemas"]["CodeEnum"];

/** Every payment method code from API.md 4.8, in display order. */
export const PAYMENT_METHOD_CODES: readonly PaymentMethodCode[] = [
  "cash",
  "card",
  "bkash",
  "nagad",
  "rocket",
  "credit",
  "gift_card",
  "loyalty",
  "store_credit",
] as const;

const REFERENCE_CODES = new Set<PaymentMethodCode>(["card", "bkash", "nagad", "rocket"]);

/** Card and MFS methods require a transaction ID and slip confirmation by default (D-042). */
export function defaultRequiresReference(code: PaymentMethodCode): boolean {
  return REFERENCE_CODES.has(code);
}

export type AdminSalesFilterValues = {
  q: string;
  status: string;
  branch_id: string;
  cashier_id: string;
  date_from: string;
  date_to: string;
};

const VALID_STATUSES = new Set<SaleStatusFilter>([
  "held",
  "completed",
  "voided",
  "partially_returned",
  "returned",
]);

/** Turns URL filter strings into typed `sales.list` query parameters (PG-47). */
export function adminSalesQuery(
  filters: AdminSalesFilterValues,
): SalesListQuery & { branch_id?: string; cashier_id?: string } {
  const status = VALID_STATUSES.has(filters.status as SaleStatusFilter)
    ? (filters.status as SaleStatusFilter)
    : undefined;
  return {
    q: filters.q.trim() || undefined,
    status,
    branch_id: filters.branch_id || undefined,
    cashier_id: filters.cashier_id || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
}

/** Sums grand, paid and due totals across loaded sales rows using exact decimal math. */
export function salesTotals(rows: SaleSummaryOut[]): {
  count: number;
  grandTotal: string;
  paidTotal: string;
  dueTotal: string;
} {
  let grandTotal = "0.00";
  let paidTotal = "0.00";
  let dueTotal = "0.00";
  for (const row of rows) {
    grandTotal = addMoney(grandTotal, row.grand_total);
    paidTotal = addMoney(paidTotal, row.paid_total);
    dueTotal = addMoney(dueTotal, row.due_amount);
  }
  return { count: rows.length, grandTotal, paidTotal, dueTotal };
}
