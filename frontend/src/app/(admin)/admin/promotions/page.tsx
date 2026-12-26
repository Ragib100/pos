import { Suspense } from "react";

import { PromotionsPage } from "@/components/promotions/promotions-page";

/** PG-64 · Promotions (`/admin/promotions`, F2-11). */
export default function Page() {
  return (
    <Suspense>
      <PromotionsPage />
    </Suspense>
  );
}
