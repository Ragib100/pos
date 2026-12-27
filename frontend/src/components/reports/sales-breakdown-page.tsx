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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import {
  barPercent,
  defaultDateRange,
  maxAmount,
  salesBreakdownQuery,
} from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["by", "date_from", "date_to", "branch_id"] as const;

/**
 * PG-69 · Sales breakdown report (`/admin/reports/sales-breakdown`, F2-12, FR-RP-03):
 * Group sales by product, category, cashier, branch or payment method with date & branch filters,
 * profit column gated on `report.profit`, totals footer, and PDF/Excel export + print.
 */
export function SalesBreakdownPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const defaults = useMemo(
    () => defaultDateRange(me?.context?.shop.timezone, 30),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => salesBreakdownQuery(filters, defaults), [filters, defaults]);
  const branches = useBranches();

  const report = useQuery({
    queryKey: ["reports", "sales-breakdown", query],
    queryFn: () => call(api.GET("/api/v1/reports/sales/breakdown", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const data = report.data;
  const isPaymentMethod = query.by === "payment_method";
  const showProfit = can(me, "report.profit") && !isPaymentMethod;
  const maxSales = maxAmount((data?.rows ?? []).map((r) => r.sales_total));

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("salesBreakdownTitle")}
          description={t("salesBreakdownSubtitle")}
          actions={<ReportActions name="sales-breakdown" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        <Field label={t("breakdownBy")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={query.by}
              onChange={(e) => setFilters({ by: e.target.value })}
            >
              <option value="product">{t("by_product")}</option>
              <option value="category">{t("by_category")}</option>
              <option value="cashier">{t("by_cashier")}</option>
              <option value="branch">{t("by_branch")}</option>
              <option value="payment_method">{t("by_payment_method")}</option>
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

      {data?.scope === "own" ? (
        <Badge variant="default" data-testid="breakdown-scope-own">
          {t("scopeOwn")}
        </Badge>
      ) : null}

      {report.isError ? <ErrorAlert error={report.error} /> : null}

      <Card>
        <CardContent className="p-0">
          {report.isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : !data || data.rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("emptyBreakdown")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("breakdownLabel")}</TableHead>
                  <TableHead className="text-right">{t("bills")}</TableHead>
                  {!isPaymentMethod ? (
                    <TableHead className="text-right">{t("quantity")}</TableHead>
                  ) : null}
                  <TableHead className="text-right">{t("salesTotal")}</TableHead>
                  {!isPaymentMethod ? (
                    <TableHead className="text-right">{t("discounts")}</TableHead>
                  ) : null}
                  {showProfit ? <TableHead className="text-right">{t("profit")}</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((row, idx) => (
                  <TableRow key={row.key ?? `${row.label}-${idx}`} data-testid="breakdown-row">
                    <TableCell>
                      <div className="font-medium">{row.label}</div>
                      {row.code ? (
                        <div className="font-mono text-xs text-muted-foreground">{row.code}</div>
                      ) : null}
                      <div className="mt-1 h-1.5 w-full max-w-44 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${barPercent(row.sales_total, maxSales)}%` }}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular">
                      {format.number(row.bills, 0)}
                    </TableCell>
                    {!isPaymentMethod ? (
                      <TableCell className="text-right tabular">
                        {row.quantity !== null ? format.quantity(row.quantity) : "—"}
                      </TableCell>
                    ) : null}
                    <TableCell className="text-right tabular font-semibold">
                      {format.money(row.sales_total)}
                    </TableCell>
                    {!isPaymentMethod ? (
                      <TableCell className="text-right tabular">
                        {row.discount_total !== null ? format.money(row.discount_total) : "—"}
                      </TableCell>
                    ) : null}
                    {showProfit ? (
                      <TableCell className="text-right tabular font-medium text-success-text">
                        {row.profit !== null ? format.money(row.profit) : "—"}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
                <TableRow className="bg-secondary/50 font-bold" data-testid="breakdown-totals">
                  <TableCell>{t("totals")}</TableCell>
                  <TableCell />
                  {!isPaymentMethod ? (
                    <TableCell className="text-right tabular">
                      {data.totals.quantity !== null ? format.quantity(data.totals.quantity) : "—"}
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right tabular">
                    {format.money(data.totals.sales_total)}
                  </TableCell>
                  {!isPaymentMethod ? (
                    <TableCell className="text-right tabular">
                      {data.totals.discount_total !== null
                        ? format.money(data.totals.discount_total)
                        : "—"}
                    </TableCell>
                  ) : null}
                  {showProfit ? (
                    <TableCell className="text-right tabular text-success-text">
                      {data.totals.profit !== null ? format.money(data.totals.profit) : "—"}
                    </TableCell>
                  ) : null}
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
