import type { Metadata } from "next";

import { DesignSystemShowcase } from "@/components/design-system/showcase";

export const metadata: Metadata = { title: "Design system" };

/** Reference page for the shared components (F2-00). Used by the Playwright smoke tests. */
export default function DesignSystemPage() {
  return <DesignSystemShowcase />;
}
