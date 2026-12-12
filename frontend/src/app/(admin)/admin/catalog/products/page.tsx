import type { Metadata } from "next";
import { Suspense } from "react";

import { ProductsPage } from "@/components/catalog/products-page";

export const metadata: Metadata = { title: "Products" };

/** PG-22 Products (F2-02). Filters are in the URL, so the page renders under Suspense. */
export default function Page() {
  return (
    <Suspense>
      <ProductsPage />
    </Suspense>
  );
}
