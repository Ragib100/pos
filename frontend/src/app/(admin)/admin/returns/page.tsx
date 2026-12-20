import { Suspense } from "react";

import { AdminReturnsPage } from "@/components/sales/admin-returns-page";

/** PG-56 · Returns (`/admin/returns`, F2-09). */
export default function Page() {
  return (
    <Suspense>
      <AdminReturnsPage />
    </Suspense>
  );
}
