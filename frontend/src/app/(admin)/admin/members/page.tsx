import type { Metadata } from "next";
import { Suspense } from "react";

import { MembersPage } from "@/components/admin/members-page";

export const metadata: Metadata = { title: "Members" };

/** PG-15 Members (F2-01). Filters live in the URL, so the page renders inside Suspense. */
export default function Page() {
  return (
    <Suspense>
      <MembersPage />
    </Suspense>
  );
}
