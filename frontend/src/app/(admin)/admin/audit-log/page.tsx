import type { Metadata } from "next";
import { Suspense } from "react";

import { AuditLogPage } from "@/components/admin/audit-log-page";

export const metadata: Metadata = { title: "Audit log" };

/** PG-16 Audit log (F2-01). Filters live in the URL, so the page renders inside Suspense. */
export default function Page() {
  return (
    <Suspense>
      <AuditLogPage />
    </Suspense>
  );
}
