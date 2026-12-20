import { Suspense } from "react";

import { PurchaseOrdersPage } from "@/components/purchasing/purchase-orders-page";

/** PG-59 · Purchase orders (`/admin/purchase-orders`, F2-10). */
export default function Page() {
  return (
    <Suspense>
      <PurchaseOrdersPage />
    </Suspense>
  );
}
