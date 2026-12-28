"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, SettingsIcon, Trash2Icon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { ProductLookup } from "@/components/catalog/product-lookup";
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
import { Textarea } from "@/components/ui/textarea";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { displayName, variantLabel } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

import {
  adjustmentBody,
  adjustmentValid,
  validateAdjustment,
  type AdjustmentErrors,
  type AdjustmentRow,
} from "./adjustment-logic";
import { BranchSelect, useCurrentBranchId } from "./branch-select";
import { parseWriteOffParams, pickWriteOffReasonId, type WriteOffPrefill } from "./expiring-logic";
import { itemName, stockKeys, useReasons, type Adjustment, type Reason } from "./inventory-api";
import { StockTabs } from "./stock-tabs";

const FILTERS = ["status", "branch_id", "date_from", "date_to"] as const;

/** PG-29 Stock adjustments (FR-I-04): drafts with a reason, posted with approval when required. */
export function AdjustmentsPage() {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const dates = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const writeOffPrefill = useMemo(() => parseWriteOffParams(searchParams), [searchParams]);
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = {
    status: (filters.status || undefined) as "draft" | "posted" | undefined,
    branch_id: filters.branch_id || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
  const list = useQuery({
    queryKey: stockKeys.adjustments(query),
    queryFn: () => call(api.GET("/api/v1/adjustments", { params: { query } })).then(results),
    placeholderData: (previous) => previous,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dismissedPrefill, setDismissedPrefill] = useState(false);
  const [reasonsOpen, setReasonsOpen] = useState(false);

  const showCreateDialog = creating || (Boolean(writeOffPrefill) && !dismissedPrefill);
  const closeCreateDialog = () => {
    setCreating(false);
    if (writeOffPrefill) {
      setDismissedPrefill(true);
      router.replace("/admin/stock/adjustments");
    }
  };

  const columns: DataTableColumn<Adjustment>[] = [
    {
      id: "no",
      header: t("number"),
      cell: (a) => <span className="font-mono">{a.adjustment_no}</span>,
    },
    {
      id: "date",
      header: t("date"),
      cell: (a) =>
        dates.dateTime(new Date(a.created_at), { dateStyle: "medium", timeStyle: "short" }),
    },
    {
      id: "reason",
      header: t("reason"),
      cell: (a) =>
        a.adjustment_type === "opening"
          ? t("openingType")
          : locale === "bn" && a.reason?.name_bn
            ? a.reason.name_bn
            : (a.reason?.name ?? ""),
    },
    { id: "items", header: t("items"), align: "right", cell: (a) => a.items.length },
    { id: "status", header: common("status"), cell: (a) => <AdjustmentStatus status={a.status} /> },
    { id: "by", header: t("by"), cell: (a) => a.created_by?.full_name ?? "" },
  ];

  return (
    <div>
      <StockTabs />
      <PageHeader
        title={t("adjustmentsTitle")}
        description={t("adjustmentsSubtitle")}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setReasonsOpen(true)}>
              <SettingsIcon />
              {t("reasons")}
            </Button>
            <Button onClick={() => setCreating(true)}>
              <PlusIcon />
              {t("newAdjustment")}
            </Button>
          </div>
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value })}
            >
              <option value="">{common("all")}</option>
              <option value="draft">{t("status_draft")}</option>
              <option value="posted">{t("status_posted")}</option>
            </NativeSelect>
          )}
        </Field>
        <BranchSelect
          value={filters.branch_id}
          onChange={(branch_id) => setFilters({ branch_id })}
        />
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
      {list.isError ? (
        <ErrorAlert error={list.error} onRetry={() => list.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={list.data ?? []}
          getRowId={(a) => a.id}
          isLoading={list.isPending}
          onRowClick={(a) => setOpenId(a.id)}
          emptyText={t("noAdjustments")}
          caption={t("adjustmentsTitle")}
        />
      )}
      {openId ? <AdjustmentDialog id={openId} onClose={() => setOpenId(null)} /> : null}
      {showCreateDialog ? (
        <NewAdjustmentDialog
          key={writeOffPrefill ? `writeoff-${writeOffPrefill.batchId}` : "new"}
          prefill={creating ? null : writeOffPrefill}
          onClose={closeCreateDialog}
          onCreated={(id) => {
            closeCreateDialog();
            setOpenId(id);
          }}
        />
      ) : null}
      {reasonsOpen ? <ReasonsDialog onClose={() => setReasonsOpen(false)} /> : null}
    </div>
  );
}

function AdjustmentStatus({ status }: { status: string }) {
  const t = useTranslations("stock");
  return status === "posted" ? (
    <Badge variant="success">{t("status_posted")}</Badge>
  ) : (
    <Badge variant="warning">{t("status_draft")}</Badge>
  );
}

