import type { Messages } from "next-intl";

type NavKey = keyof Messages["nav"];

export type NavItem = {
  key: NavKey;
  href: string;
  /** Permission code from auth.me; items without it are hidden (wired in F1-00). */
  permission?: string;
};

/** Back office (/admin/**), routes from PAGES.md. */
export const adminNav: NavItem[] = [
  { key: "dashboard", href: "/admin/dashboard" },
  { key: "catalog", href: "/admin/catalog/products" },
  { key: "stock", href: "/admin/stock" },
  { key: "sales", href: "/admin/sales" },
  { key: "customers", href: "/admin/customers" },
  { key: "purchasing", href: "/admin/purchase-orders" },
  { key: "reports", href: "/admin/reports/sales" },
  { key: "settings", href: "/admin/settings/shop" },
];

/** Platform admin (/platform/**). */
export const platformNav: NavItem[] = [
  { key: "shops", href: "/platform/shops" },
  { key: "shopTypes", href: "/platform/shop-types" },
];

/** True when `pathname` is the item's page or below it. */
export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
