"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import {
  adminCustomerKeys,
  isValidDiscountPercent,
  toGroupPricesPut,
  type CustomerGroupOut,
  type GroupPriceOut,
  type GroupPriceRowDraft,
  type VariantOut,
} from "@/lib/customers/admin-customers";
import { MONEY_PLACES, toFixedPlaces } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";
import { cn } from "@/lib/utils";

import { CustomersTabs } from "./customers-tabs";

/** PG-51 · Customer groups and prices (`/admin/customer-groups`, F2-08). */
export function CustomerGroupsPage() {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const canManage = can(me, "customer.manage");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingGroup, setEditingGroup] = useState<CustomerGroupOut | "new" | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerGroupOut | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const groupsQuery = useQuery({
    queryKey: adminCustomerKeys.groups,
    queryFn: () => call(api.GET("/api/v1/customer-groups", { params: { query: { page: 1 } } })),
  });

  const groups = groupsQuery.data?.results ?? [];
  const selectedGroup =
    groups.find((g) => g.id === selectedId) ?? (groups.length > 0 ? groups[0] : null);

  const deleteMutation = useMutation({
    mutationFn: (groupId: string) =>
      call(
        api.DELETE("/api/v1/customer-groups/{group_id}", {
          params: { path: { group_id: groupId } },
        }),
      ),
    onSuccess: async () => {
      setDeleteTarget(null);
      setDeleteError(null);
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.groups });
    },
    onError: (err) => {
      setDeleteTarget(null);
      setDeleteError(err);
    },
  });

  return (
    <div className="space-y-4">
      <CustomersTabs />
      <PageHeader
        title={t("groupsTitle")}
        description={t("groupsSubtitle")}
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => setEditingGroup("new")}
              data-testid="new-group-btn"
            >
              <PlusIcon className="size-4" />
              {t("newGroup")}
            </Button>
          ) : null
        }
      />

      {groupsQuery.isError ? (
        <ErrorAlert error={groupsQuery.error} onRetry={() => groupsQuery.refetch()} />
      ) : null}

      {deleteError ? (
        isApiError(deleteError, "CONFLICT") ? (
          <Alert variant="destructive">{t("groupDeleteConflict")}</Alert>
        ) : (
          <ErrorAlert error={deleteError} />
        )
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("groupsListTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            {groupsQuery.isPending ? (
              <p className="text-sm text-muted-foreground">{common("loading")}</p>
            ) : groups.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("emptyGroups")}</p>
            ) : (
              <ul className="divide-y rounded-lg border" data-testid="groups-list">
                {groups.map((group) => {
                  const active = selectedGroup?.id === group.id;
                  return (
                    <li key={group.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(group.id);
                          setDeleteError(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm",
                          active ? "bg-primary/10 font-semibold" : "hover:bg-muted/50",
                        )}
                      >
                        <span className="truncate">{group.name}</span>
                        <Badge>{format.number(group.discount_percent, 2)}%</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          {!selectedGroup ? (
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {t("selectGroupPrompt")}
            </CardContent>
          ) : (
            <GroupPricesPanel
              key={selectedGroup.id}
              group={selectedGroup}
              canManage={canManage}
              onEdit={() => setEditingGroup(selectedGroup)}
              onDelete={() => setDeleteTarget(selectedGroup)}
            />
          )}
        </Card>
      </div>

      {editingGroup ? (
        <GroupDialog
          group={editingGroup === "new" ? null : editingGroup}
          onSaved={async (saved) => {
            setEditingGroup(null);
            setSelectedId(saved.id);
            await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.groups });
          }}
          onClose={() => setEditingGroup(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteGroupTitle", { name: deleteTarget?.name ?? "" })}
        description={t("deleteGroupText")}
        confirmLabel={common("delete")}
        destructive
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}

function GroupDialog({
  group,
  onSaved,
  onClose,
}: {
  group: CustomerGroupOut | null;
  onSaved: (group: CustomerGroupOut) => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");

  const [name, setName] = useState(group?.name ?? "");
  const [discount, setDiscount] = useState(group?.discount_percent ?? "0.00");
  const [tried, setTried] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        discount_percent: toFixedPlaces(discount.trim() || "0", MONEY_PLACES),
      };
      if (group) {
        return call(
          api.PATCH("/api/v1/customer-groups/{group_id}", {
            params: { path: { group_id: group.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/customer-groups", { body }));
    },
    onSuccess: (result) => onSaved(result),
  });

  const validDiscount = isValidDiscountPercent(discount);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{group ? t("editGroup") : t("newGroup")}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!name.trim() || !validDiscount || save.isPending) return;
            save.mutate();
          }}
        >
          <Field
            label={common("name")}
            required
            error={tried && !name.trim() ? formT("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                autoFocus
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field
            label={t("groupDiscountPercent")}
            error={tried && !validDiscount ? t("groupDiscountInvalid") : undefined}
          >
            {(props) => (
              <DecimalInput
                {...props}
                places={MONEY_PLACES}
                value={discount || null}
                onValueChange={(v) => setDiscount(v ?? "0.00")}
              />
            )}
          </Field>
          {save.isError ? <ErrorAlert error={save.error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function toDraftRows(prices: GroupPriceOut[]): GroupPriceRowDraft[] {
  return prices.map((p) => ({
    variantId: p.variant.id,
    sku: p.variant.sku,
    name: p.variant.name,
    productName: p.variant.product_name,
    price: p.price,
  }));
}

function GroupPricesPanel({
  group,
  canManage,
  onEdit,
  onDelete,
}: {
  group: CustomerGroupOut;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const pricesQuery = useQuery({
    queryKey: adminCustomerKeys.groupPrices(group.id),
    queryFn: () =>
      call(
        api.GET("/api/v1/customer-groups/{group_id}/prices", {
          params: { path: { group_id: group.id } },
        }),
      ),
  });

  const [draftRows, setDraftRows] = useState<GroupPriceRowDraft[] | null>(null);
  const [variantSearch, setVariantSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(variantSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [variantSearch]);

  const variantsQuery = useQuery({
    queryKey: ["variants", "group-price-search", debouncedSearch],
    queryFn: () =>
      call(
        api.GET("/api/v1/variants", {
          params: { query: { q: debouncedSearch, status: "active" } },
        }),
      ),
    enabled: canManage && debouncedSearch.length >= 2,
    staleTime: 15_000,
  });

  const rows = draftRows ?? (pricesQuery.data ? toDraftRows(pricesQuery.data) : []);

  const savePrices = useMutation({
    mutationFn: () =>
      call(
        api.PUT("/api/v1/customer-groups/{group_id}/prices", {
          params: { path: { group_id: group.id } },
          body: { prices: toGroupPricesPut(rows) },
        }),
      ),
    onSuccess: async (res) => {
      setDraftRows(toDraftRows(res.prices));
      setSavedBanner(true);
      await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.groupPrices(group.id) });
    },
  });

  const addVariant = (variant: VariantOut) => {
    setSavedBanner(false);
    if (rows.some((r) => r.variantId === variant.id)) return;
    setDraftRows([
      ...rows,
      {
        variantId: variant.id,
        sku: variant.sku,
        name: variant.name,
        productName: variant.name,
        price: variant.sale_price,
      },
    ]);
    setVariantSearch("");
  };

  const hasInvalidPrice = rows.some((r) => !isPositiveDecimal(r.price, MONEY_PLACES));

  return (
    <>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-base">{group.name}</CardTitle>
          <CardDescription>
            {t("groupDiscountSummary", { percent: format.number(group.discount_percent, 2) })}
          </CardDescription>
        </div>
        {canManage ? (
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onEdit}>
              <PencilIcon className="size-3.5" />
              {common("edit")}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onDelete}>
              <Trash2Icon className="size-3.5" />
              {common("delete")}
            </Button>
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("specialPricesTitle")}</h3>
          {canManage ? (
            <div className="space-y-2">
              <Input
                type="search"
                aria-label={t("addProductPriceLabel")}
                placeholder={t("addProductPricePlaceholder")}
                value={variantSearch}
                onChange={(e) => setVariantSearch(e.target.value)}
              />
              {debouncedSearch.length >= 2 && (variantsQuery.data?.results.length ?? 0) > 0 ? (
                <ul
                  className="max-h-48 divide-y overflow-y-auto rounded-md border"
                  data-testid="variant-price-results"
                >
                  {variantsQuery.data!.results.map((variant) => {
                    const alreadyAdded = rows.some((r) => r.variantId === variant.id);
                    return (
                      <li key={variant.id}>
                        <button
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => addVariant(variant)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50 disabled:opacity-50"
                        >
                          <span>
                            <span className="font-medium">{variant.name}</span>{" "}
                            <span className="font-mono text-xs text-muted-foreground">
                              {variant.sku}
                            </span>
                          </span>
                          <span className="tabular text-xs text-muted-foreground">
                            {format.money(variant.sale_price)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>

        {pricesQuery.isError ? (
          <ErrorAlert error={pricesQuery.error} onRetry={() => pricesQuery.refetch()} />
        ) : pricesQuery.isPending ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("emptySpecialPrices")}</p>
        ) : (
          <div className="space-y-2" data-testid="group-prices-list">
            {rows.map((row) => (
              <div
                key={row.variantId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {row.productName && row.productName !== row.name
                      ? `${row.productName} · ${row.name}`
                      : row.name}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{row.sku}</div>
                </div>
                <div className="flex items-center gap-2">
                  <MoneyInput
                    aria-label={t("specialPriceFor", { name: row.name })}
                    disabled={!canManage}
                    className="w-32"
                    value={row.price || null}
                    onValueChange={(val) => {
                      setSavedBanner(false);
                      setDraftRows(
                        rows.map((item) =>
                          item.variantId === row.variantId ? { ...item, price: val ?? "" } : item,
                        ),
                      );
                    }}
                  />
                  {canManage ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={common("remove")}
                      onClick={() => {
                        setSavedBanner(false);
                        setDraftRows(rows.filter((item) => item.variantId !== row.variantId));
                      }}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {savedBanner ? (
          <Alert variant="success" data-testid="prices-saved">
            {common("saved")}
          </Alert>
        ) : null}
        {savePrices.isError ? <ErrorAlert error={savePrices.error} /> : null}

        {canManage ? (
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={savePrices.isPending || hasInvalidPrice}
              onClick={() => savePrices.mutate()}
              data-testid="save-prices-btn"
            >
              {t("savePrices")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </>
  );
}
