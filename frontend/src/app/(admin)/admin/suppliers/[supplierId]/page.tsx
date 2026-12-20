import { Suspense } from "react";

import { SupplierDetailPage } from "@/components/purchasing/supplier-detail-page";

/** PG-58 · Supplier detail (`/admin/suppliers/[supplierId]`, F2-10). */
export default async function Page({ params }: { params: Promise<{ supplierId: string }> }) {
  const { supplierId } = await params;
  return (
    <Suspense>
      <SupplierDetailPage supplierId={supplierId} />
    </Suspense>
  );
}
