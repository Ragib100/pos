import { Suspense } from "react";

import { DuesReportPage } from "@/components/reports/dues-report-page";

/** PG-72 · Dues report (`/admin/reports/dues`, F2-12). */
export default function AdminDuesReportPage() {
  return (
    <Suspense>
      <DuesReportPage />
    </Suspense>
  );
}