/** One adjustment; a draft can be posted (stock changes then). */
function AdjustmentDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const adjustment = useQuery({
    queryKey: stockKeys.adjustment(id),
    queryFn: () =>
      call(
        api.GET("/api/v1/adjustments/{adjustment_id}", { params: { path: { adjustment_id: id } } }),
      ),
  });
  const approval = useApproval("stock_adjustment", { type: "stock_adjustment", id });
  const post = useMutation({
    mutationFn: () =>
      approval.run((approvalId) =>
        call(
          api.POST("/api/v1/adjustments/{adjustment_id}/post", {
            params: { path: { adjustment_id: id } },
            body: { approval_id: approvalId ?? null },
          }),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: stockKeys.all }),
  });
  const a = adjustment.data;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t("adjustment")} {a?.adjustment_no ?? ""}
          </DialogTitle>
        </DialogHeader>
        {adjustment.isError ? (
          <ErrorAlert error={adjustment.error} />
        ) : !a ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <AdjustmentStatus status={a.status} />
              <span>
                {t("reason")}:{" "}
                {locale === "bn" && a.reason?.name_bn ? a.reason.name_bn : a.reason?.name}
              </span>
              {a.approved_by ? (
                <span className="text-muted-foreground">
                  {t("approvedBy", { name: a.approved_by.full_name })}
                </span>
              ) : null}
            </div>
            {a.note ? <p className="text-sm">{a.note}</p> : null}
            <ul className="divide-y rounded-md border" data-testid="adjustment-items">
              {a.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span>
                    {itemName(item.variant, locale)}
                    {item.batch ? (
                      <span className="text-muted-foreground"> · {item.batch.batch_no}</span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "tabular font-semibold",
                      Number(item.quantity_delta) < 0 ? "text-destructive" : "text-success-text",
                    )}
                  >
                    {Number(item.quantity_delta) > 0 ? "+" : ""}
                    {format.quantity(item.quantity_delta)} {item.variant.unit_code}
                  </span>
                </li>
              ))}
            </ul>
            {post.isError && !isApprovalCancelled(post.error) ? (
              isApiError(post.error, "OUT_OF_STOCK") ? (
                <Alert variant="destructive">{t("outOfStock")}</Alert>
              ) : (
                <ErrorAlert error={post.error} />
              )
            ) : null}
            {post.isSuccess ? <Alert>{t("posted")}</Alert> : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common("close")}
          </Button>
          {a?.status === "draft" && can(me, "stock.adjust") ? (
            <Button disabled={post.isPending} onClick={() => post.mutate()}>
              {t("post")}
            </Button>
          ) : null}
        </DialogFooter>
        {approval.dialog}
      </DialogContent>
    </Dialog>
  );
}

