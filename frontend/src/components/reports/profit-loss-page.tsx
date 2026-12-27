"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ReportActions } from "@/components/reports/report-actions";
import { ReportsTabs } from "@/components/reports/reports-tabs";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { defaultDateRange, profitLossQuery } from "@/lib/reports/reports";
import { useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const FILTERS = ["date_from", "date_to", "branch_id"] as const;

/**
 * PG-71 · Profit and loss (`/admin/reports/profit-loss`, F2-12, FR-RP-05):
 * Owner P&L statement (ex-VAT/SD): sales, returns, net sales, COGS, gross profit,
 * expenses by category, and net profit, with PDF/Excel export and print.
 */
export function ProfitLossPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const defaults = useMemo(
    () => defaultDateRange(me?.context?.shop.timezone, 30),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => profitLossQuery(filters, defaults), [filters, defaults]);
  const branches = useBranches();

  const report = useQuery({
    queryKey: ["reports", "profit-loss", query],
    queryFn: () => call(api.GET("/api/v1/reports/profit-loss", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const data = report.data;
  const netNegative = data ? data.net_profit.trim().startsWith("-") : false;

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("profitLossTitle")}
          description={t("profitLossSubtitle")}
          actions={<ReportActions name="profit-loss" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-3 print:hidden">
        <Field label={t("dateFrom")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={query.date_from}
              onChange={(e) => setFilters({ date_from: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("dateTo")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={query.date_to}
              onChange={(e) => setFilters({ date_to: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("branch")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.branch_id}
              onChange={(e) => setFilters({ branch_id: e.target.value })}
            >
              <option value="">{t("allBranches")}</option>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>

      {report.isError ? <ErrorAlert error={report.error} /> : null}

      {report.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryTile label={t("netSales")} value={format.money(data.net_sales)} />
            <SummaryTile label={t("grossProfit")} value={format.money(data.gross_profit)} />
            <SummaryTile label={t("expensesTotal")} value={format.money(data.expenses_total)} />
            <SummaryTile
              label={t("netProfit")}
              value={format.money(data.net_profit)}
              valueClassName={netNegative ? "text-destructive-text" : "text-success-text"}
              testId="pl-net-profit"
            />
          </div>

          <Card data-testid="pl-statement">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {t("plStatementTitle", { from: data.date_from, to: data.date_to })}
              </CardTitle>
              <p className="text-xs text-muted-foreground">{t("plExVatNote")}</p>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <Line label={t("plSales")} value={format.money(data.sales)} />
              <Line label={t("plReturns")} value={`−${format.money(data.returns)}`} muted />
              <Line label={t("netSales")} value={format.money(data.net_sales)} strong divider />
              <Line
                label={t("plCostOfGoods")}
                value={`−${format.money(data.cost_of_goods)}`}
                muted
              />
              <Line
                label={t("grossProfit")}
                value={format.money(data.gross_profit)}
                strong
                divider
              />

              <div className="pt-3 text-xs font-semibold text-muted-foreground uppercase">
                {t("plExpensesHeading")}
              </div>
              {data.expenses_by_category.length === 0 ? (
                <p className="py-1 text-xs text-muted-foreground">{t("plNoExpenses")}</p>
              ) : (
                data.expenses_by_category.map((exp) => (
                  <Line
                    key={exp.category_id}
                    label={exp.category}
                    value={`−${format.money(exp.amount)}`}
                    indent
                    muted
                  />
                ))
              )}
              <Line
                label={t("expensesTotal")}
                value={`−${format.money(data.expenses_total)}`}
                strong
                divider
              />

              <div className="flex items-center justify-between border-t-2 border-border pt-3 text-base font-bold">
                <span>{t("netProfit")}</span>
                <span
                  className={cn(
                    "tabular",
                    netNegative ? "text-destructive-text" : "text-success-text",
                  )}
                >
                  {format.money(data.net_profit)}
                </span>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function SummaryTile({
  label,
  value,
  valueClassName,
  testId,
}: {
  label: string;
  value: string;
  valueClassName?: string;
  testId?: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("mt-1 tabular text-2xl font-bold", valueClassName)} data-testid={testId}>
          {value}
        </div>
      </CardContent>
    </Card>
  );
}

function Line({
  label,
  value,
  strong = false,
  muted = false,
  indent = false,
  divider = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
  indent?: boolean;
  divider?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between py-1.5",
        divider && "border-t border-border",
        strong && "font-semibold",
        muted && "text-muted-foreground",
        indent && "pl-4",
      )}
    >
      <span>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}
