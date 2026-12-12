import type { Metadata } from "next";
import { Suspense } from "react";

import { AdjustmentsPage } from "@/components/inventory/adjustments-page";

export const metadata: Metadata = { title: "Stock adjustments" };

/** PG-29 Stock adjustments (F2-03). Filters are in the URL. */
export default function Page() {
  return (
    <Suspense>
      <AdjustmentsPage />
    </Suspense>
  );
}
