"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

import { isActivePath, type NavItem } from "./nav-config";

/**
 * Single-line navigation (zone 2 of the header). Items the user has no permission for are hidden;
 * this is convenience only, the server enforces permissions. Scrolls sideways on narrow screens.
 */
export function MainNav({ items, label }: { items: NavItem[]; label: string }) {
  const pathname = usePathname();
  const t = useTranslations("nav");
  const { data: me } = useMe();
  const visible = items.filter(
    (item) =>
      me?.user.is_platform_admin ||
      (item.anyOf ? item.anyOf.some((code) => can(me, code)) : can(me, item.permission)),
  );

  return (
    <nav aria-label={label} className="flex min-w-0 items-center gap-1 overflow-x-auto">
      {visible.map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 shrink-0 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors",
              active
                ? "bg-inverse text-inverse-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
