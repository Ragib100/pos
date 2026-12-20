"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { purchasingKeys, type GROut } from "@/lib/purchasing/goods-receipt";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["supplier_id", "date_from", "date_to"] as const;

/** PG-61 · Goods receipts list (`/admin/goods-receipts`, F2-10). */
export function GoodsReceiptsPage() {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [detailId, setDetailId] = useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const listQuery = useInfiniteQuery({
    queryKey: purchasingKeys.receiptList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/goods-receipts", {
          params: {
            query: {
              supplier_id: filters.supplier_id || undefined,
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

  const columns = useMemo<DataTableColumn<GROut>[]>(
    () => [
      {
        id: "receipt_no",
        header: t("receiptNo"),
        cell: (r) => <span className="font-mono font-semibold">{r.receipt_no}</span>,
      },
      {
        id: "supplier",
        header: t("supplier"),
        cell: (r) => r.supplier.name,
      },
      {
        id: "invoice",
        header: t("invoiceNo"),
        cell: (r) => <span className="font-mono text-xs">{r.supplier_invoice_no || "—"}</span>,
      },
      {
        id: "date",
        header: t("date"),
        cell: (r) =>
          dates.dateTime(new Date(r.received_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "total",
        header: t("total"),
        align: "right",
        cell: (r) => <span className="font-semibold">{format.money(r.total)}</span>,
      },
    ],
    [dates, format, t],
  );

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <PageHeader
        title={t("receiptsTitle")}
        description={t("receiptsSubtitle")}
        actions={
          <Button asChild data-testid="new-gr-btn">
            <Link href="/admin/goods-receipts/new">
              <PlusIcon className="size-4" />
              {t("newReceipt")}
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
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
        onRowClick={(r) => setDetailId(r.id)}
        emptyText={t("emptyReceipts")}
      />

      {detailId ? (
        <GoodsReceiptDetailDialog receiptId={detailId} onClose={() => setDetailId(null)} />
      ) : null}
    </div>
  );
}

function GoodsReceiptDetailDialog({
  receiptId,
  onClose,
}: {
  receiptId: string;
  onClose: () => void;
}) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();

  const detailQuery = useQuery({
    queryKey: purchasingKeys.receiptDetail(receiptId),
    queryFn: () =>
      call(
        api.GET("/api/v1/goods-receipts/{receipt_id}", {
          params: { path: { receipt_id: receiptId } },
        }),
      ),
  });

  const gr = detailQuery.data;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
        data-testid="gr-detail-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-mono">{gr?.receipt_no ?? t("receiptsTitle")}</DialogTitle>
          <DialogDescription>
            {gr ? `${gr.supplier.name} · ${gr.branch.name}` : ""}
          </DialogDescription>
        </DialogHeader>
        {detailQuery.isError ? (
          <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
        ) : detailQuery.isPending || !gr ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">{t("invoiceNo")}</dt>
                <dd className="font-mono">{gr.supplier_invoice_no || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("date")}</dt>
                <dd>
                  {dates.dateTime(new Date(gr.received_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("subtotal")}</dt>
                <dd className="tabular">{format.money(gr.subtotal)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("total")}</dt>
                <dd className="tabular font-bold">{format.money(gr.total)}</dd>
              </div>
            </dl>
            <ul className="divide-y rounded-lg border text-sm">
              {gr.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div>
                    <div className="font-medium">{item.variant.name}</div>
                    <div className="tabular text-xs text-muted-foreground">
                      {format.quantity(item.quantity)} {item.unit.code} ×{" "}
                      {format.money(item.unit_cost)}
                      {item.batch_no ? ` · ${item.batch_no}` : ""}
                    </div>
                  </div>
                  <div className="text-right tabular">
                    <div className="font-semibold">{format.money(item.line_total)}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("landedCost", { cost: format.money(item.landed_unit_cost) })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
