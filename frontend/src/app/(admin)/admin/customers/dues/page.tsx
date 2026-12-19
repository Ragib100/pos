import { Suspense } from "react";

import { OverdueDuesPage } from "@/components/customers/overdue-dues-page";

/** PG-53 · Overdue dues (`/admin/customers/dues`, F2-08). */
export default function AdminOverdueDuesPage() {
  return (
    <Suspense>
      <OverdueDuesPage />
    </Suspense>
  );
}
