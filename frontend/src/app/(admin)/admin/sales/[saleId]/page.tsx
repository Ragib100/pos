import type { Metadata } from "next";

import { AdminSaleDetailPage } from "@/components/sales/admin-sale-detail-page";

export const metadata: Metadata = { title: "Bill" };

/** PG-47 · Bill detail (`/admin/sales/[saleId]`, F2-05). */
export default async function Page({ params }: PageProps<"/admin/sales/[saleId]">) {
  const { saleId } = await params;
  return <AdminSaleDetailPage saleId={saleId} />;
}
