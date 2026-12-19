"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type CustomerTabKey = keyof Messages["adminCustomers"];

const CUSTOMER_TABS: { key: CustomerTabKey; href: string; permission: string }[] = [
  { key: "tabCustomers", href: "/admin/customers", permission: "customer.view" },
  { key: "tabDues", href: "/admin/customers/dues", permission: "customer.view" },
  { key: "tabGroups", href: "/admin/customer-groups", permission: "customer.view" },
  { key: "tabGiftCards", href: "/admin/gift-cards", permission: "giftcard.manage" },
];

export function CustomersTabs() {
  const t = useTranslations("adminCustomers");
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {CUSTOMER_TABS.filter((tab) => can(me, tab.permission)).map((tab) => {
        const active =
          tab.href === "/admin/customers"
            ? pathname === "/admin/customers" ||
              (pathname.startsWith("/admin/customers/") &&
                !pathname.startsWith("/admin/customers/dues"))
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
