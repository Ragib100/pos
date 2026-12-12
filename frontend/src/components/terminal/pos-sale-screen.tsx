"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayName, variantLabel, type PickedVariant } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { formatShortcut } from "@/lib/shortcuts/keys";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";

import { CashDialog } from "@/components/shift/cash-dialog";
import { useMe } from "@/lib/session/me";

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
  const [cash, setCash] = useState(false);
  const { data: me } = useMe();
  const shiftId = me?.context?.open_shift_id ?? null;
  useShortcut("F4", () => setChecking(true), { description: t("checkStock"), allowInInputs: true });
  useShortcut("F8", () => setCash(true), {
    description: t("cashInOut"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });

  // Selling needs an open shift on this register (FR-SH-01).
  if (me?.context && !shiftId) {
    return (
      <div className="mx-auto max-w-md" data-testid="no-shift">
        <Card>
          <CardHeader>
            <CardTitle>{t("noShiftTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("noShiftHint")}</p>
            <Button asChild size="touch" className="w-full">
              <Link href="/pos/shift/open">{t("openShift")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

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
      {cash && shiftId ? <CashDialog shiftId={shiftId} onClose={() => setCash(false)} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => setCash(true)}>
          {t("cashInOut")}
          <kbd className="font-mono text-xs text-muted-foreground">{formatShortcut("F8")}</kbd>
        </Button>
        <Button asChild variant="outline">
          <Link href="/pos/shift/close">{t("closeShift")}</Link>
        </Button>
      </div>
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
