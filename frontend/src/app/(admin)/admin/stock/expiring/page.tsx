import { Suspense } from "react";

import { ExpiringStockPage } from "@/components/inventory/expiring-stock-page";

/** PG-32 · Expiring and expired stock (`/admin/stock/expiring`, F2-13). */
export default function AdminExpiringStockPage() {
  return (
    <Suspense>
      <ExpiringStockPage />
    </Suspense>
  );
}
