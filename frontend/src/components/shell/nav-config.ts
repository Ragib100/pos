import type { Messages } from "next-intl";

type NavKey = keyof Messages["nav"];

export type NavItem = {
  key: NavKey;
  href: string;
  /** Permission code from auth.me (API.md section 3); the item is hidden without it. */
  permission?: string;
  /** Shown when the user has any one of these permissions (instead of `permission`). */
  anyOf?: readonly string[];
};

/** Any of these opens the shop administration section (PG-11 to PG-16). */
export const SHOP_ADMIN_PERMISSIONS = [
  "shop.settings.update",
  "branch.manage",
  "register.manage",
  "role.manage",
  "member.manage",
  "member.unlock_pin",
  "audit.view",
  "data.export",
] as const;

/** Back office (/admin/**), routes from PAGES.md. */
export const adminNav: NavItem[] = [
  { key: "dashboard", href: "/admin/dashboard", permission: "report.sales" },
  { key: "catalog", href: "/admin/catalog/products", permission: "catalog.view" },
  { key: "stock", href: "/admin/stock", permission: "stock.view" },
  { key: "sales", href: "/admin/sales", permission: "sale.view_all" },
  { key: "shifts", href: "/admin/shifts", permission: "shift.view_all" },
  { key: "customers", href: "/admin/customers", permission: "customer.view" },
  {
    key: "purchasing",
    href: "/admin/purchase-orders",
    anyOf: ["purchase.manage", "purchase.receive", "supplier.manage"],
  },
  { key: "promotions", href: "/admin/promotions", permission: "promotion.manage" },
  { key: "expenses", href: "/admin/expenses", permission: "expense.manage" },
  {
    key: "reports",
    href: "/admin/reports/sales",
    anyOf: ["report.sales", "report.stock", "report.profit", "report.vat"],
  },
  { key: "settings", href: "/admin/settings", anyOf: SHOP_ADMIN_PERMISSIONS },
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
