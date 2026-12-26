import { Suspense } from "react";

import { CouponsPage } from "@/components/promotions/coupons-page";

/** PG-65 · Coupons (`/admin/coupons`, F2-11). */
export default function Page() {
  return (
    <Suspense>
      <CouponsPage />
    </Suspense>
  );
}
