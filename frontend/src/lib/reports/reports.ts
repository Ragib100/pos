import { todayInTimeZone } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type DashboardOut = components["schemas"]["DashboardOut"];
export type SalesReportOut = components["schemas"]["SalesReportOut"];
export type StockReportOut = components["schemas"]["StockReportOut"];
export type GroupBy = "day" | "week" | "month";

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
