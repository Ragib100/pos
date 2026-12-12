import type { Metadata } from "next";

import { RolesPage } from "@/components/admin/roles-page";

export const metadata: Metadata = { title: "Roles" };

/** PG-14 Roles (F2-01). */
export default function Page() {
  return <RolesPage />;
}
