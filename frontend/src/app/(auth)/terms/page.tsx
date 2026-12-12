import type { Metadata } from "next";
import { Suspense } from "react";

import { TermsPage } from "@/components/auth/terms-page";
import { SessionGuard } from "@/components/session/session-guard";

export const metadata: Metadata = { title: "Terms of service" };

/** PG-76 Terms and privacy (F2-01, D-067). */
export default function Page() {
  return (
    <Suspense>
      <SessionGuard>
        <TermsPage />
      </SessionGuard>
    </Suspense>
  );
}
