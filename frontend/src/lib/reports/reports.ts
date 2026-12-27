import { addMoney, addQuantity, todayInTimeZone } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type DashboardOut = components["schemas"]["DashboardOut"];
export type SalesReportOut = components["schemas"]["SalesReportOut"];
export type StockReportOut = components["schemas"]["StockReportOut"];
export type BreakdownOut = components["schemas"]["BreakdownOut"];
export type BreakdownRow = components["schemas"]["BreakdownRow"];
export type TopRow = components["schemas"]["TopRow"];
export type ProfitLossOut = components["schemas"]["ProfitLossOut"];
export type DuesOut = components["schemas"]["DuesOut"];
export type DueRow = components["schemas"]["DueRow"];
export type VatOut = components["schemas"]["VatOut"];
export type VatRegime = components["schemas"]["VatRegimeEnum"];
export type ExpiryRow = components["schemas"]["ExpiryRow"];

export type GroupBy = "day" | "week" | "month";
export type BreakdownBy = "product" | "category" | "cashier" | "branch" | "payment_method";
export type TopOrder = "best" | "worst";
export type DuesType = "customer" | "supplier";
export type VatRegister = "summary" | "sales" | "purchases";
export type ReportExportName =
  | "sales"
  | "sales-breakdown"
  | "top-products"
  | "profit-loss"
  | "dues"
  | "vat"
  | "expiry"
  | "stock";
export type ReportExportFormat = "pdf" | "xlsx";

/** Returns `{ date_from, date_to }` spanning `days` inclusive days ending today in `timeZone`. */
export function defaultDateRange(
  timeZone: string | undefined,
  days = 7,
  now = new Date(),
): { date_from: string; date_to: string } {
  const dateTo = todayInTimeZone(timeZone, now);
  const start = new Date(now.getTime() - Math.max(0, days - 1) * 86_400_000);
  const dateFrom = todayInTimeZone(timeZone, start);
  return { date_from: dateFrom, date_to: dateTo };
}

/** Returns current `YYYY-MM` in the shop's time zone for PG-73 VAT report. */
export function defaultMonth(timeZone: string | undefined, now = new Date()): string {
  return todayInTimeZone(timeZone, now).slice(0, 7);
}

/** Builds a `/api/v1/reports/{name}/export` download URL preserving active report filters. */
export function reportExportHref(
  name: ReportExportName,
  format: ReportExportFormat,
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const search = new URLSearchParams();
  search.set("format", format);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  return `/api/v1/reports/${name}/export?${search.toString()}`;
}

const VALID_GROUPS = new Set<GroupBy>(["day", "week", "month"]);

export type SalesReportFilters = {
  group_by: string;
  date_from: string;
  date_to: string;
  branch_id: string;
  cashier_id: string;
  payment_method_id: string;
};

/** Maps URL filters + defaults into `reports.sales` query params (PG-46). */
export function salesReportQuery(
  filters: SalesReportFilters,
  defaults: { date_from: string; date_to: string },
) {
  const group_by: GroupBy = VALID_GROUPS.has(filters.group_by as GroupBy)
    ? (filters.group_by as GroupBy)
    : "day";
  return {
    group_by,
    date_from: filters.date_from || defaults.date_from,
    date_to: filters.date_to || defaults.date_to,
    branch_id: filters.branch_id || undefined,
    cashier_id: filters.cashier_id || undefined,
    payment_method_id: filters.payment_method_id || undefined,
  };
}

export type StockReportFilters = {
  branch_id: string;
  category_id: string;
  as_of: string;
};

/** Maps URL filters into `reports.stock` query params (PG-33). */
export function stockReportQuery(filters: StockReportFilters) {
  return {
    branch_id: filters.branch_id || undefined,
    category_id: filters.category_id || undefined,
    as_of: filters.as_of || undefined,
  };
}

const VALID_BREAKDOWN_BY = new Set<BreakdownBy>([
  "product",
  "category",
  "cashier",
  "branch",
  "payment_method",
]);

/** Maps URL filters into `reports.sales_breakdown` query params (PG-69). */
export function salesBreakdownQuery(
  filters: Record<"by" | "date_from" | "date_to" | "branch_id", string>,
  defaults: { date_from: string; date_to: string },
) {
  const by: BreakdownBy = VALID_BREAKDOWN_BY.has(filters.by as BreakdownBy)
    ? (filters.by as BreakdownBy)
    : "product";
  return {
    by,
    date_from: filters.date_from || defaults.date_from,
    date_to: filters.date_to || defaults.date_to,
    branch_id: filters.branch_id || undefined,
  };
}

