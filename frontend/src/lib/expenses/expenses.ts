import { MONEY_PLACES } from "@/lib/decimal";
import { addMoney, isPositiveDecimal } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type ExpenseCategoryOut = components["schemas"]["ExpenseCategoryOut"];
export type ExpenseIn = components["schemas"]["ExpenseIn"];
export type ExpenseOut = components["schemas"]["ExpenseOut"];
export type ExpenseOutCursorPage = components["schemas"]["ExpenseOutCursorPage"];
export type PaymentMethodOut = components["schemas"]["PaymentMethodOut"];

export const expenseKeys = {
  all: ["expenses"] as const,
  categories: ["expense-categories"] as const,
  list: (filters?: Record<string, string | undefined>) =>
    ["expenses", "list", filters ?? {}] as const,
};

/** Returns the localized category name (Bangla when locale is `bn` and `name_bn` is set). */
export function expenseCategoryLabel(
  category: Pick<ExpenseCategoryOut, "name" | "name_bn">,
  locale: string,
): string {
  return locale === "bn" && category.name_bn ? category.name_bn : category.name;
}

/** Finds the active cash payment method required for `from_drawer` expenses (API.md 4.15). */
export function findCashMethod(methods: readonly PaymentMethodOut[]): PaymentMethodOut | null {
  return (
    methods.find((method) => method.is_active && method.code.trim().toLowerCase() === "cash") ??
    null
  );
}

export type DrawerExpenseErrors = {
  shift?: "noShift";
  cashMethod?: "noCashMethod";
  category?: "categoryRequired";
  amount?: "amountPositive";
};

/** Validates inputs for a PG-68 drawer expense before calling `expenses.create`. */
export function validateDrawerExpense(input: {
  hasOpenShift: boolean;
  branchId: string | null | undefined;
  paymentMethodId: string | null | undefined;
  categoryId: string;
  amount: string | null;
}): DrawerExpenseErrors {
  const errors: DrawerExpenseErrors = {};
  if (!input.hasOpenShift || !input.branchId) {
    errors.shift = "noShift";
  }
  if (!input.paymentMethodId) {
    errors.cashMethod = "noCashMethod";
  }
  if (!input.categoryId) {
    errors.category = "categoryRequired";
  }
  if (!input.amount || !isPositiveDecimal(input.amount, MONEY_PLACES)) {
    errors.amount = "amountPositive";
  }
  return errors;
}

/** Builds the `expenses.create` body for a cash-drawer expense (PG-68, `from_drawer=true`). */
export function toDrawerExpenseBody(input: {
  branchId: string;
  categoryId: string;
  amount: string;
  expenseDate: string;
  paymentMethodId: string;
  note: string;
}): ExpenseIn {
  const note = input.note.trim();
  return {
    branch_id: input.branchId,
    expense_category_id: input.categoryId,
    amount: input.amount,
    expense_date: input.expenseDate,
    payment_method_id: input.paymentMethodId,
    from_drawer: true,
    ...(note ? { note } : {}),
  };
}

/** Sums expense amounts with exact decimal arithmetic. */
export function sumExpenses(items: readonly Pick<ExpenseOut, "amount">[]): string {
  let total = "0.00";
  for (const item of items) {
    total = addMoney(total, item.amount);
  }
  return total;
}
