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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { expiryReportQuery, expiryRowsTotals } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["within_days", "include_expired", "branch_id"] as const;

/**
 * PG-74 · Expiry report (`/admin/reports/expiry`, F2-12, FR-RP-06):
 * Batches expiring within a window (plus optional already-expired batches) per branch,
 * showing quantity and valuation (gated on `product.cost.view`), with PDF/Excel export and print.
 */
export function ExpiryReportPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => expiryReportQuery(filters), [filters]);
  const branches = useBranches();
  const showValue = can(me, "product.cost.view");

  const report = useQuery({
    queryKey: ["reports", "expiry", query],
    queryFn: () => call(api.GET("/api/v1/reports/expiry", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const rows = report.data ?? [];
  const totals = useMemo(() => expiryRowsTotals(rows), [rows]);

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("expiryReportTitle")}
          description={t("expiryReportSubtitle")}
          actions={<ReportActions name="expiry" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-4 print:hidden">
        <Field label={t("daysAhead")} className="w-40">
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={3650}
              value={String(query.within_days)}
              onChange={(e) => setFilters({ within_days: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("branch")} className="w-56">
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
        <div className="flex h-10 items-center gap-2">
          <Checkbox
            id="expiry-include-expired"
            checked={query.include_expired}
            onCheckedChange={(checked) =>
              setFilters({ include_expired: checked === true ? "true" : "" })
            }
          />
          <Label htmlFor="expiry-include-expired" className="cursor-pointer text-sm">
            {t("includeExpired")}
          </Label>
        </div>
      </div>

      {report.isError ? <ErrorAlert error={report.error} /> : null}

      <Card>
        <CardContent className="p-0">
          {report.isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("emptyExpiry")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("item")}</TableHead>
                  <TableHead>{t("sku")}</TableHead>
                  <TableHead>{t("batch")}</TableHead>
                  <TableHead>{t("expiryDate")}</TableHead>
                  <TableHead>{t("expiryStatus")}</TableHead>
                  <TableHead className="text-right">{t("quantity")}</TableHead>
                  {showValue ? <TableHead className="text-right">{t("value")}</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={`${row.branch_id}-${row.variant.id}-${row.batch_no}-${row.expiry_date}`}
                    data-testid="expiry-row"
                  >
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
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.variant.sku}</TableCell>
                    <TableCell className="font-mono text-xs">{row.batch_no}</TableCell>
                    <TableCell className="tabular">{row.expiry_date}</TableCell>
                    <TableCell>
                      {row.days_to_expiry < 0 ? (
                        <Badge variant="destructive">
                          {t("expiredDaysAgo", {
                            days: format.number(Math.abs(row.days_to_expiry), 0),
                          })}
                        </Badge>
                      ) : (
                        <Badge variant={row.days_to_expiry <= 15 ? "warning" : "default"}>
                          {t("daysLeft", { days: format.number(row.days_to_expiry, 0) })}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular">
                      {format.quantity(row.quantity)} {row.variant.unit_code}
                    </TableCell>
                    {showValue ? (
                      <TableCell className="text-right tabular font-semibold">
                        {row.value !== null ? format.money(row.value) : "—"}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
                <TableRow className="bg-secondary/50 font-bold" data-testid="expiry-totals">
                  <TableCell colSpan={5}>{t("totals")}</TableCell>
                  <TableCell className="text-right tabular">
                    {format.quantity(totals.quantity)}
                  </TableCell>
                  {showValue ? (
                    <TableCell className="text-right tabular">
                      {totals.value !== null ? format.money(totals.value) : "—"}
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
