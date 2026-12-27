import { Suspense } from "react";

import { ExpiryReportPage } from "@/components/reports/expiry-report-page";

/** PG-74 · Expiry report (`/admin/reports/expiry`, F2-12). */
export default function AdminExpiryReportPage() {
  return (
    <Suspense>
      <ExpiryReportPage />
    </Suspense>
  );
}
