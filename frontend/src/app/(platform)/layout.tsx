import { useTranslations } from "next-intl";
import { Suspense, type ReactNode } from "react";

import { SessionGuard } from "@/components/session/session-guard";
import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { MainNav } from "@/components/shell/main-nav";
import { platformNav } from "@/components/shell/nav-config";
import { UserControls } from "@/components/shell/session-bar";

/** Platform admin (/platform/**, F2-01). Platform-admin sessions only. */
export default function PlatformLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  return (
    <Suspense>
      <SessionGuard>
        <div className="flex min-h-screen flex-col">
          <AppHeader
            homeHref="/platform/shops"
            nav={<MainNav items={platformNav} label={t("shops")} />}
          />
          <AppToolbar>
            <LanguageToggle />
            <UserControls />
          </AppToolbar>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>
        </div>
      </SessionGuard>
    </Suspense>
  );
}
