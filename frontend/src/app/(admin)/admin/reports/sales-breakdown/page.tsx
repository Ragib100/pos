import { Suspense } from "react";

import { SalesBreakdownPage } from "@/components/reports/sales-breakdown-page";

/** PG-69 · Sales breakdown report (`/admin/reports/sales-breakdown`, F2-12). */
export default function AdminSalesBreakdownPage() {
  return (
    <Suspense>
      <SalesBreakdownPage />
    </Suspense>
  );
}
