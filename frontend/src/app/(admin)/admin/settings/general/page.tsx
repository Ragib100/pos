import type { Metadata } from "next";

import { GeneralSettingsPage } from "@/components/admin/general-settings-page";

export const metadata: Metadata = { title: "General settings" };

/** PG-12 General settings (F2-01). */
export default function Page() {
  return <GeneralSettingsPage />;
}
