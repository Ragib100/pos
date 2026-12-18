"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type TabKey = keyof Messages["catalog"];

/** Catalog pages (PG-17 to PG-24). Lists need `catalog.view`; import needs `catalog.manage`. */
export const CATALOG_TABS: { key: TabKey; href: string; permission: string }[] = [
  { key: "tabProducts", href: "/admin/catalog/products", permission: "catalog.view" },
  { key: "tabLabels", href: "/admin/catalog/labels", permission: "catalog.view" },
  { key: "tabImport", href: "/admin/catalog/import", permission: "catalog.manage" },
  { key: "tabCategories", href: "/admin/catalog/categories", permission: "catalog.view" },
  { key: "tabBrands", href: "/admin/catalog/brands", permission: "catalog.view" },
  { key: "tabUnits", href: "/admin/catalog/units", permission: "catalog.view" },
  { key: "tabTaxRates", href: "/admin/catalog/tax-rates", permission: "catalog.view" },
  { key: "tabAttributes", href: "/admin/catalog/attributes", permission: "catalog.view" },
];

export function CatalogTabs() {
  const t = useTranslations("catalog");
  const pathname = usePathname();
  const { data: me } = useMe();
  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {CATALOG_TABS.filter((tab) => can(me, tab.permission)).map((tab) => {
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
