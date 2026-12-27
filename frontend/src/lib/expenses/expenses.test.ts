import { describe, expect, it } from "vitest";

import {
  expenseCategoryLabel,
  expenseListQuery,
  findCashMethod,
  findMethodByCode,
  sumExpenses,
  toAdminExpenseBody,
  toDrawerExpenseBody,
  validateAdminExpense,
  validateDrawerExpense,
} from "./expenses";

describe("expenses helpers", () => {
  it("picks Bangla category name in bn locale with English fallback", () => {
    const cat = { name: "Tea & Snacks", name_bn: "চা ও নাস্তা" };
    expect(expenseCategoryLabel(cat, "bn")).toBe("চা ও নাস্তা");
    expect(expenseCategoryLabel(cat, "en")).toBe("Tea & Snacks");
    expect(expenseCategoryLabel({ name: "Rent", name_bn: "" }, "bn")).toBe("Rent");
  });

  it("finds active cash and code-matched payment methods", () => {
    const methods = [
      {
        id: "pm-bkash",
        code: "bkash",
        name: "bKash",
        name_bn: "বিকাশ",
        requires_reference: true,
        is_active: true,
      },
      {
        id: "pm-cash-old",
        code: "cash",
        name: "Cash (inactive)",
        name_bn: "",
        requires_reference: false,
        is_active: false,
      },
      {
        id: "pm-cash",
        code: "CASH",
        name: "Cash",
        name_bn: "নগদ",
        requires_reference: false,
        is_active: true,
      },
    ];
    expect(findCashMethod(methods)?.id).toBe("pm-cash");
    expect(findCashMethod(methods.slice(0, 2))).toBeNull();
    expect(findMethodByCode(methods, "BKASH")?.id).toBe("pm-bkash");
  });

  it("validates drawer expense fields", () => {
    expect(
      validateDrawerExpense({
        hasOpenShift: false,
        branchId: null,
        paymentMethodId: null,
        categoryId: "",
        amount: "0.00",
      }),
    ).toEqual({
      shift: "noShift",
      cashMethod: "noCashMethod",
      category: "categoryRequired",
      amount: "amountPositive",
    });

    expect(
      validateDrawerExpense({
        hasOpenShift: true,
        branchId: "b1",
        paymentMethodId: "pm-cash",
        categoryId: "cat-1",
        amount: "150.50",
      }),
    ).toEqual({});
  });

  it("maps PG-67 list filters and validates admin expense form", () => {
    expect(
      expenseListQuery({
        branch_id: "b1",
        expense_category_id: "",
        date_from: "2026-12-01",
        date_to: "2026-12-28",
      }),
    ).toEqual({
      branch_id: "b1",
      expense_category_id: undefined,
      date_from: "2026-12-01",
      date_to: "2026-12-28",
    });

    expect(
      validateAdminExpense({
        branchId: "",
        categoryId: "",
        amount: null,
        expenseDate: "",
        paymentMethodId: "",
      }),
    ).toEqual({
      branch: "branchRequired",
      category: "categoryRequired",
      amount: "amountPositive",
      date: "dateRequired",
      paymentMethod: "paymentMethodRequired",
    });

    expect(
      toAdminExpenseBody({
        branchId: "b1",
        categoryId: "cat-1",
        amount: "500.00",
        expenseDate: "2026-12-20",
        paymentMethodId: "pm-bkash",
        fromDrawer: false,
        note: "  Electricity bill ",
      }),
    ).toEqual({
      branch_id: "b1",
      expense_category_id: "cat-1",
      amount: "500.00",
      expense_date: "2026-12-20",
      payment_method_id: "pm-bkash",
      from_drawer: false,
      note: "Electricity bill",
    });
  });

  it("builds a from_drawer ExpenseIn body and sums amounts accurately", () => {
    expect(
      toDrawerExpenseBody({
        branchId: "b1",
        categoryId: "cat-1",
        amount: "120.50",
        expenseDate: "2026-12-26",
        paymentMethodId: "pm-cash",
        note: "  Tea for staff  ",
      }),
    ).toEqual({
      branch_id: "b1",
      expense_category_id: "cat-1",
      amount: "120.50",
      expense_date: "2026-12-26",
      payment_method_id: "pm-cash",
      from_drawer: true,
      note: "Tea for staff",
    });

    expect(
      toDrawerExpenseBody({
        branchId: "b1",
        categoryId: "cat-1",
        amount: "50.00",
        expenseDate: "2026-12-26",
        paymentMethodId: "pm-cash",
        note: "   ",
      }),
    ).toEqual({
      branch_id: "b1",
      expense_category_id: "cat-1",
      amount: "50.00",
      expense_date: "2026-12-26",
      payment_method_id: "pm-cash",
      from_drawer: true,
    });

    expect(sumExpenses([{ amount: "120.50" }, { amount: "79.55" }])).toBe("200.05");
  });
});
