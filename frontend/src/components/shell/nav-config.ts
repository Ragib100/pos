import type { Messages } from "next-intl";

type NavKey = keyof Messages["nav"];

export type NavItem = {
  key: NavKey;
  href: string;
  /** Permission code from auth.me (API.md section 3); the item is hidden without it. */
  permission?: string;
};

/** Back office (/admin/**), routes from PAGES.md. */
export const adminNav: NavItem[] = [
  { key: "dashboard", href: "/admin/dashboard", permission: "report.sales" },
  { key: "catalog", href: "/admin/catalog/products", permission: "catalog.view" },
  { key: "stock", href: "/admin/stock", permission: "stock.view" },
  { key: "sales", href: "/admin/sales", permission: "sale.view_all" },
  { key: "customers", href: "/admin/customers", permission: "customer.view" },
  { key: "purchasing", href: "/admin/purchase-orders", permission: "purchase.manage" },
  { key: "reports", href: "/admin/reports/sales", permission: "report.sales" },
  { key: "settings", href: "/admin/settings/shop", permission: "shop.settings.update" },
];

/** Platform admin (/platform/**); platform admins see all of it. */
export const platformNav: NavItem[] = [
  { key: "shops", href: "/platform/shops" },
  { key: "shopTypes", href: "/platform/shop-types" },
];

/** True when `pathname` is the item's page or below it. */
export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
