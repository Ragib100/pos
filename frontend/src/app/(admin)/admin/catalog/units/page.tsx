import type { Metadata } from "next";

import { UnitsPage } from "@/components/catalog/setup-pages";

export const metadata: Metadata = { title: "Units" };

/** PG-19 Units (F2-02). */
export default function Page() {
  return <UnitsPage />;
}
