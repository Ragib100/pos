"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayName, stockState, variantLabel, type PickedVariant } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";

/**
 * PG-40 so far: the search and scan box (F1-02). The cart, totals and payment replace the
 * "last item" card in F1-05, which receives `PickedVariant` from `onPick`.
 */
export function PosSaleScreen() {
  const t = useTranslations("posSale");
  const locale = useLocale();
  const format = useNumberFormat();
  const [last, setLast] = useState<PickedVariant | null>(null);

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
      <ProductLookup onPick={setLast} focusKey="F3" autoFocus size="touch" />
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
              {stockState(last.item) === "untracked" ? null : (
                <div>
                  <dt className="text-muted-foreground">{t("stock")}</dt>
                  <dd className="tabular">
                    {format.quantity(last.item.stock_on_hand ?? "0")} {last.item.unit.code}
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="text-muted-foreground">{t("nothing")}</p>
          )}
          <p className="mt-4 text-xs text-muted-foreground">{t("cartLater")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
