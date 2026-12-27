import { MONEY_PLACES } from "@/lib/decimal";
import { addMoney, isPositiveDecimal } from "@/lib/terminal/pos-cart";
import type { components } from "@contracts/schema";

export type ExpenseCategoryOut = components["schemas"]["ExpenseCategoryOut"];
export type ExpenseCategoryIn = components["schemas"]["ExpenseCategoryIn"];
export type ExpenseIn = components["schemas"]["ExpenseIn"];
export type PatchedExpensePatch = components["schemas"]["PatchedExpensePatch"];
export type ExpenseOut = components["schemas"]["ExpenseOut"];
export type ExpenseOutCursorPage = components["schemas"]["ExpenseOutCursorPage"];
export type PaymentMethodOut = components["schemas"]["PaymentMethodOut"];

export const expenseKeys = {
  all: ["expenses"] as const,
  categories: ["expense-categories"] as const,
  detail: (id: string) => ["expenses", "detail", id] as const,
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

/** Finds the payment method matching a stored method code (case-insensitive). */
export function findMethodByCode(
  methods: readonly PaymentMethodOut[],
  code: string,
): PaymentMethodOut | null {
  const normalized = code.trim().toLowerCase();
  return methods.find((method) => method.code.trim().toLowerCase() === normalized) ?? null;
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

export type ExpenseListFilters = {
  branch_id?: string;
  expense_category_id?: string;
  date_from?: string;
  date_to?: string;
};

/** Maps PG-67 URL filters to `expenses.list` query parameters. */
export function expenseListQuery(
  filters: Record<"branch_id" | "expense_category_id" | "date_from" | "date_to", string>,
): ExpenseListFilters {
  return {
    branch_id: filters.branch_id || undefined,
    expense_category_id: filters.expense_category_id || undefined,
    date_from: filters.date_from || undefined,
    date_to: filters.date_to || undefined,
  };
}

export type AdminExpenseErrors = {
  branch?: "branchRequired";
  category?: "categoryRequired";
  amount?: "amountPositive";
  date?: "dateRequired";
  paymentMethod?: "paymentMethodRequired";
};

/** Validates inputs for the PG-67 create/edit expense dialog. */
export function validateAdminExpense(input: {
  branchId: string;
  categoryId: string;
  amount: string | null;
  expenseDate: string;
  paymentMethodId: string;
}): AdminExpenseErrors {
  const errors: AdminExpenseErrors = {};
  if (!input.branchId) errors.branch = "branchRequired";
  if (!input.categoryId) errors.category = "categoryRequired";
  if (!input.amount || !isPositiveDecimal(input.amount, MONEY_PLACES)) {
    errors.amount = "amountPositive";
  }
  if (!input.expenseDate) errors.date = "dateRequired";
  if (!input.paymentMethodId) errors.paymentMethod = "paymentMethodRequired";
  return errors;
}

/** Builds an `ExpenseIn` body for PG-67 back-office create/update. */
export function toAdminExpenseBody(input: {
  branchId: string;
  categoryId: string;
  amount: string;
  expenseDate: string;
  paymentMethodId: string;
  fromDrawer: boolean;
  note: string;
}): ExpenseIn {
  return {
    branch_id: input.branchId,
    expense_category_id: input.categoryId,
    amount: input.amount,
    expense_date: input.expenseDate,
    payment_method_id: input.paymentMethodId,
    from_drawer: input.fromDrawer,
    note: input.note.trim(),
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
