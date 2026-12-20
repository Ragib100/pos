"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

type PurchasingTabKey = keyof Messages["purchasing"];

const PURCHASING_TABS: { key: PurchasingTabKey; href: string; permission: string }[] = [
  { key: "tabSuppliers", href: "/admin/suppliers", permission: "supplier.manage" },
  { key: "tabPurchaseOrders", href: "/admin/purchase-orders", permission: "purchase.manage" },
  { key: "tabGoodsReceipts", href: "/admin/goods-receipts", permission: "purchase.receive" },
  { key: "tabPurchaseReturns", href: "/admin/purchase-returns", permission: "purchase.manage" },
];

export function PurchasingTabs() {
  const t = useTranslations("purchasing");
  const pathname = usePathname();
  const { data: me } = useMe();

  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {PURCHASING_TABS.filter((tab) => can(me, tab.permission)).map((tab) => {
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
