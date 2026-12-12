import type { Metadata } from "next";
import { Suspense } from "react";

import { ShiftsPage } from "@/components/shift/shifts-page";

export const metadata: Metadata = { title: "Shifts" };

/** PG-37 Shifts (F2-04). Filters are in the URL. */
export default function Page() {
  return (
    <Suspense>
      <ShiftsPage />
    </Suspense>
  );
}