function NewAdjustmentDialog({
  prefill,
  onClose,
  onCreated,
}: {
  prefill?: WriteOffPrefill | null;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const reasons = useReasons();
  const current = useCurrentBranchId();
  const [branchId, setBranchId] = useState(prefill?.branchId ?? "");
  const [reasonOverride, setReasonOverride] = useState<string | null>(null);
  const defaultReasonId = prefill ? pickWriteOffReasonId(reasons.data ?? []) : "";
  const reasonId = reasonOverride ?? defaultReasonId;
  const setReasonId = (value: string) => setReasonOverride(value);
  const [note, setNote] = useState(prefill ? t("writeOffNote", { batch: prefill.batchNo }) : "");
  const [rows, setRows] = useState<AdjustmentRow[]>(() =>
    prefill
      ? [
          {
            key: `writeoff-${prefill.batchId}`,
            item: {
              variant_id: prefill.variantId,
              product_id: "",
              name: prefill.name,
              name_bn: "",
              sku: prefill.sku,
              option_values: {},
              unit: { id: "", code: prefill.unitCode, allows_decimal: true },
              units: [],
              price: "0.00",
              price_source: "default",
              tax: { rate_percent: "0.00", is_inclusive: false },
              is_weighted: false,
              track_batches: true,
              has_expiry: true,
              stock_on_hand: prefill.quantity,
              image_url: null,
            },
            batch_id: prefill.batchId,
            quantity_delta: prefill.quantity ? `-${prefill.quantity.replace(/^-/, "")}` : null,
          },
        ]
      : [],
  );
  const [errors, setErrors] = useState<AdjustmentErrors | null>(null);
  const create = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/adjustments", {
          body: adjustmentBody(branchId || current, reasonId, note, rows),
        }),
      ),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: stockKeys.all });
      onCreated(created.id);
    },
  });
  const change = (key: string, patch: Partial<AdjustmentRow>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("newAdjustment")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BranchSelect value={branchId} onChange={setBranchId} />
            <Field label={t("reason")} required error={errors?.reason}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={reasonId}
                  onChange={(e) => setReasonId(e.target.value)}
                >
                  <option value="">{t("chooseReason")}</option>
                  {(reasons.data ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {locale === "bn" && r.name_bn ? r.name_bn : r.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          </div>
          <Field label={t("note")}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">{t("addItem")}</span>
            <ProductLookup
              onPick={({ item }) =>
                setRows((all) => [
                  ...all,
                  { key: crypto.randomUUID(), item, batch_id: "", quantity_delta: null },
                ])
              }
            />
          </div>
          {errors?.items ? <Alert variant="destructive">{errors.items}</Alert> : null}
          <div className="divide-y rounded-md border" data-testid="adjustment-rows">
            {rows.map((row, index) => (
              <div
                key={row.key}
                className="grid gap-3 p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-start"
                data-testid={`adjust-${row.item.sku}`}
              >
                <div>
                  <div className="font-medium">
                    {displayName(row.item, locale)}
                    {variantLabel(row.item) ? (
                      <span className="text-muted-foreground"> · {variantLabel(row.item)}</span>
                    ) : null}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{row.item.sku}</div>
                </div>
                {row.item.track_batches ? (
                  <BatchSelect
                    variantId={row.item.variant_id}
                    value={row.batch_id}
                    error={errors?.rows[index]?.batch_id}
                    onChange={(batch_id) => change(row.key, { batch_id })}
                  />
                ) : (
                  <div />
                )}
                <Field
                  label={t("changeWithUnit", { unit: row.item.unit.code })}
                  required
                  error={errors?.rows[index]?.quantity_delta}
                  description={t("changeHint")}
                >
                  {(props) => (
                    <QuantityInput
                      {...props}
                      allowNegative
                      value={row.quantity_delta}
                      onValueChange={(quantity_delta) => change(row.key, { quantity_delta })}
                    />
                  )}
                </Field>
                <Button
                  variant="ghost"
                  size="sm"
                  className="sm:mt-6"
                  aria-label={`${common("remove")} ${row.item.sku}`}
                  onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}
                >
                  <Trash2Icon />
                </Button>
              </div>
            ))}
          </div>
          {create.isError ? <ErrorAlert error={create.error} /> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button
            disabled={create.isPending}
            onClick={() => {
              const found = validateAdjustment(reasonId, rows, {
                required: form("required"),
                notZero: t("notZero"),
                wholeNumber: t("wholeNumber"),
                batchRequired: t("batchRequired"),
                noItems: t("noItems"),
              });
              setErrors(found);
              if (adjustmentValid(found)) create.mutate();
            }}
          >
            {t("saveDraft")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Batches of a variant in stock here, first-expiring first (`stock.lookup`). */
function BatchSelect({
  variantId,
  value,
  error,
  onChange,
}: {
  variantId: string;
  value: string;
  error?: string;
  onChange: (batchId: string) => void;
}) {
  const t = useTranslations("stock");
  const format = useNumberFormat();
  const lookup = useQuery({
    queryKey: ["stock", "lookup", variantId],
    queryFn: () =>
      call(api.GET("/api/v1/stock/lookup", { params: { query: { variant_id: variantId } } })),
  });
  return (
    <Field label={t("batch")} required error={error}>
      {(props) => (
        <NativeSelect {...props} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("chooseBatch")}</option>
          {(lookup.data?.batches ?? []).map((b) => (
            <option key={b.batch_id} value={b.batch_id}>
              {b.batch_no}
              {b.expiry_date ? ` · ${b.expiry_date}` : ""} · {format.quantity(b.quantity)}
            </option>
          ))}
        </NativeSelect>
      )}
    </Field>
  );
}

/** Adjustment reasons: add and rename (PG-29). */
function ReasonsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const reasons = useReasons();
  const [editing, setEditing] = useState<Reason | null>(null);
  const [name, setName] = useState("");
  const [nameBn, setNameBn] = useState("");
  const save = useMutation({
    mutationFn: () =>
      editing
        ? call(
            api.PATCH("/api/v1/adjustment-reasons/{reason_id}", {
              params: { path: { reason_id: editing.id } },
              body: { name: name.trim(), name_bn: nameBn.trim() },
            }),
          )
        : call(
            api.POST("/api/v1/adjustment-reasons", {
              body: { name: name.trim(), name_bn: nameBn.trim() },
            }),
          ),
    onSuccess: async () => {
      setEditing(null);
      setName("");
      setNameBn("");
      await queryClient.invalidateQueries({ queryKey: stockKeys.reasons });
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{t("reasons")}</DialogTitle>
        </DialogHeader>
        <ul className="divide-y rounded-md border" data-testid="reason-list">
          {(reasons.data ?? []).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>
                {r.name}
                {r.name_bn ? <span className="text-muted-foreground"> · {r.name_bn}</span> : null}
              </span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${common("edit")} ${r.name}`}
                onClick={() => {
                  setEditing(r);
                  setName(r.name);
                  setNameBn(r.name_bn);
                }}
              >
                <PencilIcon />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) save.mutate();
          }}
        >
          <Field label={editing ? t("renameReason") : t("newReason")} required>
            {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label={common("nameBn")}>
            {(props) => (
              <Input {...props} value={nameBn} onChange={(e) => setNameBn(e.target.value)} />
            )}
          </Field>
          <Button type="submit" disabled={!name.trim() || save.isPending}>
            {editing ? common("save") : common("add")}
          </Button>
        </form>
        {save.isError ? <ErrorAlert error={save.error} /> : null}
      </DialogContent>
    </Dialog>
  );
}
