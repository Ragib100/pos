import type { Metadata } from "next";

import { BrandsPage } from "@/components/catalog/setup-pages";

export const metadata: Metadata = { title: "Brands" };

/** PG-18 Brands (F2-02). */
export default function Page() {
  return <BrandsPage />;
}
