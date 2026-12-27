"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo } from "react";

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
import { duesReportQuery, type DuesType } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";
import { todayInTimeZone } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["type", "as_of"] as const;

/**
 * PG-72 · Dues report (`/admin/reports/dues`, F2-12, FR-RP-07):
 * Customer receivables or supplier payables as of a date with oldest unpaid date,
 * totals, and PDF/Excel export + print.
 */
export function DuesReportPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const allowedTypes = useMemo<DuesType[]>(() => {
    const types: DuesType[] = [];
    if (can(me, "customer.view")) types.push("customer");
    if (can(me, "supplier.manage")) types.push("supplier");
    return types;
  }, [me]);

  const defaultAsOf = todayInTimeZone(me?.context?.shop.timezone);
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(
    () => duesReportQuery(filters, defaultAsOf, allowedTypes),
    [filters, defaultAsOf, allowedTypes],
  );

  const report = useQuery({
    queryKey: ["reports", "dues", query],
    queryFn: () => call(api.GET("/api/v1/reports/dues", { params: { query } })),
    enabled: Boolean(me?.context) && allowedTypes.length > 0,
  });

  const data = report.data;

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("duesReportTitle")}
          description={t("duesReportSubtitle")}
          actions={<ReportActions name="dues" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 print:hidden">
        <Field label={t("duesType")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={query.type}
              onChange={(e) => setFilters({ type: e.target.value })}
            >
              {allowedTypes.includes("customer") ? (
                <option value="customer">{t("duesType_customer")}</option>
              ) : null}
              {allowedTypes.includes("supplier") ? (
                <option value="supplier">{t("duesType_supplier")}</option>
              ) : null}
            </NativeSelect>
          )}
        </Field>
        <Field label={t("asOf")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={query.as_of}
              onChange={(e) => setFilters({ as_of: e.target.value })}
            />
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
            </div>
          ) : !data || data.rows.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{t("emptyDues")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("party")}</TableHead>
                  <TableHead>{t("oldestDueDate")}</TableHead>
                  <TableHead className="text-right">{t("balance")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((row) => (
                  <TableRow key={row.party.id} data-testid="dues-row">
                    <TableCell>
                      <Link
                        href={
                          query.type === "supplier"
                            ? `/admin/suppliers/${row.party.id}`
                            : `/admin/customers/${row.party.id}?tab=dues`
                        }
                        className="font-medium hover:underline"
                      >
                        {row.party.name}
                      </Link>
                    </TableCell>
                    <TableCell className="tabular">{row.oldest_date ?? "—"}</TableCell>
                    <TableCell className="text-right tabular font-semibold">
                      {format.money(row.balance)}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-secondary/50 font-bold" data-testid="dues-total">
                  <TableCell colSpan={2}>{t("totals")}</TableCell>
                  <TableCell className="text-right tabular">{format.money(data.total)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
