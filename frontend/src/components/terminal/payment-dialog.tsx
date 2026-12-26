"use client";

import { useMutation } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import {
  ApprovalCancelled,
  ApprovalDialog,
  isApprovalCancelled,
  useApproval,
} from "@/components/approvals/approval-dialog";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { MONEY_PLACES, toAsciiDigits } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import {
  isCreditOverLimit,
  lookupGiftCard,
  loyaltyPointsWorth,
  maxRedeemablePoints,
  type GiftCardLookup,
} from "@/lib/terminal/customers";
import { couponReasonKey } from "@/lib/terminal/offers";
import {
  addMoney,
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

type GiftCardCheckState =
  | { status: "loading" }
  | { status: "ok"; data: GiftCardLookup }
  | { status: "error"; error: unknown };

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
    giftCardCode: "",
    points: "",
  };
}

function capToAvailable(balance: string, remaining: string, currentLineAmount: string): string {
  const budget = addMoney(remaining, currentLineAmount || "0.00");
  if (!isPositiveDecimal(budget, MONEY_PLACES)) return balance;
  return compareMoney(balance, budget) <= 0 ? balance : budget;
}

/**
 * Pay dialog (PG-40): single or split payments across cash (with tendered & change), card/MFS
 * (required transaction_ref + confirmed tick, D-042), gift cards, loyalty points, store credit,
 * and customer credit with manager approval on `CREDIT_LIMIT_EXCEEDED` (D-102).
 */
