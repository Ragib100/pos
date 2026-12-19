import { Suspense } from "react";

import { CustomerDetailPage } from "@/components/customers/customer-detail-page";

/** PG-50 · Customer detail (`/admin/customers/[customerId]`, F2-08). */
export default async function AdminCustomerDetailPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const { customerId } = await params;
  return (
    <Suspense>
      <CustomerDetailPage customerId={customerId} />
    </Suspense>
  );
}
