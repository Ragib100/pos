import type { Metadata } from "next";

import { BranchesPage } from "@/components/admin/branches-page";

export const metadata: Metadata = { title: "Branches and registers" };

/** PG-13 Branches and registers (F2-01). */
export default function Page() {
  return <BranchesPage />;
}
