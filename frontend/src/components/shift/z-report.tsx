"use client";

import { useFormatter, useTranslations } from "next-intl";

import { useNumberFormat } from "@/lib/number-format";
import {
  differenceKind,
  PAYMENT_METHODS,
  type ShiftSummary,
  type ZReport,
} from "@/lib/terminal/shift";
import { cn } from "@/lib/utils";

type Totals = ShiftSummary &
  Partial<Pick<ZReport["summary"], "expected_cash" | "counted_cash" | "cash_difference">>;

/** Totals of a shift (PG-36 summary, and the frozen Z-report when it has the cash count). */
export function ShiftTotals({ summary, compact = false }: { summary: Totals; compact?: boolean }) {
  const t = useTranslations("shift");
  const format = useNumberFormat();
  const method = (code: string) =>
    (PAYMENT_METHODS as readonly string[]).includes(code)
      ? t(`method_${code as (typeof PAYMENT_METHODS)[number]}`)
      : code;
  const row = (label: string, value: string, testId?: string, strong = false) => (
    <div
      className={cn("flex justify-between gap-4", strong && "font-semibold")}
      data-testid={testId}
    >
      <dt>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
  const kind = differenceKind(summary.cash_difference);
  return (
    <dl className={cn("space-y-1", compact ? "text-xs" : "text-sm")}>
      {row(t("openingCash"), format.money(summary.opening_cash))}
      {row(t("salesCount"), String(summary.sales_count))}
      {row(t("salesTotal"), format.money(summary.sales_total), "z-sales-total", true)}
      {summary.by_payment_method.map((m) => (
        <div key={m.method} className="flex justify-between gap-4 ps-4 text-muted-foreground">
          <dt>{method(m.method)}</dt>
          <dd className="tabular">{format.money(m.amount)}</dd>
        </div>
      ))}
      {row(t("returns"), format.money(summary.returns_total))}
      {row(t("voids", { count: summary.voids_count }), format.money(summary.voids_total))}
      {row(t("cashIn"), format.money(summary.cash_in))}
      {row(t("cashOut"), format.money(summary.cash_out))}
      {Number(summary.drawer_expenses)
        ? row(t("drawerExpenses"), format.money(summary.drawer_expenses))
        : null}
      {Number(summary.drawer_supplier_payments)
        ? row(t("supplierPayments"), format.money(summary.drawer_supplier_payments))
        : null}
      {Number(summary.due_collections)
        ? row(t("dueCollections"), format.money(summary.due_collections))
        : null}
      {Number(summary.failed_payments)
        ? row(t("failedPayments"), format.money(summary.failed_payments))
        : null}
      {row(t("tax"), format.money(summary.tax_total))}
      {summary.expected_cash !== undefined ? (
        <div className="mt-2 space-y-1 border-t pt-2">
          {row(t("expectedCash"), format.money(summary.expected_cash))}
          {row(t("countedCash"), format.money(summary.counted_cash ?? "0"))}
          <div
            className={cn(
              "flex justify-between gap-4 font-semibold",
              kind === "short" && "text-destructive",
              kind === "over" && "text-warning-text",
            )}
            data-testid="z-difference"
          >
            <dt>{kind ? t(`difference_${kind}`) : t("difference")}</dt>
            <dd className="tabular">
              {format.money((summary.cash_difference ?? "0").replace(/^-/, ""))}
            </dd>
          </div>
        </div>
      ) : null}
    </dl>
  );
}

/** Printable Z-report (FR-SH-03, D-038). `print-area` is the only part the browser prints. */
export function ZReportView({ report }: { report: ZReport }) {
  const t = useTranslations("shift");
  const dates = useFormatter();
  const when = (iso: string) =>
    dates.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  return (
    <div
      className="print-area mx-auto w-full max-w-sm rounded-lg border bg-card p-4 font-mono"
      data-testid="z-report"
    >
      <div className="mb-3 text-center">
        <div className="text-base font-bold">{report.shop.name}</div>
        <div className="text-xs">{report.branch.name}</div>
        <div className="mt-1 text-sm font-semibold tracking-wide">{t("zReport")}</div>
      </div>
      <dl className="mb-3 space-y-0.5 text-xs">
        <div className="flex justify-between">
          <dt>{t("register")}</dt>
          <dd>{report.register.name}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("cashier")}</dt>
          <dd>{report.cashier.full_name}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("opened")}</dt>
          <dd>{when(report.opened_at)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("closed")}</dt>
          <dd>{when(report.closed_at)}</dd>
        </div>
      </dl>
      <div className="border-t border-dashed pt-2">
        <ShiftTotals summary={report.summary} compact />
      </div>
      <p className="mt-3 text-center text-[10px] text-muted-foreground">
        {t("printedAt", { time: when(report.generated_at) })}
      </p>
    </div>
  );
}
