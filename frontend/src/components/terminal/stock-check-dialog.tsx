"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { displayName, variantLabel, type LookupItem } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { useMe } from "@/lib/session/me";
import { counterModules } from "@/lib/session/modules";

import { StockHint } from "./stock-hint";

/**
 * Quick stock check at the terminal (F1-03): scan or search an item to see what is in stock
 * and which batch expires first, without adding it to the sale.
 */
export function StockCheckDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("stockHint");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const { data: me } = useMe();
  const modules = counterModules(me?.context?.shop.enabled_modules);
  const [item, setItem] = useState<LookupItem | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("checkTitle")}</DialogTitle>
          <DialogDescription>{t("checkHint")}</DialogDescription>
        </DialogHeader>
        <ProductLookup
          autoFocus
          variantsEnabled={modules.variants}
          onPick={({ item: picked }) => setItem(picked)}
        />
        {item ? (
          <div className="space-y-3 rounded-lg border p-3" data-testid="stock-check-result">
            <div>
              <div className="font-semibold">
                {displayName(item, locale)}
                {variantLabel(item) ? (
                  <span className="text-muted-foreground"> · {variantLabel(item)}</span>
                ) : null}
              </div>
              <div className="flex gap-3 text-xs text-muted-foreground">
                <span className="font-mono">{item.sku}</span>
                <span className="tabular">
                  {format.money(item.price)} / {item.unit.code}
                </span>
              </div>
            </div>
            <StockHint
              key={item.variant_id}
              item={item}
              unitId={item.unit.id}
              quantity="0"
              batchExpiryEnabled={modules.batchExpiry}
            />
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
