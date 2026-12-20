"use client";

import { PrinterIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatSlipText, type SlipOut } from "@/lib/returns/returns";

/**
 * Printable English refund slip / Mushak 6.7 credit note preview (PG-55, PG-56, D-059, D-060).
 * Uses `.print-area` so `window.print()` outputs only the slip strip.
 */
export function ReturnSlipDialog({ slip, onClose }: { slip: SlipOut; onClose: () => void }) {
  const t = useTranslations("returns");
  const tHw = useTranslations("hardware");
  const common = useTranslations("common");
  const text = formatSlipText(slip);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[90vh] overflow-y-auto sm:max-w-md"
        data-testid="return-slip-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{t("slipTitle")}</span>
            {slip.credit_note_no ? (
              <Badge variant="default" data-testid="credit-note-badge">
                {slip.credit_note_no}
              </Badge>
            ) : null}
          </DialogTitle>
          <DialogDescription>{t("slipSubtitle", { returnNo: slip.return_no })}</DialogDescription>
        </DialogHeader>

        <div
          className="print-area mx-auto max-w-[380px] overflow-x-auto rounded-md border bg-white p-3 font-mono text-xs leading-relaxed text-black"
          data-testid="return-slip-preview"
        >
          <pre className="whitespace-pre">{text}</pre>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <PrinterIcon className="size-4" />
            {tHw("browserPrint")}
          </Button>
          <Button type="button" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
