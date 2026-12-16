"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import { emptyBuyer, type BuyerDraft } from "@/lib/terminal/pos-cart";

/** Optional buyer details for a Mushak 6.3 tax invoice (D-060) plus bill note. */
export function BuyerDetailsDialog({
  initialBuyer,
  initialNote,
  onSave,
  onClose,
}: {
  initialBuyer: BuyerDraft;
  initialNote: string;
  onSave: (buyer: BuyerDraft, note: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const [buyer, setBuyer] = useState<BuyerDraft>(initialBuyer);
  const [note, setNote] = useState(initialNote);

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("buyerTitle")}</DialogTitle>
          <DialogDescription>{t("buyerHint")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(buyer, note);
          }}
        >
          <Field label={t("buyerName")}>
            {(props) => (
              <Input
                {...props}
                autoFocus
                maxLength={200}
                value={buyer.name}
                onChange={(e) => setBuyer((prev) => ({ ...prev, name: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("buyerBin")}>
            {(props) => (
              <Input
                {...props}
                maxLength={50}
                value={buyer.bin}
                onChange={(e) => setBuyer((prev) => ({ ...prev, bin: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("buyerAddress")}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                maxLength={500}
                value={buyer.address}
                onChange={(e) => setBuyer((prev) => ({ ...prev, address: e.target.value }))}
              />
            )}
          </Field>
          <Field label={t("note")}>
            {(props) => (
              <Input
                {...props}
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onSave(emptyBuyer(), "")}>
              {t("clearDetails")}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit">{common("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
