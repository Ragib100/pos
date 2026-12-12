import type { Metadata } from "next";

import { ShiftDetailPage } from "@/components/shift/shift-detail-page";

export const metadata: Metadata = { title: "Shift" };

/** PG-38 Shift detail (F2-04). */
export default async function Page({ params }: PageProps<"/admin/shifts/[shiftId]">) {
  const { shiftId } = await params;
  return <ShiftDetailPage shiftId={shiftId} />;
}
