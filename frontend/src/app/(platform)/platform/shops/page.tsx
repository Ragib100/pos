import type { Metadata } from "next";
import { Suspense } from "react";

import { ShopsPage } from "@/components/platform/shops-page";

export const metadata: Metadata = { title: "Shops" };

/** PG-07 Shops (F2-01). Filters live in the URL, so the page renders inside Suspense. */
export default function Page() {
  return (
    <Suspense>
      <ShopsPage />
    </Suspense>
  );
}
