"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { saleStatusVariant } from "@/components/sales/sale-detail-panel";
import { SalesTabs } from "@/components/sales/sales-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { MONEY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { adminSalesQuery, salesTotals } from "@/lib/sales/admin-sales";
import { can, useMe } from "@/lib/session/me";
import { isPositiveDecimal, type SaleSummaryOut } from "@/lib/terminal/pos-cart";
import { useSalesList } from "@/lib/terminal/sales-api";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["q", "status", "branch_id", "cashier_id", "date_from", "date_to"] as const;

/** PG-47 · Sales list (`/admin/sales`, F2-05): manager/owner bill lookup across branches. */
export function AdminSalesPage() {
  const t = useTranslations("adminSales");
  const tPos = useTranslations("posSales");
  const tSale = useTranslations("posSale");
  const common = useTranslations("common");
  const dates = useFormatter();
  const format = useNumberFormat();
  const router = useRouter();
  const { data: me } = useMe();

  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => adminSalesQuery(filters), [filters]);
  const sales = useSalesList(query, Boolean(me?.context));
  const branches = useBranches();

  const members = useQuery({
    queryKey: ["members", "for-sales-filter"],
    queryFn: () => call(api.GET("/api/v1/members")).then(results),
    enabled: can(me, "member.manage") || can(me, "member.unlock_pin"),
  });

  const rows = useMemo(() => sales.data?.pages.flatMap((page) => page.results) ?? [], [sales.data]);
  const totals = useMemo(() => salesTotals(rows), [rows]);

  const statusLabel = (value: string) => {
    switch (value) {
      case "completed":
        return tPos("status_completed");
      case "voided":
        return tPos("status_voided");
      case "held":
        return tPos("status_held");
      case "partially_returned":
        return tPos("status_partially_returned");
      case "returned":
        return tPos("status_returned");
      default:
        return value;
    }
  };

  const columns: DataTableColumn<SaleSummaryOut>[] = [
    {
      id: "bill_no",
      header: t("billNo"),
      cell: (row) => (
        <Link
          href={`/admin/sales/${row.id}`}
          className="font-mono font-medium hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {row.bill_no ?? tPos("noBillNo")}
        </Link>
      ),
    },
    {
      id: "sold_at",
      header: t("dateTime"),
      cell: (row) =>
        row.sold_at
          ? dates.dateTime(new Date(row.sold_at), { dateStyle: "medium", timeStyle: "short" })
          : tPos("notCompleted"),
    },
    {
      id: "cashier",
      header: t("cashier"),
      cell: (row) => row.cashier.name,
    },
    {
      id: "customer",
      header: t("customer"),
      cell: (row) => row.customer?.name ?? "—",
    },
    {
      id: "status",
      header: common("status"),
      cell: (row) => (
        <Badge variant={saleStatusVariant(row.status)}>{statusLabel(row.status)}</Badge>
      ),
    },
    {
      id: "grand_total",
      header: tSale("grandTotal"),
      align: "right",
      cell: (row) => <span className="tabular font-semibold">{format.money(row.grand_total)}</span>,
    },
    {
      id: "paid_total",
      header: tSale("paidTotal"),
      align: "right",
      cell: (row) => <span className="tabular">{format.money(row.paid_total)}</span>,
    },
    {
      id: "due_amount",
      header: t("due"),
      align: "right",
      cell: (row) =>
        isPositiveDecimal(row.due_amount, MONEY_PLACES) ? (
          <span className="tabular font-medium text-destructive">
            {format.money(row.due_amount)}
          </span>
        ) : (
          <span className="tabular text-muted-foreground">{format.money(row.due_amount)}</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <SalesTabs />
      <PageHeader title={t("title")} description={t("subtitle")} />

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label={tPos("searchBill")}>
          {(props) => (
            <Input
              {...props}
              type="search"
              placeholder={tPos("searchBillPlaceholder")}
              value={filters.q}
              onChange={(e) => setFilters({ q: e.target.value })}
            />
          )}
        </Field>
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value })}
            >
              <option value="">{tPos("allStatuses")}</option>
              <option value="completed">{tPos("status_completed")}</option>
              <option value="voided">{tPos("status_voided")}</option>
              <option value="held">{tPos("status_held")}</option>
              <option value="partially_returned">{tPos("status_partially_returned")}</option>
              <option value="returned">{tPos("status_returned")}</option>
            </NativeSelect>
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
        <Field label={t("dateFrom")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters({ date_from: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("dateTo")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters({ date_to: e.target.value })}
            />
          )}
        </Field>
      </div>

      {rows.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3" data-testid="sales-summary">
          <Card>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t("billsShown")}</div>
              <div className="tabular text-lg font-bold">{format.number(totals.count, 0)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t("totalAmount")}</div>
              <div className="tabular text-lg font-bold">{format.money(totals.grandTotal)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t("totalDue")}</div>
              <div className="tabular text-lg font-bold">{format.money(totals.dueTotal)}</div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {sales.isError ? <ErrorAlert error={sales.error} onRetry={() => sales.refetch()} /> : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={sales.isPending}
        hasMore={Boolean(sales.hasNextPage)}
        isLoadingMore={sales.isFetchingNextPage}
        onLoadMore={() => sales.fetchNextPage()}
        onRowClick={(row) => router.push(`/admin/sales/${row.id}`)}
        emptyText={t("empty")}
      />
    </div>
  );
}
