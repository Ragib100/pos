"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayName, variantLabel, type PickedVariant } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { formatShortcut } from "@/lib/shortcuts/keys";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";

import { StockCheckDialog } from "./stock-check-dialog";
import { StockHint } from "./stock-hint";

/**
 * PG-40 so far: the search and scan box (F1-02). The cart, totals and payment replace the
 * "last item" card in F1-05, which receives `PickedVariant` from `onPick`.
 */
export function PosSaleScreen() {
  const t = useTranslations("posSale");
  const locale = useLocale();
  const format = useNumberFormat();
  const [last, setLast] = useState<PickedVariant | null>(null);
  /** Batch chosen for the last item; empty = the first-expiring one (F1-03). */
  const [batchId, setBatchId] = useState("");
  const [checking, setChecking] = useState(false);
  useShortcut("F4", () => setChecking(true), { description: t("checkStock"), allowInInputs: true });

  const unit = last
    ? last.unitId === last.item.unit.id
      ? { code: last.item.unit.code, price: last.item.price }
      : (() => {
          const pack = last.item.units.find((u) => u.unit_id === last.unitId);
          return { code: pack?.code ?? last.item.unit.code, price: pack?.price ?? last.item.price };
        })()
    : null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex items-start gap-2">
        <ProductLookup
          className="flex-1"
          onPick={(picked) => {
            setLast(picked);
            setBatchId("");
          }}
          focusKey="F3"
          autoFocus
          size="touch"
        />
        <Button type="button" variant="outline" className="h-14" onClick={() => setChecking(true)}>
          {t("checkStock")}
          <kbd className="font-mono text-xs text-muted-foreground">{formatShortcut("F4")}</kbd>
        </Button>
      </div>
      {checking ? <StockCheckDialog onClose={() => setChecking(false)} /> : null}
      <Card data-testid="last-item">
        <CardHeader>
          <CardTitle>{t("lastItem")}</CardTitle>
        </CardHeader>
        <CardContent>
          {last && unit ? (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div className="col-span-2 sm:col-span-4">
                <dt className="sr-only">{t("title")}</dt>
                <dd className="text-lg font-semibold">
                  {displayName(last.item, locale)}
                  {variantLabel(last.item) ? (
                    <span className="text-muted-foreground"> · {variantLabel(last.item)}</span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("unit")}</dt>
                <dd>{unit.code}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t("price")}</dt>
                <dd className="tabular">{format.money(unit.price)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {last.quantity ? t("scale") : t("quantity")}
                </dt>
                <dd className="tabular">{format.quantity(last.quantity ?? "1")}</dd>
              </div>
            </dl>
          ) : null}
          {last ? (
            <div className="mt-4 border-t pt-3">
              <StockHint
                key={last.item.variant_id}
                item={last.item}
                unitId={last.unitId}
                quantity={last.quantity}
                batchId={batchId}
                onBatchChange={setBatchId}
              />
            </div>
          ) : (
            <p className="text-muted-foreground">{t("nothing")}</p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">{t("cartLater")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
