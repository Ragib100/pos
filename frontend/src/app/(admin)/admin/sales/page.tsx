import type { Metadata } from "next";

import { AdminSalesPage } from "@/components/sales/admin-sales-page";

export const metadata: Metadata = { title: "Sales" };

/** PG-47 · Sales list (`/admin/sales`, F2-05). */
export default function Page() {
  return <AdminSalesPage />;
}
