"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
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
import { MONEY_PLACES, parseDecimalInput } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import { isPositiveDecimal, type DiscountDraft } from "@/lib/terminal/pos-cart";
import { cn } from "@/lib/utils";

/** Line or bill discount dialog, with optional unit-price override when permitted (PG-40). */
export function DiscountDialog({
  scope,
  subject,
  initialDiscount,
  maxDiscountPercent,
  canPriceOverride = false,
  currentPrice,
  initialPriceOverride = null,
  onSave,
  onClose,
}: {
  scope: "line" | "bill";
  subject?: string;
  initialDiscount: DiscountDraft | null;
  maxDiscountPercent?: string;
  canPriceOverride?: boolean;
  currentPrice?: string;
  initialPriceOverride?: string | null;
  onSave: (result: { discount: DiscountDraft | null; priceOverride: string | null }) => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const [type, setType] = useState<"percent" | "amount">(initialDiscount?.type ?? "percent");
  const [value, setValue] = useState<string | null>(initialDiscount?.value ?? null);
  const [priceOverride, setPriceOverride] = useState<string | null>(initialPriceOverride);
  const [tried, setTried] = useState(false);

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });

  const parsedValue = value ? parseDecimalInput(value, { places: MONEY_PLACES }) : null;
  const discountInvalid =
    value !== null &&
    value !== "" &&
    (!parsedValue?.ok ||
      parsedValue.value === null ||
      !isPositiveDecimal(parsedValue.value, MONEY_PLACES) ||
      (type === "percent" && Number(parsedValue.value) > 100));

  const priceInvalid =
    canPriceOverride &&
    priceOverride !== null &&
    priceOverride !== "" &&
    !isPositiveDecimal(priceOverride, MONEY_PLACES);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {scope === "line" ? t("lineDiscountTitle") : t("billDiscountTitle")}
          </DialogTitle>
          {subject ? <DialogDescription>{subject}</DialogDescription> : null}
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (discountInvalid || priceInvalid) return;
            const discount: DiscountDraft | null =
              parsedValue?.ok &&
              parsedValue.value &&
              isPositiveDecimal(parsedValue.value, MONEY_PLACES)
                ? { type, value: parsedValue.value }
                : null;
            const nextPrice =
              canPriceOverride && priceOverride && isPositiveDecimal(priceOverride, MONEY_PLACES)
                ? priceOverride
                : null;
            onSave({ discount, priceOverride: nextPrice });
          }}
        >
          <div role="radiogroup" aria-label={t("discountType")} className="grid grid-cols-2 gap-2">
            {(["percent", "amount"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={type === option}
                onClick={() => setType(option)}
                className={cn(
                  "h-touch rounded-lg border text-sm font-semibold",
                  type === option
                    ? "border-primary bg-primary/10 text-foreground"
                    : "hover:bg-muted",
                )}
              >
                {t(option === "percent" ? "discountPercent" : "discountAmount")}
              </button>
            ))}
          </div>

          <Field
            label={t(type === "percent" ? "discountPercentValue" : "discountAmountValue")}
            error={tried && discountInvalid ? t("discountInvalid") : undefined}
            description={
              maxDiscountPercent
                ? t("roleDiscountLimit", { percent: format.number(maxDiscountPercent, 2) })
                : undefined
            }
          >
            {(props) =>
              type === "amount" ? (
                <MoneyInput
                  {...props}
                  autoFocus
                  className="h-12 text-xl"
                  value={value}
                  onValueChange={setValue}
                />
              ) : (
                <DecimalInput
                  {...props}
                  autoFocus
                  places={MONEY_PLACES}
                  className="h-12 text-xl"
                  value={value}
                  onValueChange={setValue}
                />
              )
            }
          </Field>

          {scope === "line" && canPriceOverride ? (
            <Field
              label={t("priceOverride")}
              description={
                currentPrice
                  ? t("defaultPriceHint", { price: format.money(currentPrice) })
                  : undefined
              }
              error={tried && priceInvalid ? t("priceInvalid") : undefined}
            >
              {(props) => (
                <MoneyInput {...props} value={priceOverride} onValueChange={setPriceOverride} />
              )}
            </Field>
          ) : null}

          <DialogFooter className="gap-2">
            {initialDiscount || initialPriceOverride ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onSave({ discount: null, priceOverride: null })}
              >
                {t("removeDiscount")}
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit">{t("apply")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
