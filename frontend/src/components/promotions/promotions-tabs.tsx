"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations, type Messages } from "next-intl";

import { isActivePath } from "@/components/shell/nav-config";
import { cn } from "@/lib/utils";

type PromoTabKey = keyof Messages["promotions"];

const PROMO_TABS: { key: PromoTabKey; href: string }[] = [
  { key: "tabPromotions", href: "/admin/promotions" },
  { key: "tabCoupons", href: "/admin/coupons" },
];

export function PromotionsTabs() {
  const t = useTranslations("promotions");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("sectionLabel")}
      className="mb-5 flex gap-1 overflow-x-auto border-b border-border"
    >
      {PROMO_TABS.map((tab) => {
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
