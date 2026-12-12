import type { Metadata } from "next";

import { StockItemPage } from "@/components/inventory/stock-item-page";

export const metadata: Metadata = { title: "Stock of one item" };

/** PG-27 Stock of one item (F2-03). */
export default async function Page({ params }: PageProps<"/admin/stock/[variantId]">) {
  const { variantId } = await params;
  return <StockItemPage variantId={variantId} />;
}
