import { Suspense } from "react";

import { PurchaseReturnsPage } from "@/components/purchasing/purchase-returns-page";

/** PG-62 · Purchase returns (`/admin/purchase-returns`, F2-10). */
export default function Page() {
  return (
    <Suspense>
      <PurchaseReturnsPage />
    </Suspense>
  );
}
