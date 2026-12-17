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
import type { PrintSaleResult } from "@/lib/hardware/print-client";
import { cn } from "@/lib/utils";

/**
 * Printable English receipt preview & browser-print fallback (D-027, D-040, D-059).
 * Uses `.print-area` so `window.print()` outputs only the receipt strip.
 */
export function ReceiptPreviewDialog({
  result,
  onClose,
}: {
  result: PrintSaleResult;
  onClose: () => void;
}) {
  const t = useTranslations("hardware");
  const common = useTranslations("common");
  const is58 =
    result.receipt.template.paper_width === "58" || result.receipt.template.paper_width === "58mm";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[90vh] overflow-y-auto sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{t("receiptPreviewTitle")}</span>
            {result.receipt.is_duplicate ? (
              <Badge variant="warning" data-testid="duplicate-badge">
                {t("duplicateCopy")}
              </Badge>
            ) : null}
          </DialogTitle>
          <DialogDescription>
            {result.transport === "service"
              ? t("printedViaService", {
                  count: result.printed?.print_count ?? result.receipt.print_count,
                })
              : t("printedViaBrowser", {
                  count: result.printed?.print_count ?? result.receipt.print_count,
                })}
          </DialogDescription>
        </DialogHeader>

        <div
          className={cn(
            "print-area mx-auto overflow-x-auto rounded-md border bg-white p-3 font-mono text-xs leading-relaxed text-black",
            is58 ? "max-w-[260px]" : "max-w-[380px]",
          )}
          data-testid="receipt-preview"
        >
          <pre className="whitespace-pre">{result.previewText}</pre>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <PrinterIcon className="size-4" />
            {t("browserPrint")}
          </Button>
          <Button type="button" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
