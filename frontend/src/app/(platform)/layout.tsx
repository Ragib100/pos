import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { MainNav } from "@/components/shell/main-nav";
import { platformNav } from "@/components/shell/nav-config";

/** Platform admin (/platform/**, F2-01). */
export default function PlatformLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        homeHref="/platform/shops"
        nav={
          <Suspense>
            <MainNav items={platformNav} label={t("shops")} />
          </Suspense>
        }
      />
      <AppToolbar>
        <LanguageToggle />
      </AppToolbar>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>
    </div>
  );
}
