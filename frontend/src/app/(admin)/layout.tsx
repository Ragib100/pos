import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Suspense } from "react";

import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { MainNav } from "@/components/shell/main-nav";
import { adminNav } from "@/components/shell/nav-config";
import { Button } from "@/components/ui/button";

/**
 * Back office for owners and managers (/admin/**, F2 tasks). Context, user badge, permissions
 * and log out come from auth.me once F1-00 adds the session guard.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        nav={
          <Suspense>
            <MainNav items={adminNav} label={t("dashboard")} />
          </Suspense>
        }
        action={
          <Button asChild>
            <Link href="/pos">{t("pos")}</Link>
          </Button>
        }
      />
      <AppToolbar>
        <LanguageToggle />
      </AppToolbar>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>
    </div>
  );
}
