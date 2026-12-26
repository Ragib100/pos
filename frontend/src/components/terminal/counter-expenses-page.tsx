"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCircle2Icon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import {
  expenseCategoryLabel,
  expenseKeys,
  findCashMethod,
  sumExpenses,
  toDrawerExpenseBody,
  validateDrawerExpense,
  type ExpenseOut,
} from "@/lib/expenses/expenses";
import { useNumberFormat } from "@/lib/number-format";
import { meQueryKey, useMe } from "@/lib/session/me";
import { todayInTimeZone } from "@/lib/terminal/pos-cart";

/**
 * PG-68 · Expense from the drawer (`/pos/expenses`, F1-12):
 * Quick cashier form to record a cash expense paid out of the open shift's drawer
 * (`expenses.create` with `from_drawer=true`), counted in the shift's expected cash.
 */
export function CounterExpensesPage() {
  const t = useTranslations("counterExpenses");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const branchId = me?.context?.branch?.id ?? "";
  const shiftId = me?.context?.open_shift_id ?? null;
  const today = todayInTimeZone(me?.context?.shop.timezone);

  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [lastSaved, setLastSaved] = useState<ExpenseOut | null>(null);

  const categoriesQuery = useQuery({
    queryKey: expenseKeys.categories,
    queryFn: () => call(api.GET("/api/v1/expense-categories")).then(results),
    staleTime: 60_000,
  });

  const methodsQuery = useQuery({
    queryKey: ["payment-methods", { is_active: true }],
    queryFn: () =>
      call(api.GET("/api/v1/payment-methods", { params: { query: { is_active: true } } })).then(
        results,
      ),
    staleTime: 60_000,
  });

  const cashMethod = useMemo(() => findCashMethod(methodsQuery.data ?? []), [methodsQuery.data]);

  const shiftExpensesQuery = useQuery({
    queryKey: expenseKeys.list({ branch_id: branchId, date_from: today, date_to: today }),
    queryFn: async () => {
      try {
        return await call(
          api.GET("/api/v1/expenses", {
            params: {
              query: {
                branch_id: branchId || undefined,
                date_from: today,
                date_to: today,
                limit: 50,
              },
            },
          }),
        );
      } catch {
        return { results: [], next: null };
      }
    },
    enabled: Boolean(shiftId && branchId),
    retry: false,
  });

  const shiftDrawerExpenses = useMemo(() => {
    const rows = shiftExpensesQuery.data?.results ?? [];
    return rows.filter((row) => row.from_drawer && row.shift_id === shiftId);
  }, [shiftExpensesQuery.data, shiftId]);

  const shiftDrawerTotal = useMemo(() => sumExpenses(shiftDrawerExpenses), [shiftDrawerExpenses]);

  const errors = useMemo(
    () =>
      validateDrawerExpense({
        hasOpenShift: Boolean(shiftId),
        branchId,
        paymentMethodId: cashMethod?.id,
        categoryId,
        amount,
      }),
    [shiftId, branchId, cashMethod?.id, categoryId, amount],
  );

  const saveExpense = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/expenses", {
          body: toDrawerExpenseBody({
            branchId,
            categoryId,
            amount: amount ?? "0.00",
            expenseDate: today,
            paymentMethodId: cashMethod?.id ?? "",
            note,
          }),
        }),
      ),
    onSuccess: async (saved) => {
      setLastSaved(saved);
      setAmount(null);
      setNote("");
      setTried(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: expenseKeys.all }),
        shiftId
          ? queryClient.invalidateQueries({ queryKey: ["shifts", shiftId] })
          : Promise.resolve(),
      ]);
    },
    onError: (err) => {
      if (isApiError(err) && err.code === "SHIFT_REQUIRED") {
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }
    },
  });

  const shiftRequiredError =
    saveExpense.isError &&
    isApiError(saveExpense.error) &&
    saveExpense.error.code === "SHIFT_REQUIRED";

  const categories = categoriesQuery.data ?? [];
  const methodsReady = !methodsQuery.isLoading && !methodsQuery.isError;
  const missingCashMethod = methodsReady && !cashMethod;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setTried(true);
    setLastSaved(null);
    if (Object.keys(errors).length > 0) return;
    saveExpense.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="touch">
            <Link href="/pos">
              <ArrowLeftIcon className="size-4" />
              {t("backToSales")}
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-bold">{t("title")}</h1>
            <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
          </div>
        </div>
        <Badge variant="default" data-testid="from-drawer-badge">
          <WalletIcon className="size-3.5" />
          {t("fromDrawerBadge")}
        </Badge>
      </div>

      {!shiftId ? (
        <Alert variant="warning" data-testid="expense-no-shift">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{t("noShift")}</span>
            <Button asChild size="sm">
              <Link href="/pos/shift/open">{t("openShift")}</Link>
            </Button>
          </div>
        </Alert>
      ) : null}

      {missingCashMethod ? (
        <Alert variant="destructive" data-testid="expense-no-cash-method">
          {t("noCashMethod")}
        </Alert>
      ) : null}

      {categoriesQuery.isError ? <ErrorAlert error={categoriesQuery.error} /> : null}
      {methodsQuery.isError ? <ErrorAlert error={methodsQuery.error} /> : null}
      {shiftRequiredError ? (
        <Alert variant="warning">{t("noShift")}</Alert>
      ) : saveExpense.isError ? (
        <ErrorAlert error={saveExpense.error} />
      ) : null}

      {lastSaved ? (
        <Alert variant="success" role="status" data-testid="expense-saved">
          <div className="flex items-center gap-2">
            <CheckCircle2Icon className="size-4 shrink-0" />
            <span>
              {t("savedMessage", {
                category: lastSaved.category.name,
                amount: format.money(lastSaved.amount),
              })}
            </span>
          </div>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t("formTitle")}</CardTitle>
          <CardDescription>{t("formHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate className="space-y-4" onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t("category")}
                required
                error={tried && errors.category ? t("categoryRequired") : undefined}
              >
                {(control) => (
                  <NativeSelect
                    {...control}
                    value={categoryId}
                    onChange={(event) => setCategoryId(event.target.value)}
                    disabled={!shiftId || categoriesQuery.isLoading}
                  >
                    <option value="">{t("chooseCategory")}</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {expenseCategoryLabel(cat, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>

              <Field
                label={t("amount")}
                required
                error={tried && errors.amount ? t("amountPositive") : undefined}
              >
                {(control) => (
                  <MoneyInput
                    {...control}
                    value={amount}
                    onValueChange={setAmount}
                    disabled={!shiftId}
                    placeholder="0.00"
                  />
                )}
              </Field>
            </div>

            <Field label={t("note")} description={t("noteHint")}>
              {(control) => (
                <Input
                  {...control}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  disabled={!shiftId}
                  placeholder={t("notePlaceholder")}
                />
              )}
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
              <span>
                {t("drawerPaymentLine", {
                  method: cashMethod
                    ? locale === "bn" && cashMethod.name_bn
                      ? cashMethod.name_bn
                      : cashMethod.name
                    : t("cashFallback"),
                  date: today,
                })}
              </span>
              <span className="font-medium text-foreground">{t("expectedCashNote")}</span>
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                size="touch"
                disabled={!shiftId || missingCashMethod || saveExpense.isPending}
                data-testid="save-expense-btn"
              >
                {saveExpense.isPending ? t("saving") : t("save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {shiftId ? (
        <Card data-testid="shift-expenses-card">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-base">{t("shiftExpensesTitle")}</CardTitle>
              <CardDescription>{t("shiftExpensesHint")}</CardDescription>
            </div>
            <div className="tabular text-base font-bold" data-testid="shift-expenses-total">
              {format.money(shiftDrawerTotal)}
            </div>
          </CardHeader>
          <CardContent>
            {shiftExpensesQuery.isLoading ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{common("loading")}</p>
            ) : shiftDrawerExpenses.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {t("noShiftExpenses")}
              </p>
            ) : (
              <ul className="divide-y" data-testid="shift-expenses-list">
                {shiftDrawerExpenses.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">{row.category.name}</div>
                      {row.note ? (
                        <div className="truncate text-xs text-muted-foreground">{row.note}</div>
                      ) : null}
                    </div>
                    <div className="shrink-0 tabular font-semibold">{format.money(row.amount)}</div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
