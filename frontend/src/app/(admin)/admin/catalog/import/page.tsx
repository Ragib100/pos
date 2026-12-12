import type { Metadata } from "next";

import { ImportPage } from "@/components/catalog/import-page";

export const metadata: Metadata = { title: "Import products" };

/** PG-24 Import products (F2-02). */
export default function Page() {
  return <ImportPage />;
}
