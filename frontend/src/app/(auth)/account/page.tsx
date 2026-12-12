import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountPage } from "@/components/auth/account-page";
import { SessionGuard } from "@/components/session/session-guard";

export const metadata: Metadata = { title: "My account" };

/** PG-06 My account (F2-01). Also the forced password change after a temporary password (D-063). */
export default function Page() {
  return (
    <Suspense>
      <SessionGuard>
        <AccountPage />
      </SessionGuard>
    </Suspense>
  );
}
