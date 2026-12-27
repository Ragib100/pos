import { Suspense } from "react";

import { TopProductsPage } from "@/components/reports/top-products-page";

/** PG-70 · Best and worst sellers (`/admin/reports/top-products`, F2-12). */
export default function AdminTopProductsPage() {
  return (
    <Suspense>
      <TopProductsPage />
    </Suspense>
  );
}
