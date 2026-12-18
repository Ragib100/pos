import type { Metadata } from "next";

import { StockReportPage } from "@/components/reports/stock-report-page";

export const metadata: Metadata = { title: "Stock report" };

/** PG-33 · Stock report (`/admin/reports/stock`, F2-07). */
export default function Page() {
  return <StockReportPage />;
}
