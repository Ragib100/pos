import { Suspense } from "react";

import { ExpensesPage } from "@/components/expenses/expenses-page";

/** PG-67 · Expenses (`/admin/expenses`, F2-12). */
export default function AdminExpensesPage() {
  return (
    <Suspense>
      <ExpensesPage />
    </Suspense>
  );
}
