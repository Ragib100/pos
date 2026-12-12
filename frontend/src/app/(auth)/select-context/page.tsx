import type { Metadata } from "next";
import { Suspense } from "react";

import { SessionGuard } from "@/components/session/session-guard";
import { ContextPicker } from "@/components/terminal/context-picker";

export const metadata: Metadata = { title: "Choose shop" };

/** PG-02 Choose shop, branch and register (F1-01). Reads ?next=, so it renders inside Suspense. */
export default function SelectContextPage() {
  return (
    <Suspense>
      <SessionGuard>
        <ContextPicker />
      </SessionGuard>
    </Suspense>
  );
}
