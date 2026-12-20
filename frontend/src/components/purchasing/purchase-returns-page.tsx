"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { ProductLookup } from "@/components/catalog/product-lookup";
import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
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
import type { PickedVariant } from "@/lib/catalog/lookup";
import { QUANTITY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import {
  grLineTotal,
  prLinesFromGR,
  prTotal,
  purchasingKeys,
  toPRCreateBody,
  type PRLineDraft,
  type PROut,
  type SupplierOut,
} from "@/lib/purchasing/goods-receipt";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["supplier_id", "date_from", "date_to"] as const;

/** PG-62 · Purchase returns (`/admin/purchase-returns`, F2-10). */
export function PurchaseReturnsPage() {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const listQuery = useInfiniteQuery({
    queryKey: purchasingKeys.purchaseReturnList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/purchase-returns", {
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

  const columns = useMemo<DataTableColumn<PROut>[]>(
    () => [
      {
        id: "return_no",
        header: t("prNo"),
        cell: (r) => <span className="font-mono font-semibold">{r.return_no}</span>,
      },
      {
        id: "supplier",
        header: t("supplier"),
        cell: (r) => r.supplier.name,
      },
      {
        id: "date",
        header: t("date"),
        cell: (r) =>
          dates.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "reason",
        header: common("reason"),
        cell: (r) => r.reason || "—",
      },
      {
        id: "total",
        header: t("total"),
        align: "right",
        cell: (r) => <span className="font-semibold">{format.money(r.total)}</span>,
      },
    ],
    [common, dates, format, t],
  );

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <PageHeader
        title={t("purchaseReturnsTitle")}
        description={t("purchaseReturnsSubtitle")}
        actions={
          <Button type="button" onClick={() => setCreateOpen(true)} data-testid="new-pr-btn">
            <PlusIcon className="size-4" />
            {t("newPurchaseReturn")}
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
        emptyText={t("emptyPurchaseReturns")}
      />

      {createOpen ? (
        <NewPurchaseReturnDialog
          suppliers={suppliersQuery.data?.results ?? []}
          onCreated={async () => {
            setCreateOpen(false);
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: purchasingKeys.purchaseReturns }),
              queryClient.invalidateQueries({ queryKey: purchasingKeys.suppliers }),
              queryClient.invalidateQueries({ queryKey: ["stock"] }),
            ]);
          }}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      {detailId ? (
        <PurchaseReturnDetailDialog returnId={detailId} onClose={() => setDetailId(null)} />
      ) : null}
    </div>
  );
}

function NewPurchaseReturnDialog({
  suppliers,
  onCreated,
  onClose,
}: {
  suppliers: SupplierOut[];
  onCreated: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const format = useNumberFormat();

  const [supplierId, setSupplierId] = useState("");
  const [receiptId, setReceiptId] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<PRLineDraft[]>([]);
  const [nextSeq, setNextSeq] = useState(1);
  const [tried, setTried] = useState(false);

  const approval = useApproval("purchase_return");

  const receiptsQuery = useQuery({
    queryKey: purchasingKeys.receiptList({ supplier_id: supplierId }),
    queryFn: () =>
      call(api.GET("/api/v1/goods-receipts", { params: { query: { supplier_id: supplierId } } })),
    enabled: Boolean(supplierId),
  });

  const loadGR = useMutation({
    mutationFn: (id: string) =>
      call(
        api.GET("/api/v1/goods-receipts/{receipt_id}", {
          params: { path: { receipt_id: id } },
        }),
      ),
    onSuccess: (gr) => setLines(prLinesFromGR(gr)),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      approval.run((approvalId) =>
        call(
          api.POST("/api/v1/purchase-returns", {
            body: toPRCreateBody({
              supplierId,
              goodsReceiptId: receiptId || null,
              reason,
              approvalId,
              lines,
            }),
          }),
        ),
      ),
    onSuccess: () => onCreated(),
  });

  const total = useMemo(() => prTotal(lines), [lines]);
  const hasSelectedLine = lines.some((l) => isPositiveDecimal(l.quantity, QUANTITY_PLACES));

  const handlePick = (picked: PickedVariant) => {
    setLines((prev) => [
      ...prev,
      {
        lineId: `pr-pick-${nextSeq}`,
        variantId: picked.item.variant_id,
        sku: picked.item.sku,
        name: picked.item.name,
        batchId: null,
        batchNo: "",
        maxQty: null,
        quantity: picked.quantity ?? "1",
        unitCost: picked.item.price,
      },
    ]);
    setNextSeq((n) => n + 1);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
        data-testid="new-pr-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t("newPurchaseReturn")}</DialogTitle>
          <DialogDescription>{t("newPurchaseReturnHint")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={t("supplier")}
              required
              error={tried && !supplierId ? formT("required") : undefined}
            >
              {(props) => (
                <NativeSelect
                  {...props}
                  value={supplierId}
                  onChange={(e) => {
                    setSupplierId(e.target.value);
                    setReceiptId("");
                    setLines([]);
                  }}
                >
                  <option value="">{t("chooseSupplier")}</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field label={t("fromReceiptOptional")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  disabled={!supplierId || receiptsQuery.isPending}
                  value={receiptId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setReceiptId(id);
                    if (id) loadGR.mutate(id);
                    else setLines([]);
                  }}
                >
                  <option value="">{t("noReceiptSelected")}</option>
                  {(receiptsQuery.data?.results ?? []).map((gr) => (
                    <option key={gr.id} value={gr.id}>
                      {gr.receipt_no} ({format.money(gr.total)})
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          </div>

          {!receiptId ? <ProductLookup onPick={handlePick} /> : null}

          {lines.length > 0 ? (
            <div className="divide-y rounded-lg border" data-testid="pr-lines">
              {lines.map((line, index) => (
                <div
                  key={line.lineId}
                  className="grid items-end gap-2 p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
                  data-testid={`pr-line-${index}`}
                >
                  <div>
                    <div className="font-semibold">{line.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {line.sku}
                      {line.maxQty ? ` · max ${format.quantity(line.maxQty)}` : ""}
                    </div>
                  </div>
                  <Field label={t("returnQtyBase")}>
                    {(props) => (
                      <DecimalInput
                        {...props}
                        places={QUANTITY_PLACES}
                        value={line.quantity || null}
                        onValueChange={(v) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.lineId === line.lineId ? { ...l, quantity: v ?? "" } : l,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                  <Field label={t("unitCost")}>
                    {(props) => (
                      <MoneyInput
                        {...props}
                        value={line.unitCost || null}
                        onValueChange={(v) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.lineId === line.lineId ? { ...l, unitCost: v ?? "" } : l,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                  <div className="flex items-center justify-end gap-1">
                    <span className="tabular text-xs font-semibold">
                      {format.money(grLineTotal(line.quantity, line.unitCost))}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={common("remove")}
                      onClick={() =>
                        setLines((prev) => prev.filter((l) => l.lineId !== line.lineId))
                      }
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <Field label={common("reason")}>
            {(props) => (
              <Input
                {...props}
                maxLength={255}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>

          {tried && !hasSelectedLine ? (
            <Alert variant="destructive">{t("prSelectLineError")}</Alert>
          ) : null}
          {createMutation.isError && !isApprovalCancelled(createMutation.error) ? (
            <ErrorAlert error={createMutation.error} />
          ) : null}

          <div className="flex items-center justify-between rounded-lg border bg-muted/30 p-3">
            <span className="text-sm text-muted-foreground">{t("total")}</span>
            <span className="tabular text-lg font-bold" data-testid="pr-total">
              {format.money(total)}
            </span>
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button
            type="button"
            disabled={createMutation.isPending}
            onClick={() => {
              setTried(true);
              if (!supplierId || !hasSelectedLine) return;
              createMutation.mutate();
            }}
            data-testid="save-pr-btn"
          >
            {common("save")}
          </Button>
        </DialogFooter>
        {approval.dialog}
      </DialogContent>
    </Dialog>
  );
}

function PurchaseReturnDetailDialog({
  returnId,
  onClose,
}: {
  returnId: string;
  onClose: () => void;
}) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();

  const detailQuery = useQuery({
    queryKey: [...purchasingKeys.purchaseReturns, "detail", returnId],
    queryFn: () =>
      call(
        api.GET("/api/v1/purchase-returns/{return_id}", {
          params: { path: { return_id: returnId } },
        }),
      ),
  });

  const pr = detailQuery.data;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
        data-testid="pr-detail-dialog"
      >
        <DialogHeader>
          <DialogTitle className="font-mono">
            {pr?.return_no ?? t("purchaseReturnsTitle")}
          </DialogTitle>
          <DialogDescription>
            {pr ? `${pr.supplier.name} · ${pr.branch.name}` : ""}
          </DialogDescription>
        </DialogHeader>
        {detailQuery.isError ? (
          <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
        ) : detailQuery.isPending || !pr ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">{t("date")}</dt>
                <dd>
                  {dates.dateTime(new Date(pr.created_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("total")}</dt>
                <dd className="tabular font-bold">{format.money(pr.total)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">{common("reason")}</dt>
                <dd>{pr.reason || "—"}</dd>
              </div>
            </dl>
            <ul className="divide-y rounded-lg border text-sm">
              {pr.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <div className="font-medium">{item.variant.name}</div>
                    <div className="tabular text-xs text-muted-foreground">
                      {format.quantity(item.quantity)} × {format.money(item.unit_cost)}
                    </div>
                  </div>
                  <span className="tabular font-semibold">
                    {format.money(grLineTotal(item.quantity, item.unit_cost))}
                  </span>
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
