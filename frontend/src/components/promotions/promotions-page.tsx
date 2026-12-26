"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { PromotionsTabs } from "@/components/promotions/promotions-tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { MONEY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import {
  emptyPromotionForm,
  promotionFormFromOut,
  promotionKeys,
  toPromotionBody,
  validatePromotionForm,
  WEEKDAYS,
  type PromotionFormValues,
  type PromotionOut,
  type PromotionScope,
  type PromoType,
} from "@/lib/promotions/promotions";
import { useMe } from "@/lib/session/me";
import { todayInTimeZone } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const FILTER_KEYS = ["q", "status", "active_on"] as const;

/** PG-64 · Promotions (`/admin/promotions`, F2-11). */
export function PromotionsPage() {
  const t = useTranslations("promotions");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [editorTarget, setEditorTarget] = useState<"new" | string | null>(null);

  const listQuery = useInfiniteQuery({
    queryKey: promotionKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/promotions", {
          params: {
            query: {
              q: filters.q || undefined,
              status:
                filters.status === "active" || filters.status === "inactive"
                  ? filters.status
                  : undefined,
              active_on: filters.active_on || undefined,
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

  const typeLabel = (type: string) => {
    if (type === "percent") return t("type_percent");
    if (type === "fixed") return t("type_fixed");
    if (type === "bogo") return t("type_bogo");
    if (type === "min_purchase") return t("type_min_purchase");
    return type;
  };

  const scopeLabel = (scope: string) => {
    if (scope === "item") return t("scope_item");
    if (scope === "category") return t("scope_category");
    if (scope === "bill") return t("scope_bill");
    return scope;
  };

  const columns = useMemo<DataTableColumn<PromotionOut>[]>(
    () => [
      {
        id: "name",
        header: common("name"),
        cell: (row) => (
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold">
              <span>{row.name}</span>
              <Badge variant="default">{row.is_automatic ? t("automatic") : t("couponOnly")}</Badge>
            </div>
            <div className="text-xs text-muted-foreground">
              {typeLabel(row.promo_type)} · {scopeLabel(row.scope)}
            </div>
          </div>
        ),
      },
      {
        id: "dates",
        header: t("dates"),
        cell: (row) => (
          <div className="text-xs">
            <div>{dates.dateTime(new Date(row.starts_at), { dateStyle: "medium" })}</div>
            <div className="text-muted-foreground">
              {row.ends_at
                ? dates.dateTime(new Date(row.ends_at), { dateStyle: "medium" })
                : t("noEndDate")}
            </div>
          </div>
        ),
      },
      {
        id: "priority",
        header: t("priority"),
        align: "right",
        cell: (row) => format.number(row.priority, 0),
      },
      {
        id: "status",
        header: common("status"),
        cell: (row) => (
          <Badge variant={row.status === "active" ? "success" : "warning"}>
            {row.status === "active" ? t("status_active") : t("status_inactive")}
          </Badge>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [common, dates, format, t],
  );

  return (
    <div className="space-y-4">
      <PromotionsTabs />
      <PageHeader
        title={t("promotionsTitle")}
        description={t("promotionsSubtitle")}
        actions={
          <Button
            type="button"
            onClick={() => setEditorTarget("new")}
            data-testid="new-promotion-btn"
          >
            <PlusIcon className="size-4" />
            {t("newPromotion")}
          </Button>
        }
      />

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ q: searchInput.trim() || null });
        }}
      >
        <Field label={common("search")}>
          {(props) => (
            <Input
              {...props}
              type="search"
              placeholder={t("searchPromoPlaceholder")}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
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
              <option value="active">{t("status_active")}</option>
              <option value="inactive">{t("status_inactive")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("activeOnFilter")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.active_on}
              onChange={(e) => setFilters({ active_on: e.target.value || null })}
            />
          )}
        </Field>
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {common("search")}
          </Button>
        </div>
      </form>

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
        onRowClick={(r) => setEditorTarget(r.id)}
        emptyText={t("emptyPromotions")}
      />

      {editorTarget ? (
        <PromotionEditorDialog
          promotionId={editorTarget === "new" ? null : editorTarget}
          defaultStartDate={todayInTimeZone(me?.context?.shop.timezone)}
          onChanged={async () => {
            setEditorTarget(null);
            await queryClient.invalidateQueries({ queryKey: promotionKeys.all });
          }}
          onClose={() => setEditorTarget(null)}
        />
      ) : null}
    </div>
  );
}

function PromotionEditorDialog({
  promotionId,
  defaultStartDate,
  onChanged,
  onClose,
}: {
  promotionId: string | null;
  defaultStartDate: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("promotions");
  const common = useTranslations("common");

  const detailQuery = useQuery({
    queryKey: promotionKeys.detail(promotionId ?? "new"),
    queryFn: () =>
      call(
        api.GET("/api/v1/promotions/{promotion_id}", {
          params: { path: { promotion_id: promotionId! } },
        }),
      ),
    enabled: Boolean(promotionId),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-2xl"
        data-testid="promotion-dialog"
      >
        <DialogHeader>
          <DialogTitle>{promotionId ? t("editPromotion") : t("newPromotion")}</DialogTitle>
          <DialogDescription>{t("promotionDialogHint")}</DialogDescription>
        </DialogHeader>
        {promotionId && detailQuery.isError ? (
          <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
        ) : promotionId && (detailQuery.isPending || !detailQuery.data) ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <PromotionFormBody
            key={detailQuery.data?.id ?? "new"}
            promotion={detailQuery.data ?? null}
            defaultStartDate={defaultStartDate}
            onChanged={onChanged}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PromotionFormBody({
  promotion,
  defaultStartDate,
  onChanged,
  onClose,
}: {
  promotion: PromotionOut | null;
  defaultStartDate: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("promotions");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const branches = useBranches();

  const categoriesQuery = useQuery({
    queryKey: ["categories", "for-promotions"],
    queryFn: () => call(api.GET("/api/v1/categories")),
    staleTime: 60_000,
  });

  const [values, setValues] = useState<PromotionFormValues>(() =>
    promotion ? promotionFormFromOut(promotion) : emptyPromotionForm(defaultStartDate),
  );
  const [variantSearch, setVariantSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryPick, setCategoryPick] = useState("");
  const [branchPick, setBranchPick] = useState("");
  const [nextTgt, setNextTgt] = useState(1);
  const [tried, setTried] = useState(false);
  const [deactivateConfirm, setDeactivateConfirm] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(variantSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [variantSearch]);

  const variantsQuery = useQuery({
    queryKey: ["variants", "promo-target-search", debouncedSearch],
    queryFn: () =>
      call(
        api.GET("/api/v1/variants", {
          params: { query: { q: debouncedSearch, status: "active" } },
        }),
      ),
    enabled: values.scope === "item" && debouncedSearch.length >= 2,
    staleTime: 15_000,
  });

  const issues = useMemo(() => validatePromotionForm(values), [values]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = toPromotionBody(values);
      if (promotion) {
        return call(
          api.PATCH("/api/v1/promotions/{promotion_id}", {
            params: { path: { promotion_id: promotion.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/promotions", { body }));
    },
    onSuccess: () => onChanged(),
  });

  const deactivateMutation = useMutation({
    mutationFn: () =>
      call(
        api.DELETE("/api/v1/promotions/{promotion_id}", {
          params: { path: { promotion_id: promotion!.id } },
        }),
      ),
    onSuccess: () => {
      setDeactivateConfirm(false);
      onChanged();
    },
  });

  const branchName = (id: string) =>
    (branches.data ?? []).find((b) => b.id === id)?.name ?? (id ? id : t("allBranches"));
  const categoryName = (id: string) =>
    (categoriesQuery.data?.results ?? []).find((c) => c.id === id)?.name ?? id;

  const weekdayLabel = (day: number) => {
    switch (day) {
      case 1:
        return t("day_1");
      case 2:
        return t("day_2");
      case 3:
        return t("day_3");
      case 4:
        return t("day_4");
      case 5:
        return t("day_5");
      case 6:
        return t("day_6");
      default:
        return t("day_7");
    }
  };

  return (
    <>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (issues.length > 0 || saveMutation.isPending) return;
          saveMutation.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={common("name")}
            required
            error={tried && issues.includes("name_required") ? formT("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                autoFocus
                maxLength={150}
                value={values.name}
                onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
              />
            )}
          </Field>
          <Field label={common("status")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={values.status}
                onChange={(e) =>
                  setValues((v) => ({
                    ...v,
                    status: e.target.value === "inactive" ? "inactive" : "active",
                  }))
                }
              >
                <option value="active">{t("status_active")}</option>
                <option value="inactive">{t("status_inactive")}</option>
              </NativeSelect>
            )}
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("promoType")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={values.promoType}
                onChange={(e) => {
                  const nextType = e.target.value as PromoType;
                  setValues((v) => ({
                    ...v,
                    promoType: nextType,
                    scope: nextType === "bogo" && v.scope === "bill" ? "item" : v.scope,
                  }));
                }}
              >
                <option value="percent">{t("type_percent")}</option>
                <option value="fixed">{t("type_fixed")}</option>
                <option value="bogo">{t("type_bogo")}</option>
                <option value="min_purchase">{t("type_min_purchase")}</option>
              </NativeSelect>
            )}
          </Field>
          <Field
            label={t("scope")}
            error={tried && issues.includes("bogo_scope_invalid") ? t("bogoScopeError") : undefined}
          >
            {(props) => (
              <NativeSelect
                {...props}
                value={values.scope}
                onChange={(e) =>
                  setValues((v) => ({
                    ...v,
                    scope: e.target.value as PromotionScope,
                    targets: [],
                  }))
                }
              >
                <option value="item">{t("scope_item")}</option>
                <option value="category">{t("scope_category")}</option>
                <option value="bill" disabled={values.promoType === "bogo"}>
                  {t("scope_bill")}
                </option>
              </NativeSelect>
            )}
          </Field>
        </div>

        {/* Config fields */}
        <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
          {values.promoType === "percent" ? (
            <Field
              label={t("configPercent")}
              required
              error={tried && issues.includes("percent_invalid") ? t("percentError") : undefined}
            >
              {(props) => (
                <DecimalInput
                  {...props}
                  places={MONEY_PLACES}
                  value={values.percent || null}
                  onValueChange={(val) => setValues((v) => ({ ...v, percent: val ?? "" }))}
                />
              )}
            </Field>
          ) : null}

          {values.promoType === "fixed" ? (
            <Field
              label={t("configAmount")}
              required
              error={tried && issues.includes("amount_invalid") ? t("amountError") : undefined}
            >
              {(props) => (
                <MoneyInput
                  {...props}
                  value={values.amount || null}
                  onValueChange={(val) => setValues((v) => ({ ...v, amount: val ?? "" }))}
                />
              )}
            </Field>
          ) : null}

          {values.promoType === "bogo" ? (
            <>
              <Field
                label={t("configBuyQty")}
                required
                error={tried && issues.includes("bogo_qty_invalid") ? t("bogoQtyError") : undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="numeric"
                    value={values.buyQty}
                    onChange={(e) => setValues((v) => ({ ...v, buyQty: e.target.value }))}
                  />
                )}
              </Field>
              <Field label={t("configFreeQty")} required>
                {(props) => (
                  <Input
                    {...props}
                    inputMode="numeric"
                    value={values.freeQty}
                    onChange={(e) => setValues((v) => ({ ...v, freeQty: e.target.value }))}
                  />
                )}
              </Field>
            </>
          ) : null}

          {values.promoType === "min_purchase" ? (
            <>
              <Field
                label={t("configMinAmount")}
                required
                error={
                  tried && issues.includes("min_amount_invalid") ? t("amountError") : undefined
                }
              >
                {(props) => (
                  <MoneyInput
                    {...props}
                    value={values.minAmount || null}
                    onValueChange={(val) => setValues((v) => ({ ...v, minAmount: val ?? "" }))}
                  />
                )}
              </Field>
              <Field label={t("configRewardType")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={values.minRewardMode}
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        minRewardMode: e.target.value === "amount" ? "amount" : "percent",
                      }))
                    }
                  >
                    <option value="percent">{t("type_percent")}</option>
                    <option value="amount">{t("type_fixed")}</option>
                  </NativeSelect>
                )}
              </Field>
              {values.minRewardMode === "percent" ? (
                <Field
                  label={t("configPercent")}
                  required
                  error={
                    tried && issues.includes("percent_invalid") ? t("percentError") : undefined
                  }
                >
                  {(props) => (
                    <DecimalInput
                      {...props}
                      places={MONEY_PLACES}
                      value={values.percent || null}
                      onValueChange={(val) => setValues((v) => ({ ...v, percent: val ?? "" }))}
                    />
                  )}
                </Field>
              ) : (
                <Field
                  label={t("configAmount")}
                  required
                  error={tried && issues.includes("amount_invalid") ? t("amountError") : undefined}
                >
                  {(props) => (
                    <MoneyInput
                      {...props}
                      value={values.amount || null}
                      onValueChange={(val) => setValues((v) => ({ ...v, amount: val ?? "" }))}
                    />
                  )}
                </Field>
              )}
            </>
          ) : null}
        </div>

        {/* Dates & priority */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field
            label={t("startsAt")}
            required
            error={tried && issues.includes("starts_at_required") ? formT("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.startsAt}
                onChange={(e) => setValues((v) => ({ ...v, startsAt: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("endsAt")}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.endsAt}
                onChange={(e) => setValues((v) => ({ ...v, endsAt: e.target.value }))}
              />
            )}
          </Field>
          <Field
            label={t("priority")}
            required
            error={tried && issues.includes("priority_invalid") ? t("priorityError") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                value={values.priority}
                onChange={(e) => setValues((v) => ({ ...v, priority: e.target.value }))}
              />
            )}
          </Field>
        </div>

        <div className="flex items-start gap-2.5">
          <Checkbox
            id="promo-stackable"
            checked={values.isStackable}
            onCheckedChange={(v) => setValues((prev) => ({ ...prev, isStackable: v === true }))}
          />
          <label htmlFor="promo-stackable" className="cursor-pointer text-sm leading-5">
            {t("isStackable")}
          </label>
        </div>

        {/* Schedule (weekdays & time window) */}
        <div className="space-y-3 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">{t("scheduleTitle")}</h3>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = values.weekdays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setValues((v) => ({
                      ...v,
                      weekdays: active ? v.weekdays.filter((d) => d !== day) : [...v.weekdays, day],
                    }))
                  }
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-semibold",
                    active
                      ? "border-primary bg-primary/10 text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {weekdayLabel(day)}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("fromTime")}>
              {(props) => (
                <Input
                  {...props}
                  type="time"
                  value={values.fromTime}
                  onChange={(e) => setValues((v) => ({ ...v, fromTime: e.target.value }))}
                />
              )}
            </Field>
            <Field label={t("toTime")}>
              {(props) => (
                <Input
                  {...props}
                  type="time"
                  value={values.toTime}
                  onChange={(e) => setValues((v) => ({ ...v, toTime: e.target.value }))}
                />
              )}
            </Field>
          </div>
          {tried && issues.includes("schedule_time_pair") ? (
            <Alert variant="destructive">{t("scheduleTimePairError")}</Alert>
          ) : null}
        </div>

        {/* Targets */}
        <div className="space-y-3 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">{t("targetsTitle")}</h3>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            {values.scope === "item" ? (
              <div className="space-y-1 sm:col-span-2">
                <Input
                  type="search"
                  aria-label={t("targetProductSearch")}
                  placeholder={t("targetProductPlaceholder")}
                  value={variantSearch}
                  onChange={(e) => setVariantSearch(e.target.value)}
                />
                {debouncedSearch.length >= 2 && (variantsQuery.data?.results.length ?? 0) > 0 ? (
                  <ul
                    className="max-h-40 divide-y overflow-y-auto rounded-md border"
                    data-testid="promo-variant-results"
                  >
                    {variantsQuery.data!.results.map((variant) => (
                      <li key={variant.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setValues((v) => ({
                              ...v,
                              targets: [
                                ...v.targets,
                                {
                                  id: `tgt-${nextTgt}`,
                                  variantId: variant.id,
                                  variantLabel: `${variant.name} (${variant.sku})`,
                                  categoryId: "",
                                  branchId: branchPick,
                                },
                              ],
                            }));
                            setNextTgt((n) => n + 1);
                            setVariantSearch("");
                          }}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-muted/50"
                        >
                          <span className="font-medium">{variant.name}</span>
                          <span className="font-mono text-muted-foreground">{variant.sku}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {values.scope === "category" ? (
              <Field label={t("targetCategory")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={categoryPick}
                    onChange={(e) => setCategoryPick(e.target.value)}
                  >
                    <option value="">{t("chooseCategory")}</option>
                    {(categoriesQuery.data?.results ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
            ) : null}

            <Field label={t("targetBranch")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={branchPick}
                  onChange={(e) => setBranchPick(e.target.value)}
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

            {values.scope !== "item" ? (
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    (values.scope === "category" && !categoryPick) ||
                    (values.scope === "bill" && !branchPick)
                  }
                  onClick={() => {
                    setValues((v) => ({
                      ...v,
                      targets: [
                        ...v.targets,
                        {
                          id: `tgt-${nextTgt}`,
                          variantId: "",
                          variantLabel: "",
                          categoryId: values.scope === "category" ? categoryPick : "",
                          branchId: branchPick,
                        },
                      ],
                    }));
                    setNextTgt((n) => n + 1);
                    setCategoryPick("");
                  }}
                >
                  {common("add")}
                </Button>
              </div>
            ) : null}
          </div>

          {values.targets.length > 0 ? (
            <ul className="divide-y rounded-md border text-xs" data-testid="promo-targets-list">
              {values.targets.map((tgt) => (
                <li key={tgt.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span>
                    {values.scope === "item"
                      ? tgt.variantLabel || tgt.variantId
                      : values.scope === "category"
                        ? categoryName(tgt.categoryId)
                        : t("scope_bill")}{" "}
                    · <span className="text-muted-foreground">{branchName(tgt.branchId)}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-6"
                    aria-label={common("remove")}
                    onClick={() =>
                      setValues((v) => ({
                        ...v,
                        targets: v.targets.filter((item) => item.id !== tgt.id),
                      }))
                    }
                  >
                    <Trash2Icon className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {saveMutation.isError ? <ErrorAlert error={saveMutation.error} /> : null}
        {deactivateMutation.isError ? <ErrorAlert error={deactivateMutation.error} /> : null}

        <DialogFooter className="flex-wrap justify-between gap-2">
          <div>
            {promotion && promotion.status === "active" ? (
              <Button
                type="button"
                variant="destructive"
                disabled={deactivateMutation.isPending}
                onClick={() => setDeactivateConfirm(true)}
                data-testid="deactivate-promo-btn"
              >
                {t("deactivate")}
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={saveMutation.isPending} data-testid="save-promo-btn">
              {common("save")}
            </Button>
          </div>
        </DialogFooter>
      </form>

      <ConfirmDialog
        open={deactivateConfirm}
        onOpenChange={setDeactivateConfirm}
        title={t("deactivatePromoTitle")}
        description={t("deactivatePromoText")}
        confirmLabel={t("deactivate")}
        destructive
        onConfirm={() => deactivateMutation.mutate()}
      />
    </>
  );
}
