"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";

import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import type { LookupItem } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import {
  defaultBatch,
  hintBatches,
  stockWarning,
  toBaseQuantity,
  type HintBatch,
} from "@/lib/terminal/stock-hint";
import { cn } from "@/lib/utils";

export const stockLookupKey = (variantId: string) => ["stock", "lookup", variantId] as const;

/** `stock.lookup` for one variant in the current branch, refreshed each time it is shown. */
export function useStockLookup(variantId: string | null) {
  return useQuery({
    queryKey: stockLookupKey(variantId ?? ""),
    queryFn: () =>
      call(api.GET("/api/v1/stock/lookup", { params: { query: { variant_id: variantId! } } })),
    enabled: Boolean(variantId),
    staleTime: 0,
  });
}

/**
 * Stock and batch hint (PG-40, F1-03 / F1-13): stock on hand here, and when
 * `batchExpiryEnabled` (`enabled_modules.batch_expiry`) is on, the batch to sell from
 * (first-expiring by default), expiry badges, and warnings.
 */
export function StockHint({
  item,
  unitId,
  quantity,
  batchId,
  batchExpiryEnabled = true,
  onBatchChange,
  onDefaultBatchResolved,
}: {
  item: LookupItem;
  unitId: string;
  /** In `unitId`; null means 1. */
  quantity: string | null;
  /** Chosen batch; empty or undefined means the default (first expiring). */
  batchId?: string;
  /** Gates batch choice and expiry warnings on `enabled_modules.batch_expiry` (PAGES.md section 18). */
  batchExpiryEnabled?: boolean;
  onBatchChange?: (batchId: string) => void;
  /** Called once when the default FEFO batch is resolved for an unbound cart line. */
  onDefaultBatchResolved?: (batchId: string) => void;
}) {
  const t = useTranslations("stockHint");
  const format = useNumberFormat();
  const selectId = useId();
  const lookup = useStockLookup(item.variant_id);
  const showBatches = batchExpiryEnabled && item.track_batches;
  const batches = showBatches ? hintBatches(lookup.data) : [];
  const suggested = showBatches ? defaultBatch(batches) : null;
  const chosen = showBatches ? (batches.find((b) => b.batch_id === batchId) ?? suggested) : null;
  const onHand = lookup.data?.quantity_on_hand ?? item.stock_on_hand;
  const warning = stockWarning(item, onHand, toBaseQuantity(item, unitId, quantity), chosen);
  const unit = item.unit.code;

  const onDefaultRef = useRef(onDefaultBatchResolved);
  useEffect(() => {
    onDefaultRef.current = onDefaultBatchResolved;
  }, [onDefaultBatchResolved]);

  useEffect(() => {
    if (showBatches && !batchId && suggested?.batch_id) {
      onDefaultRef.current?.(suggested.batch_id);
    }
  }, [showBatches, batchId, suggested?.batch_id]);

  if (item.stock_on_hand === null && !lookup.data) {
    return <p className="text-sm text-muted-foreground">{t("notTracked")}</p>;
  }

  return (
    <div className="space-y-2" data-testid="stock-hint">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("onHand")}</span>
        <span className="tabular font-semibold" data-testid="stock-on-hand">
          {lookup.isPending ? "…" : `${format.quantity(onHand ?? "0")} ${unit}`}
        </span>
        {lookup.isError ? (
          <span className="text-xs text-muted-foreground">{t("couldNotCheck")}</span>
        ) : null}
      </div>

      {showBatches && batches.length > 0 ? (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor={selectId} className="text-muted-foreground">
              {t("batch")}
            </label>
            <NativeSelect
              id={selectId}
              className="h-9 w-auto min-w-56"
              value={chosen?.batch_id ?? ""}
              disabled={!onBatchChange}
              onChange={(e) => onBatchChange?.(e.target.value)}
            >
              {!chosen ? <option value="">{t("noUsableBatch")}</option> : null}
              {batches.map((b) => (
                <option key={b.batch_id} value={b.batch_id}>
                  {batchLabel(b, format.quantity, unit, t)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <ul className="space-y-0.5 text-xs" aria-label={t("batches")} data-testid="batch-list">
            {batches.slice(0, 4).map((b) => (
              <li key={b.batch_id} className="flex items-center gap-2">
                <span className="font-mono">{b.batch_no}</span>
                <span className="tabular text-muted-foreground">
                  {b.expiry_date ?? t("noExpiry")}
                </span>
                <span className="tabular">
                  {format.quantity(b.quantity)} {unit}
                </span>
                <ExpiryBadge batch={b} />
                {b.batch_id === suggested?.batch_id ? <Badge>{t("sellFirst")}</Badge> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {warning ? (
        <p
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium",
            warning === "short"
              ? "bg-warning-soft text-warning-text"
              : "bg-destructive-soft text-destructive-text",
          )}
        >
          <AlertTriangleIcon aria-hidden className="size-4" />
          {t(`warning_${warning}`)}
        </p>
      ) : null}
    </div>
  );
}

function ExpiryBadge({ batch }: { batch: HintBatch }) {
  const t = useTranslations("stockHint");
  if (batch.state === "expired") return <Badge variant="destructive">{t("expired")}</Badge>;
  if (batch.state === "soon" && batch.daysLeft !== null) {
    return <Badge variant="warning">{t("daysLeft", { count: batch.daysLeft })}</Badge>;
  }
  return null;
}

function batchLabel(
  b: HintBatch,
  quantity: (value: string) => string,
  unit: string,
  t: ReturnType<typeof useTranslations<"stockHint">>,
) {
  const expiry = b.expiry_date ? ` · ${b.expiry_date}` : "";
  const flag = b.state === "expired" ? ` · ${t("expired")}` : "";
  return `${b.batch_no}${expiry} · ${quantity(b.quantity)} ${unit}${flag}`;
}
