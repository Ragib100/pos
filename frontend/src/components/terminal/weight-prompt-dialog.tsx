"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { QuantityInput } from "@/components/shared/decimal-input";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { displayName, type LookupItem } from "@/lib/catalog/lookup";
import { QUANTITY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import { isPositiveDecimal, multiplyPriceQuantity } from "@/lib/terminal/pos-cart";

const QUICK_WEIGHTS = ["0.25", "0.5", "1", "2"] as const;

/**
 * Prompts for weight when a weighted item is picked without a scale label (PG-40, F1-13).
 * Shows unit price, quick touch weight chips, and an exact-decimal live line total.
 */
export function WeightPromptDialog({
  item,
  unitCode,
  onConfirm,
  onClose,
}: {
  item: LookupItem;
  unitCode: string;
  onConfirm: (weight: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const [weight, setWeight] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });

  const valid = isPositiveDecimal(weight, QUANTITY_PLACES);
  const error = tried && !valid ? t("weightPositive") : undefined;
  const estimatedTotal = valid && weight ? multiplyPriceQuantity(item.price, weight) : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("weightPromptTitle")}</DialogTitle>
          <DialogDescription>
            {displayName(item, locale)} · {format.money(item.price)} / {unitCode}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (valid && weight) onConfirm(weight);
          }}
        >
          <Field
            label={t("weightLabel", { unit: unitCode })}
            description={t("weightScaleHint")}
            required
            error={error}
          >
            {(props) => (
              <QuantityInput
                {...props}
                autoFocus
                className="h-12 text-xl"
                value={weight}
                onValueChange={setWeight}
              />
            )}
          </Field>

          <div className="flex flex-wrap gap-2" data-testid="quick-weights">
            {QUICK_WEIGHTS.map((preset) => (
              <Button
                key={preset}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setWeight(preset);
                  setTried(false);
                }}
              >
                {format.quantity(preset)} {unitCode}
              </Button>
            ))}
          </div>

          {estimatedTotal ? (
            <div
              className="flex items-center justify-between rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm"
              data-testid="weight-estimated-total"
            >
              <span className="text-muted-foreground">{t("weightEstimatedTotal")}</span>
              <span className="tabular font-bold">{format.money(estimatedTotal)}</span>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit">{t("addToCart")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
