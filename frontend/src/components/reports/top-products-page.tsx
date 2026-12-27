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
import { barPercent, defaultDateRange, maxAmount, topProductsQuery } from "@/lib/reports/reports";
import { useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["order", "limit", "date_from", "date_to", "branch_id"] as const;

/**
 * PG-70 · Best and worst sellers (`/admin/reports/top-products`, F2-12, FR-RP-04):
 * Ranked products by quantity & sales with best/worst order, limit, date range and branch filters,
 * plus PDF/Excel export and print.
 */
export function TopProductsPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const defaults = useMemo(
    () => defaultDateRange(me?.context?.shop.timezone, 30),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => topProductsQuery(filters, defaults), [filters, defaults]);
  const branches = useBranches();

  const report = useQuery({
    queryKey: ["reports", "top-products", query],
    queryFn: () => call(api.GET("/api/v1/reports/products/top", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const rows = report.data ?? [];
  const maxSales = maxAmount(rows.map((r) => r.sales_total));

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("topProductsTitle")}
          description={t("topProductsSubtitle")}
          actions={<ReportActions name="top-products" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 print:hidden">
        <Field label={t("rankOrder")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={query.order}
              onChange={(e) => setFilters({ order: e.target.value })}
            >
              <option value="best">{t("order_best")}</option>
              <option value="worst">{t("order_worst")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("howMany")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={String(query.limit)}
              onChange={(e) => setFilters({ limit: e.target.value })}
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
              <option value="100">100</option>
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

      {report.isError ? <ErrorAlert error={report.error} /> : null}

      <Card>
        <CardContent className="p-0">
          {report.isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {t("emptyTopProducts")}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">{t("rank")}</TableHead>
                  <TableHead>{t("item")}</TableHead>
                  <TableHead>{t("sku")}</TableHead>
                  <TableHead className="text-right">{t("quantitySold")}</TableHead>
                  <TableHead className="text-right">{t("salesTotal")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, index) => (
                  <TableRow key={row.variant.id} data-testid="top-product-row">
                    <TableCell className="tabular font-semibold text-muted-foreground">
                      #{format.number(index + 1, 0)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/admin/stock/${row.variant.id}`}
                        className="font-medium hover:underline"
                      >
                        {row.variant.product_name}
                        {row.variant.name && row.variant.name !== row.variant.product_name
                          ? ` — ${row.variant.name}`
                          : ""}
                      </Link>
                      <div className="mt-1 h-1.5 w-full max-w-44 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${barPercent(row.sales_total, maxSales)}%` }}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.variant.sku}</TableCell>
                    <TableCell className="text-right tabular">
                      {format.quantity(row.quantity_sold)} {row.variant.unit_code}
                    </TableCell>
                    <TableCell className="text-right tabular font-semibold">
                      {format.money(row.sales_total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
