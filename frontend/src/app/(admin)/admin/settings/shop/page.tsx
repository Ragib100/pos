import type { Metadata } from "next";

import { ShopDetailsPage } from "@/components/admin/shop-details-page";

export const metadata: Metadata = { title: "Shop details" };

/** PG-11 Shop details (F2-01). */
export default function Page() {
  return <ShopDetailsPage />;
}
