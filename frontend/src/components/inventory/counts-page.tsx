"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, PlayIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { localName, useCategories } from "@/components/catalog/catalog-api";
import { buildCategoryTree } from "@/components/catalog/category-tree";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { QuantityInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { useNumberFormat } from "@/lib/number-format";
import { cn } from "@/lib/utils";

import { BranchSelect, useCurrentBranchId } from "./branch-select";
import {
  countDifference,
  countProgress,
  itemName,
  stockKeys,
  type Count,
  type CountItem,
} from "./inventory-api";
import { StockTabs } from "./stock-tabs";

function CountStatus({ status }: { status: string }) {
  const t = useTranslations("stock");
  return status === "completed" ? (
    <Badge variant="success">{t("count_completed")}</Badge>
  ) : (
    <Badge variant="warning">{t("count_in_progress")}</Badge>
  );
}

/** PG-30 Stock counts: list and start (FR-I-05). One count in progress per branch. */
export function CountsPage() {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const dates = useFormatter();
  const router = useRouter();
  const [branchId, setBranchId] = useState("");
  const [status, setStatus] = useState("");
  const [starting, setStarting] = useState(false);
  const query = {
    branch_id: branchId || undefined,
    status: (status || undefined) as "in_progress" | "completed" | undefined,
  };
  const counts = useQuery({
    queryKey: stockKeys.counts(query),
    queryFn: () => call(api.GET("/api/v1/counts", { params: { query } })).then(results),
  });
  const columns: DataTableColumn<Count>[] = [
    {
      id: "started",
      header: t("started"),
      cell: (c) =>
        dates.dateTime(new Date(c.started_at), { dateStyle: "medium", timeStyle: "short" }),
    },
    { id: "by", header: t("by"), cell: (c) => c.started_by?.full_name ?? "" },
    {
      id: "progress",
      header: t("progress"),
      cell: (c) => {
        const p = countProgress(c.items);
        return t("countedOf", { counted: p.counted, total: p.total });
      },
    },
    { id: "status", header: common("status"), cell: (c) => <CountStatus status={c.status} /> },
  ];
  return (
    <div>
      <StockTabs />
      <PageHeader
        title={t("countsTitle")}
        description={t("countsSubtitle")}
        actions={
          <Button onClick={() => setStarting(true)}>
            <PlayIcon />
            {t("startCount")}
          </Button>
        }
      />
      <div className="mb-4 grid max-w-xl gap-4 sm:grid-cols-2">
        <BranchSelect value={branchId} onChange={setBranchId} />
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect {...props} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{common("all")}</option>
              <option value="in_progress">{t("count_in_progress")}</option>
              <option value="completed">{t("count_completed")}</option>
            </NativeSelect>
          )}
        </Field>
      </div>
      {counts.isError ? (
        <ErrorAlert error={counts.error} onRetry={() => counts.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={counts.data ?? []}
          getRowId={(c) => c.id}
          isLoading={counts.isPending}
          onRowClick={(c) => router.push(`/admin/stock/counts/${c.id}`)}
          emptyText={t("noCounts")}
          caption={t("countsTitle")}
        />
      )}
      {starting ? (
        <StartCountDialog
          onClose={() => setStarting(false)}
          onStarted={(id) => router.push(`/admin/stock/counts/${id}`)}
        />
      ) : null}
    </div>
  );
}

