"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type SalesTabKey = keyof Messages["returns"];

const SALES_TABS: { key: SalesTabKey; href: string; anyOf: readonly string[] }[] = [
  { key: "tabSales", href: "/admin/sales", anyOf: ["sale.view_all"] },
  { key: "tabReturns", href: "/admin/returns", anyOf: ["sale.view_all", "return.create"] },
];

export function SalesTabs() {
  const t = useTranslations("returns");
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label={t("salesSectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {SALES_TABS.filter((tab) => tab.anyOf.some((perm) => can(me, perm))).map((tab) => {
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
