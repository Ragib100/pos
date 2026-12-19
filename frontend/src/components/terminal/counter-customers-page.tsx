"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { CustomerPicker } from "@/components/customers/customer-picker";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { MONEY_PLACES } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useNumberFormat } from "@/lib/number-format";
import { meQueryKey, useMe } from "@/lib/session/me";
import { customerKeys, type CustomerLookup } from "@/lib/terminal/customers";
import {
  compareMoney,
  counterPaymentMethods,
  formatScaled,
  isPositiveDecimal,
  parseScaled,
  type PaymentMethodOut,
} from "@/lib/terminal/pos-cart";
import { useActivePaymentMethods } from "@/lib/terminal/sales-api";

function methodDisplayName(method: PaymentMethodOut, locale: string): string {
  return locale === "bn" && method.name_bn ? method.name_bn : method.name;
}

/**
 * PG-54 · Customers at the counter (`/pos/customers`, F1-08):
 * Search or create a customer, inspect balances, and collect a due into the open shift.
 */
export function CounterCustomersPage() {
  const t = useTranslations("counterCustomers");
  const tSale = useTranslations("posSale");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const { data: me } = useMe();
  const shiftId = me?.context?.open_shift_id ?? null;
  const loyaltyOn = me?.context?.shop.enabled_modules?.loyalty === true;

  const [selected, setSelected] = useState<CustomerLookup | null>(null);
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [requestId, setRequestId] = useState(() => newClientRequestId());
  const [tried, setTried] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState<string | null>(null);

  const methodsQuery = useActivePaymentMethods(true);
  // D-102: due_collections.create accepts cash, card, or MFS only.
  const methods = useMemo(
    () => counterPaymentMethods(methodsQuery.data ?? []),
    [methodsQuery.data],
  );
  const activeMethodId =
    methodId || (methods.find((m) => m.code === "cash")?.id ?? methods[0]?.id ?? "");
  const activeMethod = useMemo(
    () => methods.find((m) => m.id === activeMethodId) ?? null,
    [methods, activeMethodId],
  );
  const needsRef = Boolean(activeMethod?.requires_reference);

  const selectCustomer = (customer: CustomerLookup) => {
    setSelected(customer);
    setAmount(isPositiveDecimal(customer.due_balance, MONEY_PLACES) ? customer.due_balance : "");
    setTransactionRef("");
    setRequestId(newClientRequestId());
    setTried(false);
    setReceiptMessage(null);
    collectDue.reset();
  };

  const collectDue = useMutation({
    mutationFn: () => {
      if (!selected || !activeMethodId) {
        throw new Error("Customer and payment method are required.");
      }
      const normalizedAmount = formatScaled(
        parseScaled(amount, MONEY_PLACES) ?? BigInt(0),
        MONEY_PLACES,
      );
      return call(
        api.POST("/api/v1/customers/{customer_id}/due-collections", {
          params: { path: { customer_id: selected.id } },
          body: {
            client_request_id: requestId,
            amount: normalizedAmount,
            payment_method_id: activeMethodId,
            ...(needsRef ? { transaction_ref: transactionRef.trim() } : {}),
          },
        }),
      );
    },
    onSuccess: async (result) => {
      setSelected((prev) => (prev ? { ...prev, due_balance: result.due_balance_after } : prev));
      setAmount(
        isPositiveDecimal(result.due_balance_after, MONEY_PLACES) ? result.due_balance_after : "",
      );
      setTransactionRef("");
      setRequestId(newClientRequestId());
      setTried(false);
      setReceiptMessage(
        t("dueCollected", {
          amount: format.money(result.amount),
          remaining: format.money(result.due_balance_after),
        }),
      );
      await queryClient.invalidateQueries({ queryKey: customerKeys.all });
    },
    onError: (error) => {
      if (isApiError(error, "SHIFT_REQUIRED")) {
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }
    },
  });

  const hasDue = Boolean(selected && isPositiveDecimal(selected.due_balance, MONEY_PLACES));
  const amountPositive = isPositiveDecimal(amount, MONEY_PLACES);
  const amountExceedsDue = Boolean(
    selected && amountPositive && compareMoney(amount, selected.due_balance) > 0,
  );
  const refMissing = needsRef && !transactionRef.trim();

  const submitCollection = () => {
    setTried(true);
    setReceiptMessage(null);
    if (!selected || !shiftId || !activeMethodId) return;
    if (!amountPositive || amountExceedsDue || refMissing || collectDue.isPending) return;
    collectDue.mutate();
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{t("pageTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("pageSubtitle")}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/pos">
            <ArrowLeftIcon className="size-4" />
            {t("backToPos")}
          </Link>
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("findCardTitle")}</CardTitle>
            <CardDescription>{t("findCardHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <CustomerPicker
              autoFocus
              allowCreate
              selectedId={selected?.id ?? null}
              onPick={selectCustomer}
            />
          </CardContent>
        </Card>

        <Card data-testid="selected-customer-card">
          <CardHeader>
            <CardTitle className="text-base">{t("detailCardTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!selected ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("selectPrompt")}</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold">{selected.name}</h2>
                      {selected.group ? <Badge>{selected.group.name}</Badge> : null}
                    </div>
                    <p className="font-mono text-sm text-muted-foreground">{selected.phone}</p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("dueBalance")}</dt>
                    <dd
                      data-testid="customer-due-balance"
                      className={
                        hasDue
                          ? "tabular text-base font-bold text-destructive"
                          : "tabular text-base font-bold"
                      }
                    >
                      {format.money(selected.due_balance)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("creditLimit")}</dt>
                    <dd className="tabular text-base font-semibold">
                      {format.money(selected.credit_limit)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("storeCredit")}</dt>
                    <dd className="tabular text-base font-semibold">
                      {format.money(selected.store_credit_balance)}
                    </dd>
                  </div>
                  {loyaltyOn ? (
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("loyaltyPoints")}</dt>
                      <dd className="tabular text-base font-semibold">
                        {format.number(selected.loyalty_points, 0)}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {receiptMessage ? (
                  <Alert role="status" data-testid="due-collected-alert">
                    <span className="flex items-center gap-2">
                      <CheckCircle2Icon className="size-4 shrink-0 text-success-text" />
                      {receiptMessage}
                    </span>
                  </Alert>
                ) : null}

                {!hasDue ? (
                  <p className="text-sm text-muted-foreground" data-testid="no-due-note">
                    {t("noDue")}
                  </p>
                ) : !shiftId ? (
                  <Alert variant="warning" className="space-y-2">
                    <p>{t("shiftRequiredForDue")}</p>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/pos/shift/open">{tSale("openShift")}</Link>
                    </Button>
                  </Alert>
                ) : methodsQuery.isError ? (
                  <ErrorAlert error={methodsQuery.error} onRetry={() => methodsQuery.refetch()} />
                ) : methodsQuery.isPending ? (
                  <p className="text-sm text-muted-foreground">{common("loading")}</p>
                ) : (
                  <form
                    noValidate
                    className="space-y-3 border-t pt-3"
                    data-testid="collect-due-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitCollection();
                    }}
                  >
                    <h3 className="text-sm font-semibold">{t("collectDueTitle")}</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label={t("collectAmount")}
                        required
                        error={
                          tried && !amountPositive
                            ? tSale("paymentAmountPositive")
                            : tried && amountExceedsDue
                              ? t("amountExceedsDue", {
                                  due: format.money(selected.due_balance),
                                })
                              : undefined
                        }
                      >
                        {(props) => (
                          <MoneyInput
                            {...props}
                            value={amount || null}
                            onValueChange={(v) => {
                              setAmount(v ?? "");
                              collectDue.reset();
                            }}
                          />
                        )}
                      </Field>
                      <Field label={tSale("paymentMethod")} required>
                        {(props) => (
                          <NativeSelect
                            {...props}
                            value={activeMethodId}
                            onChange={(e) => {
                              setMethodId(e.target.value);
                              setTransactionRef("");
                              collectDue.reset();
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

                    {needsRef ? (
                      <Field
                        label={tSale("transactionRef")}
                        required
                        error={tried && refMissing ? tSale("transactionRefRequired") : undefined}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            maxLength={100}
                            placeholder={tSale("transactionRefPlaceholder")}
                            value={transactionRef}
                            onChange={(e) => {
                              setTransactionRef(e.target.value);
                              collectDue.reset();
                            }}
                          />
                        )}
                      </Field>
                    ) : null}

                    {collectDue.isError ? (
                      isApiError(collectDue.error, "SHIFT_REQUIRED") ? (
                        <Alert variant="destructive">{t("shiftRequiredForDue")}</Alert>
                      ) : (
                        <ErrorAlert error={collectDue.error} />
                      )
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setAmount(selected.due_balance)}
                      >
                        {t("fullDue")}
                      </Button>
                      <Button
                        type="submit"
                        size="touch"
                        disabled={collectDue.isPending}
                        data-testid="collect-due-submit"
                      >
                        {collectDue.isPending ? t("collecting") : t("collectDueSubmit")}
                      </Button>
                    </div>
                  </form>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
