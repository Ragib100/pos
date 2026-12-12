import type { Metadata } from "next";
import { Suspense } from "react";

import { StockLevelsPage } from "@/components/inventory/stock-levels-page";

export const metadata: Metadata = { title: "Stock" };

/** PG-26 Stock levels (F2-03). Filters are in the URL. */
export default function Page() {
  return (
    <Suspense>
      <StockLevelsPage />
    </Suspense>
  );
}
