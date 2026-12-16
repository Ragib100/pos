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
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";

/** Prompts for weight when a weighted item is picked without a scale label (PG-40). */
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
  const [weight, setWeight] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });

  const valid = isPositiveDecimal(weight, QUANTITY_PLACES);
  const error = tried && !valid ? t("weightPositive") : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("weightPromptTitle")}</DialogTitle>
          <DialogDescription>
            {displayName(item, locale)} ({unitCode})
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
          <Field label={t("weightLabel", { unit: unitCode })} required error={error}>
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
