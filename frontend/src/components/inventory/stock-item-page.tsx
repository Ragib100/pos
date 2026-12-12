"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

import { BranchSelect } from "./branch-select";
import {
  MOVEMENT_TYPES,
  stockKeys,
  useLevels,
  type Level,
  type Movement,
  type MovementType,
} from "./inventory-api";
import { ExpiryCell } from "./stock-levels-page";
import { StockTabs } from "./stock-tabs";

/** PG-27 Stock of one item (FR-I-07): quantity per batch and the movement ledger. */
export function StockItemPage({ variantId }: { variantId: string }) {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const dates = useFormatter();
  const { data: me } = useMe();
  const showCost = can(me, "product.cost.view");
  const [branchId, setBranchId] = useState("");
  const [filters, setFilters] = useState({ movement_type: "", date_from: "", date_to: "" });

  const variant = useQuery({
    queryKey: ["catalog", "variant", variantId],
    queryFn: () =>
      call(
        api.GET("/api/v1/variants/{variant_id}", { params: { path: { variant_id: variantId } } }),
      ),
  });
  const levels = useLevels({ variant_id: variantId, branch_id: branchId || undefined });
  const movementQuery = {
    variant_id: variantId,
    branch_id: branchId || undefined,
    movement_type: (filters.movement_type || undefined) as MovementType | undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
  const movements = useQuery({
    queryKey: stockKeys.movements(movementQuery),
    queryFn: () =>
      call(api.GET("/api/v1/stock/movements", { params: { query: movementQuery } })).then(results),
    placeholderData: (previous) => previous,
  });

  const movementLabel = (type: string) =>
    (MOVEMENT_TYPES as readonly string[]).includes(type)
      ? t(`movement_${type as MovementType}`)
      : type;

  const first = levels.data?.[0]?.variant;
  const title = first
    ? locale === "bn" && first.product_name_bn
      ? first.product_name_bn
      : first.product_name
    : (variant.data?.name ?? variant.data?.sku ?? "");
  const unit = first?.unit_code ?? "";
  const total = (levels.data ?? []).reduce((sum, l) => sum + Number(l.quantity_on_hand), 0);

  const batchColumns: DataTableColumn<Level>[] = [
    { id: "batch", header: t("batch"), cell: (l) => l.batch?.batch_no ?? t("noBatch") },
    {
      id: "expiry",
      header: t("expiry"),
      cell: (l) => <ExpiryCell date={l.batch?.expiry_date ?? null} />,
    },
    {
      id: "qty",
      header: t("quantity"),
      align: "right",
      cell: (l) => `${format.quantity(l.quantity_on_hand)} ${l.variant.unit_code}`,
    },
  ];
  const movementColumns: DataTableColumn<Movement>[] = [
    {
      id: "date",
      header: t("date"),
      cell: (m) =>
        dates.dateTime(new Date(m.created_at), { dateStyle: "medium", timeStyle: "short" }),
    },
    { id: "type", header: t("movementType"), cell: (m) => movementLabel(m.movement_type) },
    {
      id: "change",
      header: t("change"),
      align: "right",
      cell: (m) => (
        <span
          className={cn(
            "tabular font-semibold",
            Number(m.quantity_delta) < 0 ? "text-destructive" : "text-success-text",
          )}
        >
          {Number(m.quantity_delta) > 0 ? "+" : ""}
          {format.quantity(m.quantity_delta)}
        </span>
      ),
    },
    { id: "batch", header: t("batch"), cell: (m) => m.batch?.batch_no ?? "" },
    ...(showCost
      ? ([
          {
            id: "cost",
            header: t("unitCost"),
            align: "right",
            cell: (m) => (m.unit_cost ? format.money(m.unit_cost) : ""),
          },
        ] satisfies DataTableColumn<Movement>[])
      : []),
    { id: "ref", header: t("reference"), cell: (m) => movementLabel(m.reference_type) },
    { id: "user", header: t("by"), cell: (m) => m.created_by?.full_name ?? "" },
  ];

  return (
    <div>
      <StockTabs />
      <Link
        href="/admin/stock"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {t("backToLevels")}
      </Link>
      {variant.isError ? <ErrorAlert error={variant.error} /> : null}
      <PageHeader
        title={title || t("item")}
        description={
          variant.data
            ? `${variant.data.sku}${variant.data.name ? ` · ${variant.data.name}` : ""}`
            : undefined
        }
      />
      <div className="mb-4 max-w-xs">
        <BranchSelect value={branchId} onChange={setBranchId} />
      </div>
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t("byBatch")}</CardTitle>
            <span className="tabular text-lg font-semibold" data-testid="on-hand">
              {format.quantity(String(total))} {unit}
            </span>
          </CardHeader>
          <CardContent>
            {levels.isError ? (
              <ErrorAlert error={levels.error} onRetry={() => levels.refetch()} />
            ) : (
              <DataTable
                columns={batchColumns}
                rows={levels.data ?? []}
                getRowId={(l) => l.batch?.id ?? "none"}
                isLoading={levels.isPending}
                emptyText={t("noStock")}
                caption={t("byBatch")}
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("movements")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("movementType")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={filters.movement_type}
                    onChange={(e) => setFilters({ ...filters, movement_type: e.target.value })}
                  >
                    <option value="">{common("all")}</option>
                    {MOVEMENT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`movement_${type}`)}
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
                    onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
                  />
                )}
              </Field>
              <Field label={t("dateTo")}>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    value={filters.date_to}
                    onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
                  />
                )}
              </Field>
            </div>
            {movements.isError ? (
              <ErrorAlert error={movements.error} onRetry={() => movements.refetch()} />
            ) : (
              <DataTable
                columns={movementColumns}
                rows={movements.data ?? []}
                getRowId={(m) => m.id}
                isLoading={movements.isPending}
                emptyText={t("noMovements")}
                caption={t("movements")}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
