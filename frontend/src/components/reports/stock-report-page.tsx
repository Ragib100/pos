"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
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
import { api, call, results } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { stockReportQuery } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["branch_id", "category_id", "as_of"] as const;

/**
 * PG-33 · Stock report (`/admin/reports/stock`, F2-07, FR-RP-06):
 * Stock on hand, average cost & stock value (only with `product.cost.view`),
 * expiry status and total value, filterable by branch, category and as-of date.
 */
export function StockReportPage() {
  const t = useTranslations("reports");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const canViewCost = can(me, "product.cost.view");
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => stockReportQuery(filters), [filters]);

  const branches = useBranches();
  const categories = useQuery({
    queryKey: ["categories", "for-stock-report"],
    queryFn: () => call(api.GET("/api/v1/categories")).then(results),
    enabled: can(me, "catalog.view"),
  });

  const report = useQuery({
    queryKey: ["reports", "stock", query],
    queryFn: () => call(api.GET("/api/v1/reports/stock", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const data = report.data;
  const showCost = canViewCost;

  const expiryBadge = (status: string | null, date: string | null) => {
    if (!status) return <span className="text-muted-foreground">—</span>;
    const variant =
      status === "expired" ? "destructive" : status === "expiring" ? "warning" : "success";
    const label =
      status === "expired"
        ? t("expiry_expired")
        : status === "expiring"
          ? t("expiry_expiring")
          : t("expiry_ok");
    return (
      <span className="inline-flex items-center gap-1.5">
        <Badge variant={variant}>{label}</Badge>
        {date ? <span className="font-mono text-xs text-muted-foreground">{date}</span> : null}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("stockReportTitle")}
          description={t("stockReportSubtitle")}
          actions={<ReportActions name="stock" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-3 lg:max-w-3xl">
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
        {categories.data ? (
          <Field label={t("category")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={filters.category_id}
                onChange={(e) => setFilters({ category_id: e.target.value })}
              >
                <option value="">{common("all")}</option>
                {categories.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <Field label={t("asOfDate")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.as_of}
              onChange={(e) => setFilters({ as_of: e.target.value })}
            />
          )}
        </Field>
      </div>

      {report.isError ? (
        <ErrorAlert error={report.error} onRetry={() => report.refetch()} />
      ) : report.isPending || !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl" data-testid="stock-report-summary">
            <Card>
              <CardContent className="py-3">
                <div className="text-xs text-muted-foreground">{t("itemsCount")}</div>
                <div className="tabular text-lg font-bold">
                  {format.number(data.items.length, 0)}
                </div>
              </CardContent>
            </Card>
            {showCost && data.total_value !== null ? (
              <Card>
                <CardContent className="py-3">
                  <div className="text-xs text-muted-foreground">{t("totalStockValue")}</div>
                  <div className="tabular text-lg font-bold" data-testid="stock-total-value">
                    {format.money(data.total_value)}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <Table data-testid="stock-report-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("item")}</TableHead>
                  <TableHead className="text-right">{t("quantity")}</TableHead>
                  {showCost ? <TableHead className="text-right">{t("avgCost")}</TableHead> : null}
                  {showCost ? (
                    <TableHead className="text-right">{t("stockValue")}</TableHead>
                  ) : null}
                  <TableHead>{t("expiryStatus")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={showCost ? 5 : 3}
                      className="py-8 text-center text-muted-foreground"
                    >
                      {t("noStockItems")}
                    </TableCell>
                  </TableRow>
                ) : (
                  data.items.map((row) => (
                    <TableRow key={row.variant.id}>
                      <TableCell>
                        <Link
                          href={`/admin/stock/${row.variant.id}`}
                          className="font-medium hover:underline"
                        >
                          {row.variant.product_name}
                          {row.variant.name ? ` · ${row.variant.name}` : ""}
                        </Link>
                        <div className="font-mono text-xs text-muted-foreground">
                          {row.variant.sku}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {format.quantity(row.quantity)} {row.variant.unit_code}
                      </TableCell>
                      {showCost ? (
                        <TableCell className="text-right tabular">
                          {row.avg_cost !== null ? format.money(row.avg_cost) : "—"}
                        </TableCell>
                      ) : null}
                      {showCost ? (
                        <TableCell className="text-right tabular font-semibold">
                          {row.stock_value !== null ? format.money(row.stock_value) : "—"}
                        </TableCell>
                      ) : null}
                      <TableCell>{expiryBadge(row.expiry_status, row.earliest_expiry)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
