"use client";

import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { PrinterIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ReturnSlipDialog } from "@/components/sales/return-slip-dialog";
import { SalesTabs } from "@/components/sales/sales-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  returnKeys,
  returnsTotals,
  type ReturnSummaryOut,
  type SlipOut,
} from "@/lib/returns/returns";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["bill_no", "sale_id", "branch_id", "date_from", "date_to"] as const;

/** PG-56 · Returns (`/admin/returns`, F2-09): return history, detail, slip reprint, and PG-12 link. */
export function AdminReturnsPage() {
  const t = useTranslations("returns");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const { data: me } = useMe();
  const branches = useBranches();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [billInput, setBillInput] = useState(filters.bill_no);
  const [selectedReturnId, setSelectedReturnId] = useState<string | null>(null);
  const [slipData, setSlipData] = useState<SlipOut | null>(null);

  const canUpdateSettings = can(me, "shop.settings.update");

  // Resolve exact bill_no to sale_id since `returns.list` filters by `sale_id` (API.md 4.12).
  const billLookup = useQuery({
    queryKey: ["returns", "bill-lookup", filters.bill_no],
    queryFn: () =>
      call(
        api.GET("/api/v1/sales", {
          params: { query: { bill_no: filters.bill_no } },
        }),
      ),
    enabled: Boolean(filters.bill_no) && !filters.sale_id,
    staleTime: 30_000,
  });

  const resolvedSaleId = filters.sale_id || billLookup.data?.results[0]?.id || undefined;
  const billNotFound =
    Boolean(filters.bill_no) &&
    !filters.sale_id &&
    billLookup.isSuccess &&
    billLookup.data.results.length === 0;

  const listEnabled =
    Boolean(me?.context) &&
    !billNotFound &&
    (!filters.bill_no || Boolean(filters.sale_id) || billLookup.isSuccess);

  const returnsQuery = useInfiniteQuery({
    queryKey: returnKeys.list({
      ...filters,
      resolved_sale_id: resolvedSaleId ?? "",
    }),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/returns", {
          params: {
            query: {
              sale_id: resolvedSaleId,
              branch_id: filters.branch_id || undefined,
              date_from: filters.date_from || undefined,
              date_to: filters.date_to || undefined,
              cursor: pageParam,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: listEnabled,
  });

  const rows = useMemo(
    () => (billNotFound ? [] : (returnsQuery.data?.pages.flatMap((p) => p.results) ?? [])),
    [billNotFound, returnsQuery.data],
  );
  const summary = useMemo(() => returnsTotals(rows), [rows]);

  const refundTypeLabel = (type: string) => {
    if (type === "cash_back") return t("refundType_cash_back");
    if (type === "store_credit") return t("refundType_store_credit");
    if (type === "exchange") return t("refundType_exchange");
    return type;
  };

  const columns = useMemo<DataTableColumn<ReturnSummaryOut>[]>(
    () => [
      {
        id: "return_no",
        header: t("returnNo"),
        cell: (row) => (
          <div className="space-y-0.5">
            <div className="font-mono font-semibold">{row.return_no}</div>
            {row.credit_note_no ? (
              <div className="font-mono text-xs text-muted-foreground">{row.credit_note_no}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "bill_no",
        header: t("billNoLabel"),
        cell: (row) => (
          <Link
            href={`/admin/sales/${row.sale_id}`}
            className="font-mono text-sm hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {row.bill_no}
          </Link>
        ),
      },
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          dates.dateTime(new Date(row.created_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "type",
        header: t("refundTypeTitle"),
        cell: (row) => <Badge>{refundTypeLabel(row.refund_type)}</Badge>,
      },
      {
        id: "processedBy",
        header: t("processedBy"),
        cell: (row) => row.processed_by.name,
      },
      {
        id: "total",
        header: t("refundTotal"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.refund_total)}</span>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dates, format, t],
  );

  return (
    <div className="space-y-4">
      <SalesTabs />
      <PageHeader
        title={t("adminTitle")}
        description={t("adminSubtitle")}
        actions={
          canUpdateSettings ? (
            <Button asChild variant="outline" size="sm" data-testid="return-settings-link">
              <Link href="/admin/settings/general">
                <SettingsIcon className="size-4" />
                {t("returnWindowSettingLink")}
              </Link>
            </Button>
          ) : null
        }
      />

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="returns-summary">
        <Card>
          <CardContent className="p-4">
            <dt className="text-xs text-muted-foreground">{t("summaryCount")}</dt>
            <dd className="mt-1 tabular text-xl font-bold">{format.number(summary.count, 0)}</dd>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <dt className="text-xs text-muted-foreground">{t("summaryRefundTotal")}</dt>
            <dd className="mt-1 tabular text-xl font-bold">{format.money(summary.refundTotal)}</dd>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <dt className="text-xs text-muted-foreground">{t("refundType_cash_back")}</dt>
            <dd className="mt-1 tabular text-xl font-bold">
              {format.number(summary.cashBackCount, 0)}
            </dd>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <dt className="text-xs text-muted-foreground">{t("summaryStoreCreditExchange")}</dt>
            <dd className="mt-1 tabular text-xl font-bold">
              {format.number(summary.storeCreditCount + summary.exchangeCount, 0)}
            </dd>
          </CardContent>
        </Card>
      </dl>

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ bill_no: billInput.trim() || null, sale_id: null });
        }}
      >
        <Field label={t("billNoLabel")}>
          {(props) => (
            <Input
              {...props}
              type="search"
              placeholder={t("billNoPlaceholder")}
              value={billInput}
              onChange={(e) => setBillInput(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("branch")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.branch_id}
              onChange={(e) => setFilters({ branch_id: e.target.value || null })}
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
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {common("search")}
          </Button>
        </div>
      </form>

      {billLookup.isError ? (
        <ErrorAlert error={billLookup.error} onRetry={() => billLookup.refetch()} />
      ) : null}
      {returnsQuery.isError ? (
        <ErrorAlert error={returnsQuery.error} onRetry={() => returnsQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={
          (Boolean(filters.bill_no) && !filters.sale_id && billLookup.isPending) ||
          (listEnabled && returnsQuery.isPending)
        }
        hasMore={!billNotFound && Boolean(returnsQuery.hasNextPage)}
        isLoadingMore={returnsQuery.isFetchingNextPage}
        onLoadMore={() => void returnsQuery.fetchNextPage()}
        onRowClick={(r) => setSelectedReturnId(r.id)}
        emptyText={t("emptyReturns")}
      />

      {selectedReturnId ? (
        <ReturnDetailDialog
          returnId={selectedReturnId}
          refundTypeLabel={refundTypeLabel}
          onPrintSlip={(slip) => setSlipData(slip)}
          onClose={() => setSelectedReturnId(null)}
        />
      ) : null}

      {slipData ? <ReturnSlipDialog slip={slipData} onClose={() => setSlipData(null)} /> : null}
    </div>
  );
}

function ReturnDetailDialog({
  returnId,
  refundTypeLabel,
  onPrintSlip,
  onClose,
}: {
  returnId: string;
  refundTypeLabel: (type: string) => string;
  onPrintSlip: (slip: SlipOut) => void;
  onClose: () => void;
}) {
  const t = useTranslations("returns");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();

  const detailQuery = useQuery({
    queryKey: returnKeys.detail(returnId),
    queryFn: () =>
      call(api.GET("/api/v1/returns/{return_id}", { params: { path: { return_id: returnId } } })),
  });

  const slipMutation = useMutation({
    mutationFn: () =>
      call(
        api.GET("/api/v1/returns/{return_id}/slip", {
          params: { path: { return_id: returnId }, query: { lang: "en" } },
        }),
      ),
    onSuccess: (slip) => onPrintSlip(slip),
  });

  const ret = detailQuery.data;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
        data-testid="return-detail-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 font-mono">
            <span>{ret?.return_no ?? t("detailTitle")}</span>
            {ret?.credit_note_no ? <Badge>{ret.credit_note_no}</Badge> : null}
          </DialogTitle>
          <DialogDescription>
            {ret
              ? t("detailSubtitle", {
                  billNo: ret.bill_no,
                  branch: ret.branch.name,
                })
              : ""}
          </DialogDescription>
        </DialogHeader>

        {detailQuery.isError ? (
          <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
        ) : detailQuery.isPending || !ret ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">{t("refundTotal")}</dt>
                <dd className="tabular text-base font-bold">{format.money(ret.refund_total)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("refundTypeTitle")}</dt>
                <dd className="font-semibold">{refundTypeLabel(ret.refund_type)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("processedBy")}</dt>
                <dd>{ret.processed_by.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("approvedBy")}</dt>
                <dd>{ret.approved_by?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("date")}</dt>
                <dd>
                  {dates.dateTime(new Date(ret.created_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{common("reason")}</dt>
                <dd>{ret.reason || "—"}</dd>
              </div>
            </dl>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold">{t("returnedItems")}</h3>
              <ul className="divide-y rounded-lg border text-sm">
                {ret.lines.map((line) => (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-medium">
                        <span>{line.name}</span>
                        <Badge variant={line.item_condition === "damaged" ? "warning" : "success"}>
                          {line.item_condition === "damaged"
                            ? t("condition_damaged")
                            : t("condition_good")}
                        </Badge>
                      </div>
                      <div className="tabular text-xs text-muted-foreground">
                        {t("lineQtySummary", { qty: format.quantity(line.quantity) })}
                      </div>
                    </div>
                    <div className="tabular font-semibold">{format.money(line.refund_amount)}</div>
                  </li>
                ))}
              </ul>
            </div>

            {ret.payments.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{t("returnPayments")}</h3>
                <ul className="divide-y rounded-lg border text-sm">
                  {ret.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Badge>{p.method}</Badge>
                        <Badge variant={p.direction === "out" ? "warning" : "success"}>
                          {p.direction}
                        </Badge>
                        {p.transaction_ref ? (
                          <span className="font-mono text-xs text-muted-foreground">
                            {p.transaction_ref}
                          </span>
                        ) : null}
                      </div>
                      <span className="tabular font-semibold">{format.money(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {slipMutation.isError ? <ErrorAlert error={slipMutation.error} /> : null}
          </div>
        )}

        <DialogFooter className="gap-2">
          {ret ? (
            <Button
              type="button"
              variant="outline"
              disabled={slipMutation.isPending}
              onClick={() => slipMutation.mutate()}
              data-testid="reprint-slip-btn"
            >
              <PrinterIcon className="size-4" />
              {t("reprintSlip")}
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
