import type { ReactNode } from "react";

import { AppHeader } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";

/**
 * Terminal pages used before anyone is signed in on this device: device setup (PG-03) and PIN
 * sign-in (PG-04). No session guard; touch sizes.
 */
export default function TerminalPublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader wide homeHref="/pos/pin" action={<LanguageToggle size="touch" />} />
      <main className="flex flex-1 items-start justify-center p-4 sm:items-center">{children}</main>
    </div>
  );
}
