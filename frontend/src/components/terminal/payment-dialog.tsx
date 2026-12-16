"use client";

import { useMutation } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { MONEY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import {
  compareMoney,
  counterPaymentMethods,
  isPositiveDecimal,
  summarizePayments,
  toPaymentsIn,
  toSaleCompleteBody,
  toSaleCreateBody,
  toSaleUpdateBody,
  type PaymentLineDraft,
  type PaymentMethodOut,
  type PosDraft,
  type SaleOut,
} from "@/lib/terminal/pos-cart";
import { useActivePaymentMethods } from "@/lib/terminal/sales-api";
import { cn } from "@/lib/utils";

function methodDisplayName(method: PaymentMethodOut, locale: string): string {
  return locale === "bn" && method.name_bn ? method.name_bn : method.name;
}

function makePaymentLine(id: string, methodId: string, amount: string): PaymentLineDraft {
  return {
    id,
    methodId,
    amount,
    tendered: "",
    transactionRef: "",
    confirmed: false,
  };
}

/**
 * Pay dialog (PG-40): single or split payments across cash (with tendered & change) and
 * card/MFS (required transaction_ref + confirmed tick, D-042). No pending state at the counter.
 */
export function PaymentDialog({
  draft,
  grandTotal,
  onCompleted,
  onShiftRequired,
  onClose,
}: {
  draft: PosDraft;
  grandTotal: string;
  onCompleted: (sale: SaleOut) => void;
  onShiftRequired: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const methodsQuery = useActivePaymentMethods(true);
  const methods = useMemo(
    () => counterPaymentMethods(methodsQuery.data ?? []),
    [methodsQuery.data],
  );
  const methodsById = useMemo(
    () => new Map(methods.map((method) => [method.id, method])),
    [methods],
  );

  const defaultMethod = useMemo(
    () => methods.find((m) => m.code === "cash") ?? methods[0] ?? null,
    [methods],
  );

  const [customLines, setCustomLines] = useState<PaymentLineDraft[] | null>(null);
  const [nextSeq, setNextSeq] = useState(2);
  const [tried, setTried] = useState(false);

  const lines = useMemo(() => {
    if (customLines !== null) return customLines;
    if (!defaultMethod) return [];
    return [makePaymentLine("pay-1", defaultMethod.id, grandTotal)];
  }, [customLines, defaultMethod, grandTotal]);

  const summary = useMemo(
    () => summarizePayments(grandTotal, lines, methodsById),
    [grandTotal, lines, methodsById],
  );

  const approval = useApproval("discount_over_limit");

  const complete = useMutation({
    mutationFn: () => {
      const payments = toPaymentsIn(lines, methodsById);
      return approval.run(async (approvalId) => {
        if (draft.heldSaleId) {
          if (draft.heldDirty) {
            await call(
              api.PUT("/api/v1/sales/{sale_id}", {
                params: { path: { sale_id: draft.heldSaleId } },
                body: toSaleUpdateBody(draft, approvalId),
              }),
            );
          }
          return call(
            api.POST("/api/v1/sales/{sale_id}/complete", {
              params: { path: { sale_id: draft.heldSaleId } },
              body: toSaleCompleteBody(payments, approvalId),
            }),
          );
        }
        return call(
          api.POST("/api/v1/sales", {
            body: toSaleCreateBody(draft, "completed", { payments, approvalId }),
          }),
        );
      });
    },
    onSuccess: (sale) => onCompleted(sale),
    onError: (error) => {
      if (isApiError(error, "SHIFT_REQUIRED")) onShiftRequired();
    },
  });

  const submit = () => {
    setTried(true);
    if (!summary.canSubmit || complete.isPending) return;
    complete.mutate();
  };

  useShortcut("Escape", onClose, { description: common("close"), layer: "dialog" });
  useShortcut("Ctrl+Enter", submit, {
    description: t("completeSale"),
    layer: "dialog",
    allowInInputs: true,
    enabled: !complete.isPending,
  });

  const updateLine = (id: string, patch: Partial<PaymentLineDraft>) => {
    setCustomLines(lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));
    complete.reset();
  };

  const removeLine = (id: string) => {
    setCustomLines(lines.filter((line) => line.id !== id));
    complete.reset();
  };

  const addSplitLine = () => {
    if (methods.length === 0) return;
    const usedIds = new Set(lines.map((l) => l.methodId));
    const nextMethod = methods.find((m) => !usedIds.has(m.id)) ?? methods[0];
    const remainingPositive = compareMoney(summary.remaining, "0.00") > 0;
    const amount = remainingPositive ? summary.remaining : "";
    setCustomLines([...lines, makePaymentLine(`pay-${nextSeq}`, nextMethod.id, amount)]);
    setNextSeq((n) => n + 1);
    complete.reset();
  };

  const remainingCompare = compareMoney(summary.remaining, "0.00");

  const errorMessage = () => {
    if (!complete.isError || isApprovalCancelled(complete.error)) return null;
    if (isApiError(complete.error, "SHIFT_REQUIRED")) return t("errorShiftRequired");
    if (isApiError(complete.error, "OUT_OF_STOCK")) return t("errorOutOfStock");
    if (isApiError(complete.error, "PAYMENT_NOT_COMPLETE")) return t("errorPaymentIncomplete");
    if (isApiError(complete.error, "CONFLICT")) return t("errorSaleConflict");
    return null;
  };
  const mappedError = errorMessage();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>{t("payTitle")}</DialogTitle>
          <DialogDescription>
            {t("paySubtitle", { total: format.money(grandTotal) })}
          </DialogDescription>
        </DialogHeader>

        {methodsQuery.isError ? (
          <ErrorAlert error={methodsQuery.error} onRetry={() => methodsQuery.refetch()} />
        ) : methodsQuery.isPending ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : methods.length === 0 ? (
          <Alert variant="destructive">{t("noPaymentMethods")}</Alert>
        ) : (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-center">
              <div>
                <p className="text-xs text-muted-foreground">{t("grandTotal")}</p>
                <p className="tabular text-lg font-bold" data-testid="pay-grand-total">
                  {format.money(grandTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("paidTotal")}</p>
                <p className="tabular text-lg font-bold" data-testid="pay-paid-total">
                  {format.money(summary.paidTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  {remainingCompare < 0 ? t("overpaid") : t("remaining")}
                </p>
                <p
                  data-testid="pay-remaining"
                  className={cn(
                    "tabular text-lg font-bold",
                    remainingCompare === 0 ? "text-success-text" : "text-destructive",
                  )}
                >
                  {format.money(summary.remaining)}
                </p>
              </div>
            </div>

            <div className="space-y-3" data-testid="payment-lines">
              {lines.map((line, index) => {
                const method = methodsById.get(line.methodId);
                const issues = summary.lineIssues[line.id] ?? [];
                const isCash = method?.code === "cash";
                const needsRef = Boolean(method?.requires_reference);
                const confirmId = `confirm-${line.id}`;

                return (
                  <div
                    key={line.id}
                    className="space-y-3 rounded-lg border p-3"
                    data-testid={`payment-line-${index}`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <Field label={t("paymentMethod")}>
                          {(props) => (
                            <NativeSelect
                              {...props}
                              value={line.methodId}
                              onChange={(e) =>
                                updateLine(line.id, {
                                  methodId: e.target.value,
                                  tendered: "",
                                  transactionRef: "",
                                  confirmed: false,
                                })
                              }
                            >
                              {methods.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {methodDisplayName(m, locale)}
                                </option>
                              ))}
                            </NativeSelect>
                          )}
                        </Field>
                      </div>
                      <div className="flex-1">
                        <Field
                          label={t("paymentAmount")}
                          required
                          error={
                            tried && issues.includes("amount_positive")
                              ? t("paymentAmountPositive")
                              : undefined
                          }
                        >
                          {(props) => (
                            <MoneyInput
                              {...props}
                              autoFocus={index === 0 && !isCash}
                              value={line.amount || null}
                              onValueChange={(v) => updateLine(line.id, { amount: v ?? "" })}
                            />
                          )}
                        </Field>
                      </div>
                      {lines.length > 1 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="mt-6 shrink-0"
                          aria-label={t("removePayment")}
                          onClick={() => removeLine(line.id)}
                        >
                          <Trash2Icon className="size-4" />
                        </Button>
                      ) : null}
                    </div>

                    {isCash ? (
                      <div className="space-y-2">
                        <Field
                          label={t("cashTendered")}
                          description={t("cashTenderedHint")}
                          error={
                            tried && issues.includes("tendered_short")
                              ? t("cashTenderedShort")
                              : undefined
                          }
                        >
                          {(props) => (
                            <MoneyInput
                              {...props}
                              autoFocus={index === 0}
                              value={line.tendered || null}
                              onValueChange={(v) => updateLine(line.id, { tendered: v ?? "" })}
                            />
                          )}
                        </Field>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => updateLine(line.id, { tendered: line.amount })}
                          >
                            {t("exactCash")}
                          </Button>
                          {["100.00", "500.00", "1000.00", "2000.00"].map((note) => (
                            <Button
                              key={note}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => updateLine(line.id, { tendered: note })}
                            >
                              {format.money(note)}
                            </Button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {needsRef ? (
                      <div className="space-y-2.5">
                        <Field
                          label={t("transactionRef")}
                          required
                          error={
                            tried && issues.includes("reference_required")
                              ? t("transactionRefRequired")
                              : undefined
                          }
                        >
                          {(props) => (
                            <Input
                              {...props}
                              maxLength={100}
                              placeholder={t("transactionRefPlaceholder")}
                              value={line.transactionRef}
                              onChange={(e) =>
                                updateLine(line.id, { transactionRef: e.target.value })
                              }
                            />
                          )}
                        </Field>
                        <div className="space-y-1">
                          <div className="flex items-start gap-2.5">
                            <Checkbox
                              id={confirmId}
                              checked={line.confirmed}
                              onCheckedChange={(checked) =>
                                updateLine(line.id, { confirmed: checked === true })
                              }
                            />
                            <label htmlFor={confirmId} className="cursor-pointer text-sm leading-5">
                              {t("paymentConfirmedLabel")}
                            </label>
                          </div>
                          {tried && issues.includes("confirm_required") ? (
                            <p className="text-xs text-destructive" role="alert">
                              {t("paymentConfirmRequired")}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="outline" size="sm" onClick={addSplitLine}>
                <PlusIcon className="size-4" />
                {t("addSplitPayment")}
              </Button>
              {isPositiveDecimal(summary.changeGiven, MONEY_PLACES) ? (
                <div
                  className="rounded-md bg-success-soft px-3 py-1.5 text-sm font-semibold text-success-text"
                  data-testid="pay-change"
                >
                  {t("changeToGive", { amount: format.money(summary.changeGiven) })}
                </div>
              ) : null}
            </div>

            {tried && remainingCompare !== 0 ? (
              <Alert variant="destructive">
                {remainingCompare > 0
                  ? t("remainingBalanceError", { amount: format.money(summary.remaining) })
                  : t("overpaidError")}
              </Alert>
            ) : null}

            {mappedError ? (
              <Alert variant="destructive">{mappedError}</Alert>
            ) : complete.isError && !isApprovalCancelled(complete.error) ? (
              <ErrorAlert error={complete.error} />
            ) : null}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {common("cancel")}
              </Button>
              <Button
                type="submit"
                size="touch"
                disabled={complete.isPending}
                data-testid="complete-sale-btn"
              >
                {complete.isPending ? t("completing") : t("completeSale")}
              </Button>
            </DialogFooter>
          </form>
        )}
        {approval.dialog}
      </DialogContent>
    </Dialog>
  );
}