function StartCountDialog({
  onClose,
  onStarted,
}: {
  onClose: () => void;
  onStarted: (id: string) => void;
}) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const locale = useLocale();
  const current = useCurrentBranchId();
  const queryClient = useQueryClient();
  const categories = buildCategoryTree(useCategories().data ?? []);
  const [branchId, setBranchId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const start = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/counts", {
          body: {
            branch_id: branchId || current || undefined,
            category_id: categoryId || undefined,
          },
        }),
      ),
    onSuccess: async (count) => {
      await queryClient.invalidateQueries({ queryKey: stockKeys.all });
      onStarted(count.id);
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{t("startCount")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <BranchSelect value={branchId} onChange={setBranchId} />
          <Field label={t("category")} description={t("countScopeHint")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">{t("allItems")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {" ".repeat(c.depth * 3)}
                    {localName(c, locale)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          {start.isError ? (
            isApiError(start.error, "CONFLICT") ? (
              <Alert variant="destructive">{t("countRunning")}</Alert>
            ) : (
              <ErrorAlert error={start.error} />
            )
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button disabled={start.isPending} onClick={() => start.mutate()}>
            {t("start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** PG-30 count sheet: counted quantities save when a row loses focus; complete posts corrections. */
export function CountSheetPage({ countId }: { countId: string }) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [search, setSearch] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string | null>>({});
  const count = useQuery({
    queryKey: stockKeys.count(countId),
    queryFn: () =>
      call(api.GET("/api/v1/counts/{count_id}", { params: { path: { count_id: countId } } })),
  });
  const saveItem = useMutation({
    mutationFn: (item: { item_id: string; counted_qty: string }) =>
      call(
        api.PUT("/api/v1/counts/{count_id}/items", {
          params: { path: { count_id: countId } },
          body: { items: [item] },
        }),
      ),
    onSuccess: (updated) => queryClient.setQueryData(stockKeys.count(countId), updated),
  });
  const approval = useApproval("stock_count", { type: "stock_count", id: countId });
  const complete = useMutation({
    mutationFn: () =>
      approval.run((approvalId) =>
        call(
          api.POST("/api/v1/counts/{count_id}/complete", {
            params: { path: { count_id: countId } },
            body: { approval_id: approvalId ?? null },
          }),
        ),
      ),
    onSuccess: async (updated) => {
      setConfirming(false);
      queryClient.setQueryData(stockKeys.count(countId), updated);
      await queryClient.invalidateQueries({ queryKey: stockKeys.all });
    },
    onError: () => setConfirming(false),
  });

  const data = count.data;
  const open = data?.status === "in_progress";
  const value = (item: CountItem) =>
    item.id in drafts ? drafts[item.id] : (item.counted_qty ?? null);
  const rows = (data?.items ?? []).filter((item) => {
    const diff = countDifference({ ...item, counted_qty: value(item) });
    if (onlyDifferences && (diff === null || diff === 0)) return false;
    const q = search.trim().toLowerCase();
    return !q || `${item.variant.sku} ${itemName(item.variant, locale)}`.toLowerCase().includes(q);
  });
  const progress = countProgress(data?.items ?? []);
  const differing = (data?.items ?? []).filter((i) => {
    const d = countDifference(i);
    return d !== null && d !== 0;
  }).length;

  const columns: DataTableColumn<CountItem>[] = [
    {
      id: "item",
      header: t("item"),
      cell: (i) => (
        <div>
          <div className="font-medium">{itemName(i.variant, locale)}</div>
          <div className="font-mono text-xs text-muted-foreground">
            {i.variant.sku}
            {i.batch ? ` · ${i.batch.batch_no}` : ""}
          </div>
        </div>
      ),
    },
    {
      id: "expected",
      header: t("expected"),
      align: "right",
      cell: (i) => `${format.quantity(i.system_qty)} ${i.variant.unit_code}`,
    },
    {
      id: "counted",
      header: t("counted"),
      cell: (i) =>
        open ? (
          <QuantityInput
            aria-label={`${t("counted")} ${i.variant.sku}`}
            className="w-28"
            value={value(i)}
            onValueChange={(next) => setDrafts((all) => ({ ...all, [i.id]: next }))}
            onBlur={() => {
              const next = drafts[i.id];
              if (next === undefined || next === null || next === (i.counted_qty ?? null)) return;
              saveItem.mutate({ item_id: i.id, counted_qty: next });
            }}
          />
        ) : (
          <span className="tabular">{i.counted_qty ? format.quantity(i.counted_qty) : ""}</span>
        ),
    },
    {
      id: "difference",
      header: t("difference"),
      align: "right",
      cell: (i) => {
        const diff = countDifference({ ...i, counted_qty: value(i) });
        if (diff === null) return "";
        return (
          <span
            data-testid={`diff-${i.variant.sku}`}
            className={cn(
              "tabular font-semibold",
              diff < 0
                ? "text-destructive"
                : diff > 0
                  ? "text-success-text"
                  : "text-muted-foreground",
            )}
          >
            {diff > 0 ? "+" : ""}
            {format.quantity(String(Math.round(diff * 1000) / 1000))}
          </span>
        );
      },
    },
  ];

  return (
    <div>
      <StockTabs />
      <Link
        href="/admin/stock/counts"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {t("backToCounts")}
      </Link>
      <PageHeader
        title={t("countSheet")}
        description={
          data ? t("countedOf", { counted: progress.counted, total: progress.total }) : undefined
        }
        actions={
          open ? (
            <Button
              disabled={progress.counted === 0 || complete.isPending}
              onClick={() => setConfirming(true)}
            >
              {t("completeCount")}
            </Button>
          ) : data ? (
            <CountStatus status={data.status} />
          ) : null
        }
      />
      {count.isError ? <ErrorAlert error={count.error} onRetry={() => count.refetch()} /> : null}
      {saveItem.isError ? (
        <div className="mb-4">
          <ErrorAlert error={saveItem.error} />
        </div>
      ) : null}
      {complete.isError && !isApprovalCancelled(complete.error) ? (
        <div className="mb-4">
          <ErrorAlert error={complete.error} />
        </div>
      ) : null}
      {data?.status === "completed" ? <Alert className="mb-4">{t("countClosed")}</Alert> : null}
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-64">
          <Field label={common("search")}>
            {(props) => (
              <Input
                {...props}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
          </Field>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={onlyDifferences}
            onChange={(e) => setOnlyDifferences(e.target.checked)}
          />
          {t("onlyDifferences")}
        </label>
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(i) => i.id}
        isLoading={count.isPending}
        emptyText={t("noCountItems")}
        caption={t("countSheet")}
      />
      {confirming ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => !next && setConfirming(false)}
          title={t("completeTitle")}
          description={t("completeHint", {
            counted: progress.counted,
            total: progress.total,
            differing,
          })}
          confirmLabel={t("completeCount")}
          pending={complete.isPending}
          onConfirm={() => complete.mutate()}
        />
      ) : null}
      {approval.dialog}
    </div>
  );
}
