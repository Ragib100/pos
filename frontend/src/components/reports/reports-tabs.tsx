"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type ReportTabKey = keyof Messages["reports"];

export const REPORT_TABS: { key: ReportTabKey; href: string; anyOf: readonly string[] }[] = [
  { key: "tabSales", href: "/admin/reports/sales", anyOf: ["report.sales"] },
  { key: "tabStock", href: "/admin/reports/stock", anyOf: ["report.stock", "stock.view"] },
];

export function ReportsTabs() {
  const t = useTranslations("reports");
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {REPORT_TABS.filter((tab) => tab.anyOf.some((perm) => can(me, perm))).map((tab) => {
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
