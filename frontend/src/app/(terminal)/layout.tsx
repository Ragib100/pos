import { Suspense, type ReactNode } from "react";

import { SessionGuard } from "@/components/session/session-guard";
import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { ContextSummary, ShiftChip, UserControls } from "@/components/shell/session-bar";
import { ShortcutHelp } from "@/components/shared/shortcut-help";

/**
 * Cashier terminal (/pos/**, F1 tasks). Client rendered (D-023), full width, touch sizes.
 * Lock and the idle lock arrive with F1-01; the open/close shift button with F1-04.
 */
export default function TerminalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <SessionGuard>
        <div className="flex min-h-screen flex-col">
          <AppHeader wide homeHref="/pos" action={<ShiftChip />} />
          <AppToolbar wide context={<ContextSummary />}>
            <ShortcutHelp size="touch" />
            <LanguageToggle size="touch" />
            <UserControls size="touch" />
          </AppToolbar>
          <main className="w-full flex-1 px-4 py-4">{children}</main>
        </div>
      </SessionGuard>
    </Suspense>
  );
}
