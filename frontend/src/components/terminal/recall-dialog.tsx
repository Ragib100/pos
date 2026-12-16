"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorAlert } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import type { SaleOut, SaleSummaryOut } from "@/lib/terminal/pos-cart";
import { salesKeys, useHeldSales } from "@/lib/terminal/sales-api";

/** Lists held bills so the cashier can recall one into the cart or discard it (PG-40). */
export function RecallDialog({
  onRecall,
  onClose,
}: {
  onRecall: (sale: SaleOut) => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();
  const [mineOnly, setMineOnly] = useState(true);
  const [discardTarget, setDiscardTarget] = useState<SaleSummaryOut | null>(null);

  useShortcut("Escape", onClose, {
    description: common("close"),
    layer: "dialog",
    enabled: !discardTarget,
  });

  const held = useHeldSales(mineOnly);

  const loadHeld = useMutation({
    mutationFn: (saleId: string) =>
      call(api.GET("/api/v1/sales/{sale_id}", { params: { path: { sale_id: saleId } } })),
    onSuccess: (sale) => {
      onRecall(sale);
    },
  });

  const discard = useMutation({
    mutationFn: (saleId: string) =>
      call(api.DELETE("/api/v1/sales/{sale_id}", { params: { path: { sale_id: saleId } } })),
    onSuccess: async () => {
      setDiscardTarget(null);
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent closeLabel={common("close")} className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("recallTitle")}</DialogTitle>
            <DialogDescription>{t("recallHint")}</DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={mineOnly ? "default" : "outline"}
              onClick={() => setMineOnly(true)}
            >
              {t("myHeldBills")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={!mineOnly ? "default" : "outline"}
              onClick={() => setMineOnly(false)}
            >
              {t("branchHeldBills")}
            </Button>
          </div>

          {held.isError ? <ErrorAlert error={held.error} onRetry={() => held.refetch()} /> : null}
          {loadHeld.isError ? <ErrorAlert error={loadHeld.error} /> : null}

          {held.isPending ? (
            <p className="text-sm text-muted-foreground">{common("loading")}</p>
          ) : (held.data?.length ?? 0) === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("noHeldBills")}</p>
          ) : (
            <ul
              className="max-h-80 divide-y overflow-y-auto rounded-md border"
              data-testid="held-bills-list"
            >
              {(held.data ?? []).map((bill) => (
                <li
                  key={bill.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span className="tabular">{format.money(bill.grand_total)}</span>
                      <span className="text-xs font-normal text-muted-foreground">
                        {bill.cashier.name}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {bill.sold_at
                        ? dates.dateTime(new Date(bill.sold_at), {
                            dateStyle: "short",
                            timeStyle: "short",
                          })
                        : (bill.bill_no ?? bill.id.slice(0, 8))}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={loadHeld.isPending}
                      onClick={() => loadHeld.mutate(bill.id)}
                    >
                      {t("recallAction")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={t("discardHeld")}
                      onClick={() => setDiscardTarget(bill)}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(discardTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDiscardTarget(null);
            discard.reset();
          }
        }}
        title={t("discardHeldTitle")}
        description={
          discardTarget
            ? t("discardHeldConfirm", { total: format.money(discardTarget.grand_total) })
            : undefined
        }
        confirmLabel={t("discardHeld")}
        destructive
        pending={discard.isPending}
        error={discard.isError ? discard.error : undefined}
        onConfirm={() => {
          if (discardTarget) discard.mutate(discardTarget.id);
        }}
      />
    </>
  );
}