export function PaymentDialog({
  draft,
  grandTotal,
  enabledModules,
  pointValue = "1.00",
  onCompleted,
  onShiftRequired,
  onClose,
}: {
  draft: PosDraft;
  grandTotal: string;
  enabledModules?: Record<string, unknown>;
  pointValue?: string;
  onCompleted: (sale: SaleOut) => void;
  onShiftRequired: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("posSale");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const customer = draft.customer ?? null;
  const methodsQuery = useActivePaymentMethods(true);
  const methods = useMemo(
    () =>
      counterPaymentMethods(methodsQuery.data ?? [], {
        hasCustomer: Boolean(customer),
        enabledModules,
        includeGiftCard: true,
      }),
    [methodsQuery.data, customer, enabledModules],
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
  const [giftCardChecks, setGiftCardChecks] = useState<Record<string, GiftCardCheckState>>({});

  const lines = useMemo(() => {
    if (customLines !== null) return customLines;
    if (!defaultMethod) return [];
    return [makePaymentLine("pay-1", defaultMethod.id, grandTotal)];
  }, [customLines, defaultMethod, grandTotal]);

  const summary = useMemo(
    () => summarizePayments(grandTotal, lines, methodsById),
    [grandTotal, lines, methodsById],
  );

  const discountApproval = useApproval("discount_over_limit");
  const creditWaiting = useRef<{
    resolve: (id: string) => void;
    reject: (error: Error) => void;
  } | null>(null);
  const [creditApprovalOpen, setCreditApprovalOpen] = useState(false);

  const complete = useMutation({
    mutationFn: async () => {
      const payments = toPaymentsIn(lines, methodsById);
      const execute = async (approvalId?: string) => {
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
      };

      try {
        return await discountApproval.run(execute);
      } catch (error) {
        if (!isApiError(error, "CREDIT_LIMIT_EXCEEDED") || !customer) throw error;
        const approvalId = await new Promise<string>((resolve, reject) => {
          creditWaiting.current = { resolve, reject };
          setCreditApprovalOpen(true);
        });
        return execute(approvalId);
      }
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
    setGiftCardChecks((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    complete.reset();
  };

  const checkGiftCard = async (lineId: string, rawCode: string) => {
    const code = toAsciiDigits(rawCode).trim().toUpperCase();
    if (!code) return;
    setGiftCardChecks((prev) => ({ ...prev, [lineId]: { status: "loading" } }));
    try {
      const data = await lookupGiftCard(code);
      setGiftCardChecks((prev) => ({ ...prev, [lineId]: { status: "ok", data } }));
    } catch (error) {
      setGiftCardChecks((prev) => ({ ...prev, [lineId]: { status: "error", error } }));
    }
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

  const giftCardStatusText = (status: string) => {
    if (status === "active") return t("giftCardStatus_active");
    if (status === "expired") return t("giftCardStatus_expired");
    if (status === "cancelled") return t("giftCardStatus_cancelled");
    return status;
  };

  const errorMessage = () => {
    const err: unknown = complete.error;
    if (!complete.isError || isApprovalCancelled(err) || !isApiError(err)) return null;
    if (err.code === "SHIFT_REQUIRED") return t("errorShiftRequired");
    if (err.code === "OUT_OF_STOCK") return t("errorOutOfStock");
    if (err.code === "PAYMENT_NOT_COMPLETE") return t("errorPaymentIncomplete");
    if (err.code === "CONFLICT") return t("errorSaleConflict");
    if (err.code === "CREDIT_LIMIT_EXCEEDED") return t("errorCreditLimit");
    if (err.code === "COUPON_INVALID") {
      const code = typeof err.details?.reason_code === "string" ? err.details.reason_code : null;
      return t(couponReasonKey(code));
    }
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
                const isGiftCard = method?.code === "gift_card";
                const isLoyalty = method?.code === "loyalty";
                const isStoreCredit = method?.code === "store_credit";
                const isCredit = method?.code === "credit";
                const confirmId = `confirm-${line.id}`;
                const gcCheck = giftCardChecks[line.id];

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
                              onChange={(e) => {
                                updateLine(line.id, {
                                  methodId: e.target.value,
                                  tendered: "",
                                  transactionRef: "",
                                  confirmed: false,
                                  giftCardCode: "",
                                  points: "",
                                });
                                setGiftCardChecks((prev) => {
                                  if (!(line.id in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[line.id];
                                  return next;
                                });
                              }}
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

                    {isGiftCard ? (
                      <div className="space-y-2">
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <Field
                              label={t("giftCardCode")}
                              required
                              error={
                                tried && issues.includes("gift_card_required")
                                  ? t("giftCardCodeRequired")
                                  : undefined
                              }
                            >
                              {(props) => (
                                <Input
                                  {...props}
                                  maxLength={40}
                                  placeholder={t("giftCardPlaceholder")}
                                  value={line.giftCardCode ?? ""}
                                  onChange={(e) => {
                                    updateLine(line.id, { giftCardCode: e.target.value });
                                    setGiftCardChecks((prev) => {
                                      if (!(line.id in prev)) return prev;
                                      const next = { ...prev };
                                      delete next[line.id];
                                      return next;
                                    });
                                  }}
                                />
                              )}
                            </Field>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={
                              !(line.giftCardCode ?? "").trim() || gcCheck?.status === "loading"
                            }
                            onClick={() => void checkGiftCard(line.id, line.giftCardCode ?? "")}
                          >
                            {gcCheck?.status === "loading" ? common("loading") : t("giftCardCheck")}
                          </Button>
                        </div>
                        {gcCheck?.status === "ok" ? (
                          <div
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs"
                            data-testid={`gift-card-info-${index}`}
                          >
                            <div className="flex items-center gap-2">
                              <Badge
                                variant={
                                  gcCheck.data.status === "active" ? "success" : "destructive"
                                }
                              >
                                {giftCardStatusText(gcCheck.data.status)}
                              </Badge>
                              <span className="tabular font-medium">
                                {t("giftCardBalance", {
                                  amount: format.money(gcCheck.data.balance),
                                })}
                              </span>
                            </div>
                            {gcCheck.data.status === "active" &&
                            isPositiveDecimal(gcCheck.data.balance, MONEY_PLACES) ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  updateLine(line.id, {
                                    amount: capToAvailable(
                                      gcCheck.data.balance,
                                      summary.remaining,
                                      line.amount,
                                    ),
                                  })
                                }
                              >
                                {t("applyBalance")}
                              </Button>
                            ) : null}
                          </div>
                        ) : gcCheck?.status === "error" ? (
                          isApiError(gcCheck.error, "NOT_FOUND") ? (
                            <p className="text-xs text-destructive" role="alert">
                              {t("giftCardNotFound")}
                            </p>
                          ) : (
                            <ErrorAlert error={gcCheck.error} />
                          )
                        ) : null}
                      </div>
                    ) : null}

                    {isLoyalty && customer ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="tabular">
                            {t("loyaltyAvailable", {
                              points: format.number(customer.loyalty_points, 0),
                              worth: format.money(
                                loyaltyPointsWorth(customer.loyalty_points, pointValue),
                              ),
                            })}
                          </span>
                          {customer.loyalty_points > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                const budget = addMoney(summary.remaining, line.amount || "0.00");
                                const maxPts = maxRedeemablePoints(
                                  customer.loyalty_points,
                                  isPositiveDecimal(budget, MONEY_PLACES) ? budget : grandTotal,
                                  pointValue,
                                );
                                if (maxPts > 0) {
                                  updateLine(line.id, {
                                    points: String(maxPts),
                                    amount: loyaltyPointsWorth(maxPts, pointValue),
                                  });
                                }
                              }}
                            >
                              {t("useMaxPoints")}
                            </Button>
                          ) : null}
                        </div>
                        <Field
                          label={t("loyaltyPoints")}
                          required
                          error={
                            tried && issues.includes("points_positive")
                              ? t("loyaltyPointsRequired")
                              : undefined
                          }
                        >
                          {(props) => (
                            <Input
                              {...props}
                              inputMode="numeric"
                              value={line.points ?? ""}
                              onChange={(e) => {
                                const digits = toAsciiDigits(e.target.value).replace(/\D/g, "");
                                const pts = digits ? Number(digits) : 0;
                                updateLine(line.id, {
                                  points: digits,
                                  amount: pts > 0 ? loyaltyPointsWorth(pts, pointValue) : "",
                                });
                              }}
                            />
                          )}
                        </Field>
                        {Number(line.points || "0") > customer.loyalty_points ? (
                          <p className="text-xs text-destructive" role="alert">
                            {t("loyaltyPointsExceeded")}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {isStoreCredit && customer ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs">
                          <span className="tabular font-medium">
                            {t("storeCreditAvailable", {
                              amount: format.money(customer.store_credit_balance),
                            })}
                          </span>
                          {isPositiveDecimal(customer.store_credit_balance, MONEY_PLACES) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                updateLine(line.id, {
                                  amount: capToAvailable(
                                    customer.store_credit_balance,
                                    summary.remaining,
                                    line.amount,
                                  ),
                                })
                              }
                            >
                              {t("applyBalance")}
                            </Button>
                          ) : null}
                        </div>
                        {isPositiveDecimal(line.amount, MONEY_PLACES) &&
                        compareMoney(line.amount, customer.store_credit_balance) > 0 ? (
                          <p className="text-xs text-destructive" role="alert">
                            {t("storeCreditExceeded")}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {isCredit && customer ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 tabular text-xs">
                          <span>
                            {t("creditCurrentDue", {
                              amount: format.money(customer.due_balance),
                            })}
                          </span>
                          <span>
                            {t("creditLimitLabel", {
                              amount: format.money(customer.credit_limit),
                            })}
                          </span>
                        </div>
                        {isPositiveDecimal(line.amount, MONEY_PLACES) &&
                        isCreditOverLimit(customer, line.amount) ? (
                          <p
                            className="rounded-md bg-warning-soft px-2.5 py-1.5 text-xs font-medium text-warning-text"
                            role="status"
                          >
                            {t("creditOverLimitWarning")}
                          </p>
                        ) : null}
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
        {discountApproval.dialog}
        {creditApprovalOpen && customer ? (
          <ApprovalDialog
            action="credit_limit"
            entity={{ type: "customer", id: customer.id }}
            onApproved={(id) => {
              setCreditApprovalOpen(false);
              creditWaiting.current?.resolve(id);
              creditWaiting.current = null;
            }}
            onCancel={() => {
              setCreditApprovalOpen(false);
              creditWaiting.current?.reject(new ApprovalCancelled());
              creditWaiting.current = null;
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
