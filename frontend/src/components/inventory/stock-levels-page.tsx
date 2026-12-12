"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { localName, useCategories } from "@/components/catalog/catalog-api";
import { buildCategoryTree } from "@/components/catalog/category-tree";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

import { BranchSelect } from "./branch-select";
import {
  daysUntil,
  EXPIRING_DAYS,
  expiryState,
  isLow,
  itemName,
  useLevels,
  type Level,
  type LevelFilters,
} from "./inventory-api";
import { StockTabs } from "./stock-tabs";

const FILTERS = ["view", "branch_id", "category_id", "q", "days"] as const;
type View = "all" | "low" | "expiring";

/** URL filters as `stock.levels` parameters: the tab presets `low_stock` or the expiry window. */
export function levelQuery(filters: Record<(typeof FILTERS)[number], string>): LevelFilters {
  const view = (filters.view || "all") as View;
  const days = Number(filters.days);
  return {
    branch_id: filters.branch_id || undefined,
    category_id: filters.category_id || undefined,
    q: filters.q.trim() || undefined,
    low_stock: view === "low" ? true : undefined,
    expiring_within_days:
      view === "expiring" ? (Number.isInteger(days) && days > 0 ? days : EXPIRING_DAYS) : undefined,
  };
}

/** PG-26 Stock levels (FR-I-01 to 03): all, low stock and expiring, per branch. */
export function StockLevelsPage() {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const router = useRouter();
  const { data: me } = useMe();
  const showCost = can(me, "product.cost.view");
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const [search, setSearch] = useState(filters.q);
  const view = (filters.view || "all") as View;
  const levels = useLevels(levelQuery(filters));
  const categories = buildCategoryTree(useCategories().data ?? []);
  const window = Number(filters.days) > 0 ? Number(filters.days) : EXPIRING_DAYS;

  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => setFilters({ q: search }), 300);
    return () => clearTimeout(timer);
  }, [search, filters.q, setFilters]);

  const columns: DataTableColumn<Level>[] = [
    {
      id: "item",
      header: t("item"),
      cell: (l) => (
        <Link
          href={`/admin/stock/${l.variant.id}`}
          className="font-medium hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {itemName(l.variant, locale)}
        </Link>
      ),
    },
    {
      id: "sku",
      header: t("sku"),
      cell: (l) => <span className="font-mono text-xs">{l.variant.sku}</span>,
    },
    { id: "batch", header: t("batch"), cell: (l) => l.batch?.batch_no ?? "" },
    {
      id: "expiry",
      header: t("expiry"),
      cell: (l) => <ExpiryCell date={l.batch?.expiry_date ?? null} window={window} />,
    },
    {
      id: "qty",
      header: t("quantity"),
      align: "right",
      cell: (l) => (
        <span className={cn("tabular", isLow(l) && "font-semibold text-destructive")}>
          {format.quantity(l.quantity_on_hand)} {l.variant.unit_code}
        </span>
      ),
    },
    {
      id: "min",
      header: t("minimum"),
      align: "right",
      cell: (l) => (l.min_stock && Number(l.min_stock) > 0 ? format.quantity(l.min_stock) : ""),
    },
    ...(showCost
      ? ([
          {
            id: "cost",
            header: t("avgCost"),
            align: "right",
            cell: (l) => (l.avg_cost ? format.money(l.avg_cost) : ""),
          },
          {
            id: "value",
            header: t("value"),
            align: "right",
            cell: (l) => (l.stock_value ? format.money(l.stock_value) : ""),
          },
        ] satisfies DataTableColumn<Level>[])
      : []),
  ];

  const totalValue = showCost
    ? (levels.data ?? []).reduce((sum, l) => sum + Number(l.stock_value ?? 0), 0)
    : null;

  return (
    <div>
      <StockTabs />
      <PageHeader title={t("levelsTitle")} description={t("levelsSubtitle")} />
      <div
        role="tablist"
        aria-label={t("views")}
        className="mb-4 inline-flex rounded-lg border bg-muted p-1"
      >
        {(["all", "low", "expiring"] as View[]).map((key) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={view === key}
            onClick={() => setFilters({ view: key === "all" ? "" : key })}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium",
              view === key ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`view_${key}`)}
          </button>
        ))}
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <BranchSelect
          value={filters.branch_id}
          onChange={(branch_id) => setFilters({ branch_id })}
        />
        <Field label={t("category")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.category_id}
              onChange={(e) => setFilters({ category_id: e.target.value })}
            >
              <option value="">{common("all")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.path
                    .map((p, i) => (i === c.path.length - 1 ? localName(c, locale) : p))
                    .join(" › ")}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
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
        {view === "expiring" ? (
          <Field label={t("days")}>
            {(props) => (
              <Input
                {...props}
                inputMode="numeric"
                value={filters.days || String(EXPIRING_DAYS)}
                onChange={(e) => setFilters({ days: e.target.value.replace(/\D/g, "") })}
              />
            )}
          </Field>
        ) : null}
      </div>
      {levels.isError ? (
        <ErrorAlert error={levels.error} onRetry={() => levels.refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={levels.data ?? []}
            getRowId={(l) => `${l.variant.id}-${l.batch?.id ?? "none"}`}
            isLoading={levels.isPending}
            onRowClick={(l) => router.push(`/admin/stock/${l.variant.id}`)}
            emptyText={
              view === "low" ? t("noLow") : view === "expiring" ? t("noExpiring") : t("noStock")
            }
            caption={t("levelsTitle")}
          />
          {totalValue !== null && levels.data?.length ? (
            <p className="mt-3 text-right text-sm" data-testid="stock-total">
              {t("totalValue")}:{" "}
              <span className="tabular font-semibold">{format.money(totalValue.toFixed(2))}</span>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Expiry date with "expired" or "N days" badges (FR-I-03). */
export function ExpiryCell({
  date,
  window = EXPIRING_DAYS,
}: {
  date: string | null;
  window?: number;
}) {
  const t = useTranslations("stock");
  const format = useNumberFormat();
  if (!date) return null;
  const days = daysUntil(date);
  const state = expiryState(days, window);
  return (
    <span className="flex items-center gap-2">
      <span className="tabular">{date}</span>
      {state === "expired" ? <Badge variant="destructive">{t("expired")}</Badge> : null}
      {state === "soon" && days !== null ? (
        <Badge variant="warning">
          {t("daysLeft", { days: format.quantity(String(days)), count: days })}
        </Badge>
      ) : null}
    </span>
  );
}
