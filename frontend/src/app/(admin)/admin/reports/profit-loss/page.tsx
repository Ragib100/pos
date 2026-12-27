import { Suspense } from "react";

import { ProfitLossPage } from "@/components/reports/profit-loss-page";

/** PG-71 · Profit and loss (`/admin/reports/profit-loss`, F2-12). */
export default function AdminProfitLossPage() {
  return (
    <Suspense>
      <ProfitLossPage />
    </Suspense>
  );
}
