import type { Metadata } from "next";

import { ShopTypesPage } from "@/components/platform/shop-types-page";

export const metadata: Metadata = { title: "Shop type presets" };

/** PG-10 Shop type presets (F2-01). */
export default function Page() {
  return <ShopTypesPage />;
}