/** Maps URL filters into `reports.top_products` query params (PG-70). */
export function topProductsQuery(
  filters: Record<"order" | "limit" | "date_from" | "date_to" | "branch_id", string>,
  defaults: { date_from: string; date_to: string },
) {
  const order: TopOrder = filters.order === "worst" ? "worst" : "best";
  const parsed = Number(filters.limit);
  const limit = Number.isInteger(parsed) && parsed >= 1 && parsed <= 100 ? parsed : 10;
  return {
    order,
    limit,
    date_from: filters.date_from || defaults.date_from,
    date_to: filters.date_to || defaults.date_to,
    branch_id: filters.branch_id || undefined,
  };
}

/** Maps URL filters into `reports.profit_loss` query params (PG-71). */
export function profitLossQuery(
  filters: Record<"date_from" | "date_to" | "branch_id", string>,
  defaults: { date_from: string; date_to: string },
) {
  return {
    date_from: filters.date_from || defaults.date_from,
    date_to: filters.date_to || defaults.date_to,
    branch_id: filters.branch_id || undefined,
  };
}

/** Maps URL filters into `reports.dues` query params (PG-72), respecting allowed party types. */
export function duesReportQuery(
  filters: Record<"type" | "as_of", string>,
  defaultAsOf: string,
  allowedTypes: readonly DuesType[],
): { type: DuesType; as_of: string } {
  const requested = filters.type as DuesType;
  const type: DuesType = allowedTypes.includes(requested)
    ? requested
    : (allowedTypes[0] ?? "customer");
  return {
    type,
    as_of: filters.as_of || defaultAsOf,
  };
}

const VALID_REGISTERS = new Set<VatRegister>(["summary", "sales", "purchases"]);

/** Maps URL filters into `reports.vat` query params (PG-73). */
export function vatReportQuery(
  filters: Record<"month" | "branch_id" | "register", string>,
  defaultMonthStr: string,
) {
  const register: VatRegister = VALID_REGISTERS.has(filters.register as VatRegister)
    ? (filters.register as VatRegister)
    : "summary";
  const month = /^\d{4}-\d{2}$/.test(filters.month) ? filters.month : defaultMonthStr;
  return {
    month,
    branch_id: filters.branch_id || undefined,
    register,
  };
}

/** Maps URL filters into `reports.expiry` query params (PG-74). */
export function expiryReportQuery(
  filters: Record<"within_days" | "include_expired" | "branch_id", string>,
) {
  const parsed = Number(filters.within_days);
  const within_days = Number.isInteger(parsed) && parsed >= 1 && parsed <= 3650 ? parsed : 30;
  const include_expired = filters.include_expired === "true" || filters.include_expired === "1";
  return {
    within_days,
    include_expired,
    branch_id: filters.branch_id || undefined,
  };
}

/** Computes exact quantity and valuation totals for PG-74 expiry report rows. */
export function expiryRowsTotals(rows: readonly ExpiryRow[]): {
  quantity: string;
  value: string | null;
} {
  let quantity = "0.000";
  let value = "0.00";
  let hasValue = false;
  for (const row of rows) {
    quantity = addQuantity(quantity, row.quantity);
    if (row.value !== null) {
      hasValue = true;
      value = addMoney(value, row.value);
    }
  }
  return { quantity, value: hasValue ? value : null };
}

export type VatRegimeKey =
  | "vatRegime_standard"
  | "vatRegime_reduced_no_credit"
  | "vatRegime_turnover_tax"
  | "vatRegime_exempt";

/** Maps VAT regime enum to a strict `reports` translation key. */
export function vatRegimeKey(regime: VatRegime): VatRegimeKey {
  switch (regime) {
    case "standard":
      return "vatRegime_standard";
    case "reduced_no_credit":
      return "vatRegime_reduced_no_credit";
    case "turnover_tax":
      return "vatRegime_turnover_tax";
    case "exempt":
      return "vatRegime_exempt";
  }
}

export type TaxTypeKey =
  | "taxType_standard"
  | "taxType_reduced"
  | "taxType_zero"
  | "taxType_exempt"
  | "taxType_mrp"
  | "taxType_other";

/** Maps VAT summary tax type string to a strict `reports` translation key. */
export function taxTypeKey(taxType: string): TaxTypeKey {
  switch (taxType) {
    case "standard":
      return "taxType_standard";
    case "reduced":
      return "taxType_reduced";
    case "zero":
    case "zero_rated":
      return "taxType_zero";
    case "exempt":
      return "taxType_exempt";
    case "mrp":
      return "taxType_mrp";
    default:
      return "taxType_other";
  }
}

/** Formats 0..23 hour index as "00:00" .. "23:00". */
export function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/** Computes a safe 0..100 bar percentage for visual chart strips. */
export function barPercent(value: string, maxValue: number): number {
  if (!(maxValue > 0)) return 0;
  const n = Math.max(0, Number(value) || 0);
  return Math.min(100, Math.round((n / maxValue) * 100));
}

/** Max numeric value across decimal strings, for scaling bar charts. */
export function maxAmount(values: string[]): number {
  let max = 0;
  for (const v of values) {
    const n = Number(v);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max;
}
