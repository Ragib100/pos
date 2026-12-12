import type { Metadata } from "next";

import { AttributesPage } from "@/components/catalog/setup-pages";

export const metadata: Metadata = { title: "Custom product fields" };

/** PG-21 Custom product fields (F2-02). */
export default function Page() {
  return <AttributesPage />;
}
