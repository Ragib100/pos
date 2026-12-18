import type { Metadata } from "next";

import { ReceiptTemplatePage } from "@/components/admin/receipt-template-page";

export const metadata: Metadata = { title: "Receipt format" };

/** PG-44 · Receipt format editor (`/admin/settings/receipt`, F2-06). */
export default function Page() {
  return <ReceiptTemplatePage />;
}
