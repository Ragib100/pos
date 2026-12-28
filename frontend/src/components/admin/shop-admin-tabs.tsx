"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";
import { useEffect } from "react";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe, type Me } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type TabKey = keyof Messages["admin"];

/** Shop administration pages (PG-11 to PG-16), each shown only with its permission. */
export const SHOP_ADMIN_TABS: { key: TabKey; href: string; anyOf: readonly string[] }[] = [
  { key: "tabShop", href: "/admin/settings/shop", anyOf: ["shop.settings.update"] },
  { key: "tabGeneral", href: "/admin/settings/general", anyOf: ["shop.settings.update"] },
  {
    key: "tabPaymentMethods",
    href: "/admin/settings/payment-methods",
    anyOf: ["shop.settings.update"],
  },
  {
    key: "tabReceipt",
    href: "/admin/settings/receipt",
    anyOf: ["shop.settings.update"],
  },
  { key: "tabBranches", href: "/admin/branches", anyOf: ["branch.manage", "register.manage"] },
  { key: "tabRoles", href: "/admin/roles", anyOf: ["role.manage"] },
  { key: "tabMembers", href: "/admin/members", anyOf: ["member.manage", "member.unlock_pin"] },
  { key: "tabAudit", href: "/admin/audit-log", anyOf: ["audit.view"] },
  { key: "tabDataExport", href: "/admin/settings/data-export", anyOf: ["data.export"] },
];

export function allowedTabs(me: Me | undefined) {
  return SHOP_ADMIN_TABS.filter((tab) => tab.anyOf.some((code) => can(me, code)));
}

export function ShopAdminTabs() {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const { data: me } = useMe();
  const tabs = allowedTabs(me);
  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {tabs.map((tab) => {
        const active = isActivePath(pathname, tab.href);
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

/** /admin/settings opens the first administration page the user may use. */
export function ShopAdminRedirect() {
  const router = useRouter();
  const { data: me } = useMe();
  const first = allowedTabs(me)[0]?.href ?? "/admin/dashboard";
  useEffect(() => {
    if (me) router.replace(first);
  }, [first, me, router]);
  return null;
}
