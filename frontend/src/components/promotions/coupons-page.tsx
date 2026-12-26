"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { PromotionsTabs } from "@/components/promotions/promotions-tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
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
import {
  couponFormFromOut,
  emptyCouponForm,
  isValidCouponCode,
  promotionKeys,
  toCouponCreateBody,
  toCouponPatchBody,
  type CouponFormValues,
  type CouponOut,
  type PromotionOut,
} from "@/lib/promotions/promotions";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["q", "promotion_id", "status"] as const;

/** PG-65 · Coupons (`/admin/coupons`, F2-11). */
export function CouponsPage() {
  const t = useTranslations("promotions");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [editorTarget, setEditorTarget] = useState<"new" | string | null>(null);

  const promotionsQuery = useQuery({
    queryKey: promotionKeys.list({ for: "coupon-dropdown" }),
    queryFn: () => call(api.GET("/api/v1/promotions", { params: { query: { limit: 200 } } })),
    staleTime: 60_000,
  });

  const listQuery = useInfiniteQuery({
    queryKey: promotionKeys.couponList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/coupons", {
          params: {
            query: {
              q: filters.q || undefined,
              promotion_id: filters.promotion_id || undefined,
              status:
                filters.status === "active" || filters.status === "inactive"
                  ? filters.status
                  : undefined,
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

  const columns = useMemo<DataTableColumn<CouponOut>[]>(
    () => [
      {
        id: "code",
        header: common("code"),
        cell: (row) => <span className="font-mono font-semibold">{row.code}</span>,
      },
      {
        id: "promotion",
        header: t("promotion"),
        cell: (row) => row.promotion.name,
      },
      {
        id: "usage",
        header: t("usedCount"),
        align: "right",
        cell: (row) =>
          row.usage_limit != null
            ? `${format.number(row.used_count, 0)} / ${format.number(row.usage_limit, 0)}`
            : format.number(row.used_count, 0),
      },
      {
        id: "expires",
        header: t("expiresAt"),
        cell: (row) =>
          row.expires_at
            ? dates.dateTime(new Date(row.expires_at), { dateStyle: "medium" })
            : t("noEndDate"),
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
    [common, dates, format, t],
  );

  return (
    <div className="space-y-4">
      <PromotionsTabs />
      <PageHeader
        title={t("couponsTitle")}
        description={t("couponsSubtitle")}
        actions={
          <Button type="button" onClick={() => setEditorTarget("new")} data-testid="new-coupon-btn">
            <PlusIcon className="size-4" />
            {t("newCoupon")}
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
              placeholder={t("searchCouponPlaceholder")}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("promotion")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.promotion_id}
              onChange={(e) => setFilters({ promotion_id: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              {(promotionsQuery.data?.results ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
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
              <option value="active">{t("status_active")}</option>
              <option value="inactive">{t("status_inactive")}</option>
            </NativeSelect>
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
        emptyText={t("emptyCoupons")}
      />

      {editorTarget ? (
        <CouponEditorDialog
          couponId={editorTarget === "new" ? null : editorTarget}
          promotions={promotionsQuery.data?.results ?? []}
          onChanged={async () => {
            setEditorTarget(null);
            await queryClient.invalidateQueries({ queryKey: promotionKeys.coupons });
          }}
          onClose={() => setEditorTarget(null)}
        />
      ) : null}
    </div>
  );
}

function CouponEditorDialog({
  couponId,
  promotions,
  onChanged,
  onClose,
}: {
  couponId: string | null;
  promotions: PromotionOut[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("promotions");
  const common = useTranslations("common");

  const detailQuery = useQuery({
    queryKey: promotionKeys.couponDetail(couponId ?? "new"),
    queryFn: () =>
      call(
        api.GET("/api/v1/coupons/{coupon_id}", {
          params: { path: { coupon_id: couponId! } },
        }),
      ),
    enabled: Boolean(couponId),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-xl"
        data-testid="coupon-dialog"
      >
        <DialogHeader>
          <DialogTitle>{couponId ? t("editCoupon") : t("newCoupon")}</DialogTitle>
          <DialogDescription>{t("couponDialogHint")}</DialogDescription>
        </DialogHeader>
        {couponId && detailQuery.isError ? (
          <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
        ) : couponId && (detailQuery.isPending || !detailQuery.data) ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <CouponFormBody
            key={detailQuery.data?.id ?? "new"}
            coupon={detailQuery.data ?? null}
            promotions={promotions}
            onChanged={onChanged}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CouponFormBody({
  coupon,
  promotions,
  onChanged,
  onClose,
}: {
  coupon: CouponOut | null;
  promotions: PromotionOut[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("promotions");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const dates = useFormatter();

  const isUsed = Boolean(coupon && coupon.used_count > 0);
  const [values, setValues] = useState<CouponFormValues>(() =>
    coupon ? couponFormFromOut(coupon) : emptyCouponForm(),
  );
  const [tried, setTried] = useState(false);
  const [deactivateConfirm, setDeactivateConfirm] = useState(false);

  const redemptionsQuery = useInfiniteQuery({
    queryKey: promotionKeys.couponRedemptions(coupon?.id ?? "new"),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/coupons/{coupon_id}/redemptions", {
          params: { path: { coupon_id: coupon!.id }, query: { cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: Boolean(coupon),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (coupon) {
        return call(
          api.PATCH("/api/v1/coupons/{coupon_id}", {
            params: { path: { coupon_id: coupon.id } },
            body: toCouponPatchBody(values, isUsed),
          }),
        );
      }
      return call(api.POST("/api/v1/coupons", { body: toCouponCreateBody(values) }));
    },
    onSuccess: () => onChanged(),
  });

  const deactivateMutation = useMutation({
    mutationFn: () =>
      call(
        api.DELETE("/api/v1/coupons/{coupon_id}", {
          params: { path: { coupon_id: coupon!.id } },
        }),
      ),
    onSuccess: () => {
      setDeactivateConfirm(false);
      onChanged();
    },
  });

  const codeValid = isUsed || isValidCouponCode(values.code);
  const redemptions = redemptionsQuery.data?.pages.flatMap((p) => p.results) ?? [];

  return (
    <>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (!values.promotionId || !codeValid || saveMutation.isPending) return;
          saveMutation.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t("promotion")}
            required
            error={tried && !values.promotionId ? formT("required") : undefined}
          >
            {(props) => (
              <NativeSelect
                {...props}
                disabled={isUsed}
                value={values.promotionId}
                onChange={(e) => setValues((v) => ({ ...v, promotionId: e.target.value }))}
              >
                <option value="">{t("choosePromotion")}</option>
                {promotions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field
            label={common("code")}
            required
            description={isUsed ? t("usedCouponLocked") : t("couponCodeHint")}
            error={tried && !codeValid ? t("couponCodeError") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                disabled={isUsed}
                maxLength={50}
                className="font-mono uppercase"
                value={values.code}
                onChange={(e) => setValues((v) => ({ ...v, code: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("usageLimit")}>
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                placeholder={t("unlimited")}
                value={values.usageLimit}
                onChange={(e) => setValues((v) => ({ ...v, usageLimit: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("perCustomerLimit")}>
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                placeholder={t("unlimited")}
                value={values.perCustomerLimit}
                onChange={(e) => setValues((v) => ({ ...v, perCustomerLimit: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("validFrom")}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.validFrom}
                onChange={(e) => setValues((v) => ({ ...v, validFrom: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("expiresAt")}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.expiresAt}
                onChange={(e) => setValues((v) => ({ ...v, expiresAt: e.target.value }))}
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

        {coupon ? (
          <div className="space-y-2 border-t pt-3" data-testid="coupon-redemptions">
            <h3 className="text-sm font-semibold">{t("redemptionsTitle")}</h3>
            {redemptionsQuery.isPending ? (
              <p className="text-xs text-muted-foreground">{common("loading")}</p>
            ) : redemptions.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("emptyRedemptions")}</p>
            ) : (
              <>
                <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-xs">
                  {redemptions.map((r) => (
                    <li
                      key={`${r.sale_id}-${r.redeemed_at}`}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      <div>
                        <span className="font-medium">
                          {r.customer ? r.customer.name : t("walkIn")}
                        </span>
                        <span className="ml-2 text-muted-foreground">
                          {dates.dateTime(new Date(r.redeemed_at), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>
                      <Link
                        href={`/admin/sales/${r.sale_id}`}
                        className="font-mono text-primary hover:underline"
                      >
                        {t("viewBill")}
                      </Link>
                    </li>
                  ))}
                </ul>
                {redemptionsQuery.hasNextPage ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={redemptionsQuery.isFetchingNextPage}
                    onClick={() => void redemptionsQuery.fetchNextPage()}
                  >
                    {t("loadMore")}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        ) : null}

        {saveMutation.isError ? <ErrorAlert error={saveMutation.error} /> : null}
        {deactivateMutation.isError ? <ErrorAlert error={deactivateMutation.error} /> : null}

        <DialogFooter className="flex-wrap justify-between gap-2">
          <div>
            {coupon && coupon.status === "active" ? (
              <Button
                type="button"
                variant="destructive"
                disabled={deactivateMutation.isPending}
                onClick={() => setDeactivateConfirm(true)}
                data-testid="deactivate-coupon-btn"
              >
                {t("deactivate")}
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={saveMutation.isPending} data-testid="save-coupon-btn">
              {common("save")}
            </Button>
          </div>
        </DialogFooter>
      </form>

      <ConfirmDialog
        open={deactivateConfirm}
        onOpenChange={setDeactivateConfirm}
        title={t("deactivateCouponTitle")}
        description={t("deactivateCouponText")}
        confirmLabel={t("deactivate")}
        destructive
        onConfirm={() => deactivateMutation.mutate()}
      />
    </>
  );
}
