import type { Metadata } from "next";

import { SalesReportPage } from "@/components/reports/sales-report-page";

export const metadata: Metadata = { title: "Sales report" };

/** PG-46 · Sales report (`/admin/reports/sales`, F2-07). */
export default function Page() {
  return <SalesReportPage />;
}
