"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type ReportTabKey = keyof Messages["reports"];

export const REPORT_TABS: {
  key: ReportTabKey;
  href: string;
  anyOf: readonly string[];
  extraAnyOf?: readonly string[];
}[] = [
  { key: "tabSales", href: "/admin/reports/sales", anyOf: ["report.sales"] },
  { key: "tabSalesBreakdown", href: "/admin/reports/sales-breakdown", anyOf: ["report.sales"] },
  { key: "tabTopProducts", href: "/admin/reports/top-products", anyOf: ["report.sales"] },
  { key: "tabProfitLoss", href: "/admin/reports/profit-loss", anyOf: ["report.profit"] },
  {
    key: "tabDues",
    href: "/admin/reports/dues",
    anyOf: ["report.sales"],
    extraAnyOf: ["customer.view", "supplier.manage"],
  },
  { key: "tabVat", href: "/admin/reports/vat", anyOf: ["report.vat"] },
  { key: "tabStock", href: "/admin/reports/stock", anyOf: ["report.stock", "stock.view"] },
  { key: "tabExpiry", href: "/admin/reports/expiry", anyOf: ["report.stock"] },
];

export function ReportsTabs() {
  const t = useTranslations("reports");
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border print:hidden"
    >
      {REPORT_TABS.filter(
        (tab) =>
          tab.anyOf.some((perm) => can(me, perm)) &&
          (!tab.extraAnyOf || tab.extraAnyOf.some((perm) => can(me, perm))),
      ).map((tab) => {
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
