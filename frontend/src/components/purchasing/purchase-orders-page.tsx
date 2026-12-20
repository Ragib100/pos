"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { purchasingKeys, type POOut } from "@/lib/purchasing/goods-receipt";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["supplier_id", "status", "date_from", "date_to"] as const;

export function poStatusVariant(status: string) {
  if (status === "received") return "success" as const;
  if (status === "sent" || status === "partially_received") return "warning" as const;
  if (status === "cancelled") return "destructive" as const;
  return "default" as const;
}

/** PG-59 · Purchase orders (`/admin/purchase-orders`, F2-10). */
export function PurchaseOrdersPage() {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const router = useRouter();
  const format = useNumberFormat();
  const dates = useFormatter();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const listQuery = useInfiniteQuery({
    queryKey: purchasingKeys.poList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/purchase-orders", {
          params: {
            query: {
              supplier_id: filters.supplier_id || undefined,
              status:
                filters.status === "draft" ||
                filters.status === "sent" ||
                filters.status === "partially_received" ||
                filters.status === "received" ||
                filters.status === "cancelled"
                  ? filters.status
                  : undefined,
              date_from: filters.date_from || undefined,
              date_to: filters.date_to || undefined,
              cursor: pageParam,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => listQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [listQuery.data],
  );

  const statusText = (status: string) => {
    if (status === "draft") return t("poStatus_draft");
    if (status === "sent") return t("poStatus_sent");
    if (status === "partially_received") return t("poStatus_partially_received");
    if (status === "received") return t("poStatus_received");
    if (status === "cancelled") return t("poStatus_cancelled");
    return status;
  };

  const columns = useMemo<DataTableColumn<POOut>[]>(
    () => [
      {
        id: "po_no",
        header: t("poNo"),
        cell: (row) => <span className="font-mono font-semibold">{row.po_no}</span>,
      },
      {
        id: "supplier",
        header: t("supplier"),
        cell: (row) => row.supplier.name,
      },
      {
        id: "order_date",
        header: t("orderDate"),
        cell: (row) => dates.dateTime(new Date(row.order_date), { dateStyle: "medium" }),
      },
      {
        id: "expected",
        header: t("expectedDate"),
        cell: (row) =>
          row.expected_date
            ? dates.dateTime(new Date(row.expected_date), { dateStyle: "medium" })
            : "—",
      },
      {
        id: "status",
        header: common("status"),
        cell: (row) => (
          <Badge variant={poStatusVariant(row.status)}>{statusText(row.status)}</Badge>
        ),
      },
      {
        id: "total",
        header: t("total"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.total)}</span>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [common, dates, format, t],
  );

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <PageHeader
        title={t("ordersTitle")}
        description={t("ordersSubtitle")}
        actions={
          <Button asChild data-testid="new-po-btn">
            <Link href="/admin/purchase-orders/new">
              <PlusIcon className="size-4" />
              {t("newOrder")}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t("supplier")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.supplier_id}
              onChange={(e) => setFilters({ supplier_id: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              {(suppliersQuery.data?.results ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              <option value="draft">{t("poStatus_draft")}</option>
              <option value="sent">{t("poStatus_sent")}</option>
              <option value="partially_received">{t("poStatus_partially_received")}</option>
              <option value="received">{t("poStatus_received")}</option>
              <option value="cancelled">{t("poStatus_cancelled")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("dateFrom")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters({ date_from: e.target.value || null })}
            />
          )}
        </Field>
        <Field label={t("dateTo")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters({ date_to: e.target.value || null })}
            />
          )}
        </Field>
      </div>

      {listQuery.isError ? (
        <ErrorAlert error={listQuery.error} onRetry={() => listQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={listQuery.isPending}
        hasMore={Boolean(listQuery.hasNextPage)}
        isLoadingMore={listQuery.isFetchingNextPage}
        onLoadMore={() => void listQuery.fetchNextPage()}
        onRowClick={(r) => router.push(`/admin/purchase-orders/${r.id}`)}
        emptyText={t("emptyOrders")}
      />
    </div>
  );
}
