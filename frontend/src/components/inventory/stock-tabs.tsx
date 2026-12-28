"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { isModuleEnabled, type ModuleName } from "@/lib/session/modules";
import { cn } from "@/lib/utils";

type TabKey = keyof Messages["stock"];

/** Inventory pages (PG-26 to PG-32); each tab needs its own permission and optional module. */
export const STOCK_TABS: {
  key: TabKey;
  href: string;
  permission: string;
  module?: ModuleName;
  exact?: boolean;
}[] = [
  { key: "tabLevels", href: "/admin/stock", permission: "stock.view", exact: true },
  {
    key: "tabExpiring",
    href: "/admin/stock/expiring",
    permission: "stock.view",
    module: "batch_expiry",
  },
  { key: "tabOpening", href: "/admin/stock/opening", permission: "stock.opening" },
  { key: "tabAdjustments", href: "/admin/stock/adjustments", permission: "stock.adjust" },
  { key: "tabCounts", href: "/admin/stock/counts", permission: "stock.count" },
];

export function StockTabs() {
  const t = useTranslations("stock");
  const pathname = usePathname();
  const { data: me } = useMe();
  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {STOCK_TABS.filter(
        (tab) =>
          can(me, tab.permission) &&
          (!tab.module || isModuleEnabled(me?.context?.shop.enabled_modules, tab.module, false)),
      ).map((tab) => {
        const active = tab.exact
          ? pathname === tab.href ||
            (pathname.startsWith(`${tab.href}/`) &&
              !STOCK_TABS.some((other) => other !== tab && isActivePath(pathname, other.href)))
          : isActivePath(pathname, tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(tab.key)}
          </Link>
        );
      })}
    </nav>
  );
}
