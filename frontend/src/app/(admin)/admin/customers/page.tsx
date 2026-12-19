import { Suspense } from "react";

import { CustomersListPage } from "@/components/customers/customers-list-page";

/** PG-49 · Customers (`/admin/customers`, F2-08). */
export default function AdminCustomersPage() {
  return (
    <Suspense>
      <CustomersListPage />
    </Suspense>
  );
}
