import type { Metadata } from "next";

import { LabelsPage } from "@/components/catalog/labels-page";

export const metadata: Metadata = { title: "Barcode labels" };

/** PG-25 · Barcode labels designer (`/admin/catalog/labels`, F2-06). */
export default function Page() {
  return <LabelsPage />;
}
