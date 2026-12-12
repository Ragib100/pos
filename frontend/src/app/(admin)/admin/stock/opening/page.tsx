import type { Metadata } from "next";

import { OpeningStockPage } from "@/components/inventory/opening-stock-page";

export const metadata: Metadata = { title: "Opening stock" };

/** PG-28 Opening stock (F2-03). */
export default function Page() {
  return <OpeningStockPage />;
}
