import type { Metadata } from "next";

import { NewShopPage } from "@/components/platform/new-shop-page";

export const metadata: Metadata = { title: "New shop" };

/** PG-08 New shop (F2-01). */
export default function Page() {
  return <NewShopPage />;
}
