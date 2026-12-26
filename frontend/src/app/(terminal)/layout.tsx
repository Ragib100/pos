import { Suspense, type ReactNode } from "react";

import { SessionGuard } from "@/components/session/session-guard";
import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { NotificationBell } from "@/components/shell/notification-bell";
import { ContextSummary, ShiftChip, UserControls } from "@/components/shell/session-bar";
import { ShortcutHelp } from "@/components/shared/shortcut-help";
import { LockButton, ScreenLockProvider } from "@/components/terminal/screen-lock";
import { PIN_PATH } from "@/lib/session/routing";

/**
 * Cashier terminal (/pos/**, F1 tasks). Client rendered (D-023), full width, touch sizes.
 * Signed-in sessions only; an ended session goes back to PIN sign-in on this device. The screen
 * locks after the idle time or with Lock (PG-05). The open/close shift button arrives with F1-04.
 */
export default function TerminalLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <SessionGuard>
        <ScreenLockProvider>
          <div className="flex min-h-screen flex-col">
            <AppHeader wide homeHref="/pos" action={<ShiftChip />} />
            <AppToolbar wide context={<ContextSummary />}>
              <NotificationBell size="touch" />
              <ShortcutHelp size="touch" />
              <LanguageToggle size="touch" />
              <LockButton />
              <UserControls size="touch" afterLogout={PIN_PATH} />
            </AppToolbar>
            <main className="w-full flex-1 px-4 py-4">{children}</main>
          </div>
        </ScreenLockProvider>
      </SessionGuard>
    </Suspense>
  );
}
