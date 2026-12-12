"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { shiftKeys } from "@/lib/terminal/shift";
import { cn } from "@/lib/utils";

type Direction = "in" | "out";

/** PG-35 Cash in and out (FR-SH-02): amount and reason; cash out may need a manager. */
export function CashDialog({ shiftId, onClose }: { shiftId: string; onClose: () => void }) {
  const t = useTranslations("shift");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();
  const [direction, setDirection] = useState<Direction>("in");
  const [amount, setAmount] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const moves = useQuery({
    queryKey: shiftKeys.cashMoves(shiftId),
    queryFn: () =>
      call(
        api.GET("/api/v1/shifts/{shift_id}/cash-movements", {
          params: { path: { shift_id: shiftId } },
        }),
      ),
  });
  const approval = useApproval("cash_out", { type: "shift", id: shiftId });
  const save = useMutation({
    mutationFn: () =>
      approval.run((approvalId) =>
        call(
          api.POST("/api/v1/shifts/{shift_id}/cash-movements", {
            params: { path: { shift_id: shiftId } },
            body: {
              direction,
              amount: amount ?? "0",
              reason: reason.trim(),
              approval_id: approvalId ?? null,
            },
          }),
        ),
      ),
    onSuccess: async () => {
      setAmount(null);
      setReason("");
      setTried(false);
      await queryClient.invalidateQueries({ queryKey: ["shifts", shiftId] });
    },
  });
  const amountError = tried && !(Number(amount ?? 0) > 0) ? t("amountPositive") : undefined;
  const reasonError = tried && !reason.trim() ? t("reasonRequired") : undefined;
  const quickReasons =
    direction === "in"
      ? [t("reasonChange"), t("reasonFloat")]
      : [t("reasonBank"), t("reasonOwner"), t("reasonChange")];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("cashTitle")}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (Number(amount ?? 0) > 0 && reason.trim()) save.mutate();
          }}
        >
          <div role="radiogroup" aria-label={t("direction")} className="grid grid-cols-2 gap-2">
            {(["in", "out"] as Direction[]).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={direction === value}
                onClick={() => {
                  setDirection(value);
                  save.reset();
                }}
                className={cn(
                  "h-touch rounded-lg border text-base font-semibold",
                  direction === value
                    ? value === "in"
                      ? "border-success-border bg-success-soft text-success-text"
                      : "border-destructive-border bg-destructive-soft text-destructive-text"
                    : "hover:bg-muted",
                )}
              >
                {t(value === "in" ? "cashIn" : "cashOut")}
              </button>
            ))}
          </div>
          <Field label={t("amount")} required error={amountError}>
            {(props) => (
              <MoneyInput
                {...props}
                autoFocus
                className="h-12 text-xl"
                value={amount}
                onValueChange={setAmount}
              />
            )}
          </Field>
          <Field label={t("reason")} required error={reasonError}>
            {(props) => (
              <Input
                {...props}
                value={reason}
                maxLength={200}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            {quickReasons.map((text) => (
              <Button
                key={text}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReason(text)}
              >
                {text}
              </Button>
            ))}
          </div>
          {save.isError && !isApprovalCancelled(save.error) ? (
            <ErrorAlert error={save.error} />
          ) : null}
          {save.isSuccess ? <Alert>{t("cashSaved")}</Alert> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("close")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {t(direction === "in" ? "saveCashIn" : "saveCashOut")}
            </Button>
          </DialogFooter>
        </form>
        <section aria-labelledby="cash-recent" className="mt-2 space-y-2">
          <h3 id="cash-recent" className="text-sm font-semibold">
            {t("recent")}
          </h3>
          {moves.isError ? (
            <ErrorAlert error={moves.error} onRetry={() => moves.refetch()} />
          ) : null}
          {moves.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noCashMoves")}</p>
          ) : null}
          <ul className="divide-y rounded-md border text-sm" data-testid="cash-moves">
            {(moves.data ?? []).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span>
                  <span className="text-muted-foreground">
                    {dates.dateTime(new Date(m.created_at), { timeStyle: "short" })}
                  </span>{" "}
                  {m.reason}
                </span>
                <span
                  className={cn(
                    "tabular font-semibold",
                    m.direction === "out" ? "text-destructive" : "text-success-text",
                  )}
                >
                  {m.direction === "out" ? "−" : "+"}
                  {format.money(m.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {approval.dialog}
      </DialogContent>
    </Dialog>
  );
}
