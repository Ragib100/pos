import type { Metadata } from "next";

import { CountsPage } from "@/components/inventory/counts-page";

export const metadata: Metadata = { title: "Stock counts" };

/** PG-30 Stock counts (F2-03). */
export default function Page() {
  return <CountsPage />;
}
