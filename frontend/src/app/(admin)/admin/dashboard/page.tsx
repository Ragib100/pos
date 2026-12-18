import type { Metadata } from "next";

import { DashboardPageView } from "@/components/reports/dashboard-page";

export const metadata: Metadata = { title: "Dashboard" };

/** PG-45 · Dashboard (`/admin/dashboard`, F2-07). */
export default function DashboardPage() {
  return <DashboardPageView />;
}
