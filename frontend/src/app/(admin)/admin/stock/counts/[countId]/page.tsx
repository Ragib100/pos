import type { Metadata } from "next";

import { CountSheetPage } from "@/components/inventory/counts-page";

export const metadata: Metadata = { title: "Count sheet" };

/** PG-30 Count sheet (F2-03). */
export default async function Page({ params }: PageProps<"/admin/stock/counts/[countId]">) {
  const { countId } = await params;
  return <CountSheetPage countId={countId} />;
}
