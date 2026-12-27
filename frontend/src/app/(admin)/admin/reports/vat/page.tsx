import { Suspense } from "react";

import { VatReportPage } from "@/components/reports/vat-report-page";

/** PG-73 · VAT report (`/admin/reports/vat`, F2-12). */
export default function AdminVatReportPage() {
  return (
    <Suspense>
      <VatReportPage />
    </Suspense>
  );
}
