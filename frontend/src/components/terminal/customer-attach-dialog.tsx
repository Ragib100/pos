"use client";

import { useTranslations } from "next-intl";

import { CustomerPicker } from "@/components/customers/customer-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import type { CustomerLookup } from "@/lib/terminal/customers";

/** Dialog to attach an existing customer or create a new one on PG-40 (`/pos`, F1-08). */
export function CustomerAttachDialog({
  selectedId,
  onSelect,
  onClose,
}: {
  selectedId?: string | null;
  onSelect: (customer: CustomerLookup) => void;
  onClose: () => void;
}) {
  const t = useTranslations("counterCustomers");
  const common = useTranslations("common");

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("attachDialogTitle")}</DialogTitle>
          <DialogDescription>{t("attachDialogHint")}</DialogDescription>
        </DialogHeader>
        <CustomerPicker
          autoFocus
          allowCreate
          selectedId={selectedId}
          onPick={(customer) => onSelect(customer)}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
