import type { Metadata } from "next";

import { TaxRatesPage } from "@/components/catalog/setup-pages";

export const metadata: Metadata = { title: "Tax rates" };

/** PG-20 Tax rates (F2-02). */
export default function Page() {
  return <TaxRatesPage />;
}
