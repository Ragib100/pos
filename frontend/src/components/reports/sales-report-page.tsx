"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon, CheckCircle2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ReportActions } from "@/components/reports/report-actions";
import { ReportsTabs } from "@/components/reports/reports-tabs";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, call, results } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { barPercent, defaultDateRange, maxAmount, salesReportQuery } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = [
  "group_by",
  "date_from",
  "date_to",
  "branch_id",
  "cashier_id",
  "payment_method_id",
] as const;

/**
 * PG-46 · Sales report (`/admin/reports/sales`, F2-07, FR-RP-02):
 * Sales by day/week/month with date, branch, cashier and payment-method filters,
 * period chart, totals, and bills-vs-stock reconciliation check (D-101).
 */
export function SalesReportPage() {
  const t = useTranslations("reports");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const { data: me } = useMe();

  const defaults = useMemo(
    () => defaultDateRange(me?.context?.shop.timezone, 7),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => salesReportQuery(filters, defaults), [filters, defaults]);

  const branches = useBranches();
  const members = useQuery({
    queryKey: ["members", "for-sales-report"],
    queryFn: () => call(api.GET("/api/v1/members")).then(results),
    enabled: can(me, "member.manage") || can(me, "member.unlock_pin"),
  });
  const paymentMethods = useQuery({
    queryKey: ["payment-methods", "for-sales-report"],
    queryFn: () => call(api.GET("/api/v1/payment-methods")).then(results),
  });

  const report = useQuery({
    queryKey: ["reports", "sales", query],
    queryFn: () => call(api.GET("/api/v1/reports/sales", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const data = report.data;
  const maxNet = maxAmount((data?.rows ?? []).map((r) => r.net_total));

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("salesReportTitle")}
          description={t("salesReportSubtitle")}
          actions={<ReportActions name="sales" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label={t("groupBy")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={query.group_by}
              onChange={(e) => setFilters({ group_by: e.target.value })}
            >
              <option value="day">{t("group_day")}</option>
              <option value="week">{t("group_week")}</option>
              <option value="month">{t("group_month")}</option>
            </NativeSelect>
          )}
        </Field>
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
              <option value="">{common("all")}</option>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {members.data ? (
          <Field label={t("cashier")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={filters.cashier_id}
                onChange={(e) => setFilters({ cashier_id: e.target.value })}
              >
                <option value="">{common("all")}</option>
                {members.data.map((m) => (
                  <option key={m.user.id} value={m.user.id}>
                    {m.user.full_name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <Field label={t("paymentMethod")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.payment_method_id}
              onChange={(e) => setFilters({ payment_method_id: e.target.value })}
            >
              <option value="">{common("all")}</option>
              {(paymentMethods.data ?? []).map((pm) => (
                <option key={pm.id} value={pm.id}>
                  {locale === "bn" && pm.name_bn ? pm.name_bn : pm.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>

      {report.isError ? (
        <ErrorAlert error={report.error} onRetry={() => report.refetch()} />
      ) : report.isPending || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          {/* Totals strip */}
          <div
            className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6"
            data-testid="sales-report-totals"
          >
            {[
              [t("bills"), format.number(data.totals.bills, 0)],
              [t("grossSales"), format.money(data.totals.sales_total)],
              [t("discounts"), format.money(data.totals.discount_total)],
              [t("tax"), format.money(data.totals.tax_total)],
              [t("returns"), format.money(data.totals.returns_total)],
              [t("netSales"), format.money(data.totals.net_total)],
            ].map(([label, val]) => (
              <Card key={label}>
                <CardContent className="py-3">
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="tabular text-base font-bold">{val}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Reconciliation status (M7 exit criterion / D-101) */}
          {data.checks ? (
            data.checks.stock_matches_sales ? (
              <div className="flex items-center gap-2 text-xs" data-testid="reconciliation-ok">
                <Badge variant="success">
                  <CheckCircle2Icon className="size-3.5" />
                  {t("stockMatchesSales")}
                </Badge>
              </div>
            ) : (
              <Alert variant="destructive" data-testid="reconciliation-mismatch">
                <AlertTriangleIcon className="inline size-4" />{" "}
                {t("stockMismatch", { count: data.checks.mismatches.length })}
              </Alert>
            )
          ) : null}

          {/* Period net sales chart */}
          {data.rows.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("netSalesByPeriod")}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-xs" data-testid="sales-report-chart">
                  {data.rows.map((row) => (
                    <li
                      key={row.period}
                      className="grid grid-cols-[6.5rem_1fr_6rem] items-center gap-2"
                    >
                      <span className="font-mono text-muted-foreground">{row.period}</span>
                      <div className="h-3 overflow-hidden rounded bg-secondary">
                        <div
                          className="h-full rounded bg-primary"
                          style={{ width: `${barPercent(row.net_total, maxNet)}%` }}
                        />
                      </div>
                      <span className="text-right tabular font-medium">
                        {format.money(row.net_total)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {/* Period table */}
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table data-testid="sales-report-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("period")}</TableHead>
                  <TableHead className="text-right">{t("bills")}</TableHead>
                  <TableHead className="text-right">{t("grossSales")}</TableHead>
                  <TableHead className="text-right">{t("discounts")}</TableHead>
                  <TableHead className="text-right">{t("tax")}</TableHead>
                  <TableHead className="text-right">{t("returns")}</TableHead>
                  <TableHead className="text-right">{t("netSales")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      {t("noSalesRows")}
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {data.rows.map((row) => (
                      <TableRow key={row.period}>
                        <TableCell className="font-mono font-medium">{row.period}</TableCell>
                        <TableCell className="text-right tabular">
                          {format.number(row.bills, 0)}
                        </TableCell>
                        <TableCell className="text-right tabular">
                          {format.money(row.sales_total)}
                        </TableCell>
                        <TableCell className="text-right tabular">
                          {format.money(row.discount_total)}
                        </TableCell>
                        <TableCell className="text-right tabular">
                          {format.money(row.tax_total)}
                        </TableCell>
                        <TableCell className="text-right tabular">
                          {format.money(row.returns_total)}
                        </TableCell>
                        <TableCell className="text-right tabular font-semibold">
                          {format.money(row.net_total)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/40 font-bold">
                      <TableCell>{t("totalRow")}</TableCell>
                      <TableCell className="text-right tabular">
                        {format.number(data.totals.bills, 0)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(data.totals.sales_total)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(data.totals.discount_total)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(data.totals.tax_total)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(data.totals.returns_total)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(data.totals.net_total)}
                      </TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
