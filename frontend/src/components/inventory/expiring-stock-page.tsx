"use client";

import { useQuery } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";

import { BranchSelect, useCurrentBranchId } from "./branch-select";
import { expiringBatchQuery, writeOffHref } from "./expiring-logic";
import { EXPIRING_DAYS, expiryState, itemName, stockKeys, type Batch } from "./inventory-api";
import { StockTabs } from "./stock-tabs";

const FILTERS = ["days", "expired_only", "branch_id"] as const;

/**
 * PG-32 · Expiring and expired stock (`/admin/stock/expiring`, F2-13, FR-I-03, FR-PR-06):
 * Lists batches expiring within the configured days window or already expired via `stock.batches`,
 * with a one-click "Write off" action that opens PG-29 prefilled with the batch and quantity.
 */
export function ExpiringStockPage() {
  const t = useTranslations("stock");
  const locale = useLocale();
  const format = useNumberFormat();
  const { data: me } = useMe();
  const currentBranchId = useCurrentBranchId();
  const canAdjust = can(me, "stock.adjust");

  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => expiringBatchQuery(filters), [filters]);
  const effectiveBranchId = filters.branch_id || currentBranchId;
  const expiredOnly = query.expired === true;
  const windowDays = query.expiring_within_days ?? EXPIRING_DAYS;

  const batchesQuery = useQuery({
    queryKey: stockKeys.batches(query),
    queryFn: () => call(api.GET("/api/v1/stock/batches", { params: { query } })),
    placeholderData: (previous) => previous,
  });

  const rows = batchesQuery.data ?? [];

  const columns: DataTableColumn<Batch>[] = [
    {
      id: "item",
      header: t("item"),
      cell: (b) => (
        <Link href={`/admin/stock/${b.variant.id}`} className="font-medium hover:underline">
          {itemName(b.variant, locale)}
        </Link>
      ),
    },
    {
      id: "sku",
      header: t("sku"),
      cell: (b) => <span className="font-mono text-xs">{b.variant.sku}</span>,
    },
    {
      id: "batch",
      header: t("batch"),
      cell: (b) => <span className="font-mono text-xs">{b.batch_no}</span>,
    },
    {
      id: "expiry",
      header: t("expiry"),
      cell: (b) => <span className="tabular">{b.expiry_date ?? "—"}</span>,
    },
    {
      id: "days",
      header: t("daysLeftCol"),
      cell: (b) => {
        const state = expiryState(b.days_to_expiry, windowDays);
        if (state === "expired") {
          return (
            <Badge variant="destructive">
              {t("expiredDaysAgo", {
                days: format.number(Math.abs(b.days_to_expiry ?? 0), 0),
              })}
            </Badge>
          );
        }
        if (b.days_to_expiry !== null && b.days_to_expiry !== undefined) {
          return (
            <Badge variant={state === "soon" ? "warning" : "default"}>
              {t("daysLeftBadge", { days: format.number(b.days_to_expiry, 0) })}
            </Badge>
          );
        }
        return "—";
      },
    },
    {
      id: "qty",
      header: t("quantity"),
      align: "right",
      cell: (b) => (
        <span className="font-semibold">
          {format.quantity(b.quantity)} {b.variant.unit_code}
        </span>
      ),
    },
    {
      id: "actions",
      header: <span className="sr-only">{t("writeOff")}</span>,
      align: "right",
      cell: (b) =>
        canAdjust ? (
          <Button asChild variant="outline" size="sm" data-testid={`write-off-${b.batch_no}`}>
            <Link href={writeOffHref(b, effectiveBranchId)}>
              <Trash2Icon className="size-3.5" />
              {t("writeOff")}
            </Link>
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <StockTabs />
        <PageHeader title={t("expiringPageTitle")} description={t("expiringPageSubtitle")} />
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-56">
          <BranchSelect
            value={filters.branch_id}
            onChange={(branch_id) => setFilters({ branch_id })}
          />
        </div>

        <Field label={t("expiringWindow")} className="w-40">
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={3650}
              disabled={expiredOnly}
              value={String(windowDays)}
              onChange={(e) => setFilters({ days: e.target.value })}
            />
          )}
        </Field>

        <div className="flex h-10 items-center gap-2">
          <Checkbox
            id="expiring-expired-only"
            checked={expiredOnly}
            onCheckedChange={(checked) =>
              setFilters({ expired_only: checked === true ? "true" : "" })
            }
          />
          <Label htmlFor="expiring-expired-only" className="cursor-pointer text-sm">
            {t("expiredOnly")}
          </Label>
        </div>
      </div>

      {batchesQuery.isError ? (
        <ErrorAlert error={batchesQuery.error} onRetry={() => batchesQuery.refetch()} />
      ) : null}

      <DataTable
        caption={t("expiringPageTitle")}
        columns={columns}
        rows={rows}
        getRowId={(b) => b.batch_id}
        isLoading={batchesQuery.isPending}
        emptyText={expiredOnly ? t("noExpiredBatches") : t("noExpiringBatches")}
      />
    </div>
  );
}
