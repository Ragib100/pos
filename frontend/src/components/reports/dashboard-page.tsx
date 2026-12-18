"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { barPercent, formatHour, maxAmount } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { todayInTimeZone } from "@/lib/terminal/pos-cart";
import { PAYMENT_METHODS } from "@/lib/terminal/shift";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["branch_id", "date"] as const;

/**
 * PG-45 · Dashboard (`/admin/dashboard`, F2-07, FR-RP-01):
 * Sales, bills, average bill, profit (only with `report.profit`), sales by hour,
 * payment split, low-stock items (links to PG-27), and open shifts (links to PG-38).
 */
export function DashboardPageView() {
  const t = useTranslations("reports");
  const { data: me } = useMe();
  const canViewSales = can(me, "report.sales");

  if (!me?.context) return null;
  if (!canViewSales) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          {t("noDashboardPermission")}
        </CardContent>
      </Card>
    );
  }
  return <DashboardContent />;
}

function DashboardContent() {
  const t = useTranslations("reports");
  const tShift = useTranslations("shift");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const { data: me } = useMe();

  const canViewProfit = can(me, "report.profit");
  const canViewStock = can(me, "stock.view");
  const canViewShifts = can(me, "shift.view_all");

  const today = useMemo(
    () => todayInTimeZone(me?.context?.shop.timezone),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const effectiveDate = filters.date || today;

  const branches = useBranches();
  const dashboard = useQuery({
    queryKey: [
      "reports",
      "dashboard",
      { branch_id: filters.branch_id || null, date: effectiveDate },
    ],
    queryFn: () =>
      call(
        api.GET("/api/v1/reports/dashboard", {
          params: {
            query: {
              branch_id: filters.branch_id || undefined,
              date: effectiveDate,
            },
          },
        }),
      ),
  });

  const data = dashboard.data;
  const maxHour = maxAmount((data?.sales_by_hour ?? []).map((h) => h.total));
  const maxPayment = maxAmount((data?.payment_split ?? []).map((p) => p.amount));
  const showProfit = canViewProfit && data?.profit !== null && data?.profit !== undefined;

  const methodLabel = (code: string) =>
    (PAYMENT_METHODS as readonly string[]).includes(code)
      ? tShift(`method_${code as (typeof PAYMENT_METHODS)[number]}`)
      : code;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("dashboardTitle")}
        description={t("dashboardSubtitle")}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/reports/sales">{t("tabSales")}</Link>
            </Button>
            {can(me, "report.stock") || canViewStock ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/reports/stock">{t("tabStock")}</Link>
              </Button>
            ) : null}
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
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
        </div>
        <div className="w-44">
          <Field label={t("date")}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={effectiveDate}
                onChange={(e) => setFilters({ date: e.target.value })}
              />
            )}
          </Field>
        </div>
        {data?.scope === "own" ? (
          <Badge variant="warning" className="mb-1.5">
            {t("ownScopeBadge")}
          </Badge>
        ) : null}
      </div>

      {dashboard.isError ? (
        <ErrorAlert error={dashboard.error} onRetry={() => dashboard.refetch()} />
      ) : dashboard.isPending || !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <>
          {/* KPI tiles */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="dashboard-kpis">
            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("todaySales")}</div>
                <div className="tabular text-2xl font-bold" data-testid="kpi-sales">
                  {format.money(data.sales_total)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("bills")}</div>
                <div className="tabular text-2xl font-bold" data-testid="kpi-bills">
                  {format.number(data.bills_count, 0)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("averageBill")}</div>
                <div className="tabular text-2xl font-bold" data-testid="kpi-average">
                  {format.money(data.average_bill)}
                </div>
              </CardContent>
            </Card>
            {showProfit ? (
              <Card>
                <CardContent className="space-y-1 py-4">
                  <div className="text-xs text-muted-foreground">{t("profit")}</div>
                  <div
                    className="tabular text-2xl font-bold text-success-text"
                    data-testid="kpi-profit"
                  >
                    {format.money(data.profit!)}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>

          {/* Charts: Sales by hour & Payment split */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t("salesByHour")}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.sales_by_hour.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noHourlySales")}</p>
                ) : (
                  <ul className="space-y-2 text-xs" data-testid="dashboard-hourly">
                    {data.sales_by_hour.map((row) => (
                      <li
                        key={row.hour}
                        className="grid grid-cols-[3.5rem_1fr_5.5rem] items-center gap-2"
                      >
                        <span className="font-mono text-muted-foreground">
                          {formatHour(row.hour)}
                        </span>
                        <div className="h-3 overflow-hidden rounded bg-secondary">
                          <div
                            className="h-full rounded bg-primary"
                            style={{ width: `${barPercent(row.total, maxHour)}%` }}
                          />
                        </div>
                        <span className="text-right tabular font-medium">
                          {format.money(row.total)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("paymentSplit")}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.payment_split.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noPayments")}</p>
                ) : (
                  <ul className="space-y-2.5 text-sm" data-testid="dashboard-payments">
                    {data.payment_split.map((row) => (
                      <li key={row.method} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{methodLabel(row.method)}</span>
                          <span className="tabular font-semibold">{format.money(row.amount)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-secondary">
                          <div
                            className="h-full rounded bg-primary/80"
                            style={{ width: `${barPercent(row.amount, maxPayment)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Operational lists: Low stock (PG-27) & Open shifts (PG-38) */}
          <div className="grid gap-5 lg:grid-cols-2">
            {canViewStock ? (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle>{t("lowStockTitle")}</CardTitle>
                  <Link
                    href="/admin/stock?low_stock=true"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("viewAll")}
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.low_stock.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("noLowStock")}</p>
                  ) : (
                    <ul className="divide-y text-sm" data-testid="dashboard-low-stock">
                      {data.low_stock.map((item) => (
                        <li
                          key={`${item.branch_id}-${item.variant.id}`}
                          className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/admin/stock/${item.variant.id}`}
                              className="font-medium hover:underline"
                            >
                              {item.variant.product_name}
                              {item.variant.name ? ` · ${item.variant.name}` : ""}
                            </Link>
                            <div className="font-mono text-xs text-muted-foreground">
                              {item.variant.sku}
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular">
                            <span className="font-semibold text-destructive">
                              {format.quantity(item.quantity)} {item.variant.unit_code}
                            </span>
                            <div className="text-xs text-muted-foreground">
                              {t("minStockLabel", {
                                min: format.quantity(item.min_stock),
                              })}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {canViewShifts ? (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle>{t("openShiftsTitle")}</CardTitle>
                  <Link
                    href="/admin/shifts?status=open"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    {t("viewAll")}
                  </Link>
                </CardHeader>
                <CardContent>
                  {data.open_shifts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("noOpenShifts")}</p>
                  ) : (
                    <ul className="divide-y text-sm" data-testid="dashboard-open-shifts">
                      {data.open_shifts.map((shift) => (
                        <li
                          key={shift.id}
                          className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                        >
                          <div>
                            <Link
                              href={`/admin/shifts/${shift.id}`}
                              className="font-medium hover:underline"
                            >
                              {shift.user}
                            </Link>
                            <div className="text-xs text-muted-foreground">{shift.register}</div>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {dates.dateTime(new Date(shift.opened_at), { timeStyle: "short" })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
