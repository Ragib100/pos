import { useTranslations } from "next-intl";
import { Suspense, type ReactNode } from "react";

import { SessionGuard } from "@/components/session/session-guard";
import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { MainNav } from "@/components/shell/main-nav";
import { adminNav } from "@/components/shell/nav-config";
import { NotificationBell } from "@/components/shell/notification-bell";
import { ContextSummary, PosLink, UserControls } from "@/components/shell/session-bar";
import { ShortcutHelp } from "@/components/shared/shortcut-help";

/** Back office for owners and managers (/admin/**, F2 tasks). Signed-in sessions only. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  return (
    <Suspense>
      <SessionGuard>
        <div className="flex min-h-screen flex-col">
          <AppHeader
            homeHref="/admin/dashboard"
            nav={<MainNav items={adminNav} label={t("dashboard")} />}
            action={<PosLink />}
          />
          <AppToolbar context={<ContextSummary />}>
            <NotificationBell size="sm" />
            <ShortcutHelp />
            <LanguageToggle />
            <UserControls />
          </AppToolbar>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>
        </div>
      </SessionGuard>
    </Suspense>
  );
}
