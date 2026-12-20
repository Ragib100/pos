import { Suspense } from "react";

import { SuppliersPage } from "@/components/purchasing/suppliers-page";

/** PG-57 · Suppliers (`/admin/suppliers`, F2-10). */
export default function Page() {
  return (
    <Suspense>
      <SuppliersPage />
    </Suspense>
  );
}
