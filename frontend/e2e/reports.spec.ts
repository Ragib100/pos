import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-07: Dashboard (PG-45), Sales report (PG-46), and Stock report (PG-33).

const OWNER_PERMS = [
  "report.sales",
  "report.profit",
  "report.stock",
  "stock.view",
  "shift.view_all",
  "catalog.view",
  "product.cost.view",
  "member.manage",
];

const BRANCHES = [
  { id: "b1", name: "Mirpur", address: "Dhaka", phone: "+8801", is_active: true },
  { id: "b2", name: "Banani", address: "Dhaka", phone: "+8802", is_active: true },
];

const DASHBOARD = {
  date: "2026-12-19",
  scope: "all",
  sales_total: "24500.00",
  bills_count: 35,
  average_bill: "700.00",
  profit: "5200.00",
  sales_by_hour: [
    { hour: 10, total: "8500.00" },
    { hour: 14, total: "16000.00" },
  ],
  payment_split: [
    { method: "cash", amount: "15500.00" },
    { method: "bkash", amount: "9000.00" },
  ],
  low_stock: [
    {
      branch_id: "b1",
      variant: {
        id: "v-rice",
        sku: "RICE-1KG",
        name: "1 kg",
        product_name: "Miniket Rice",
        unit_code: "kg",
      },
      quantity: "3.000",
      min_stock: "10.000",
    },
  ],
  open_shifts: [
    {
      id: "sh1",
      branch_id: "b1",
      user: "Rahim Uddin",
      register: "Counter 1",
      opened_at: "2026-12-19T03:00:00Z",
    },
  ],
};

const SALES_REPORT = {
  scope: "all",
  rows: [
    {
      period: "2026-12-18",
      bills: 20,
      sales_total: "12000.00",
      discount_total: "200.00",
      tax_total: "500.00",
      returns_total: "300.00",
      net_total: "11500.00",
    },
    {
      period: "2026-12-19",
      bills: 35,
      sales_total: "24500.00",
      discount_total: "500.00",
      tax_total: "1000.00",
      returns_total: "0.00",
      net_total: "24000.00",
    },
  ],
  totals: {
    bills: 55,
    sales_total: "36500.00",
    discount_total: "700.00",
    tax_total: "1500.00",
    returns_total: "300.00",
    net_total: "35500.00",
  },
  checks: {
    stock_matches_sales: true,
    mismatches: [],
  },
};

const STOCK_REPORT = {
  as_of: null,
  items: [
    {
      variant: {
        id: "v-napa",
        sku: "NAPA-500",
        name: "",
        product_name: "Napa 500",
        unit_code: "pcs",
      },
      quantity: "120.000",
      avg_cost: "0.80",
      stock_value: "96.00",
      expiry_status: "expiring",
      earliest_expiry: "2027-01-05",
    },
  ],
  total_value: "96.00",
};

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-45 dashboard: shows tiles, profit (only with report.profit), charts, low-stock and open-shift links", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, makeMe({ permissions: OWNER_PERMS }));
  await stub(page, "branches", 200, paged(BRANCHES), "GET");

  const queries: string[] = [];
  await page.route(/\/api\/v1\/reports\/dashboard(\?.*)?$/, (route) => {
    queries.push(new URL(route.request().url()).searchParams.toString());
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(DASHBOARD) });
  });

  await page.goto("/admin/dashboard");
  await expect(page.getByTestId("kpi-sales")).toContainText("24,500.00");
  await expect(page.getByTestId("kpi-bills")).toHaveText("35");
  await expect(page.getByTestId("kpi-average")).toContainText("700.00");
  await expect(page.getByTestId("kpi-profit")).toContainText("5,200.00");
  await expect(page.getByTestId("dashboard-hourly")).toContainText("14:00");
  await expect(page.getByTestId("dashboard-payments")).toContainText("bKash");
  await expect(page.getByTestId("dashboard-low-stock").getByRole("link")).toHaveAttribute(
    "href",
    "/admin/stock/v-rice",
  );
  await expect(page.getByTestId("dashboard-open-shifts").getByRole("link")).toHaveAttribute(
    "href",
    "/admin/shifts/sh1",
  );

  // Branch filter updates URL and API call
  await page.getByLabel("Branch").selectOption("b2");
  await expect(page).toHaveURL(/branch_id=b2/);
  await expect.poll(() => queries.some((q) => q.includes("branch_id=b2"))).toBe(true);
});

test("PG-45 dashboard hides profit when the role lacks report.profit", async ({ page }) => {
  await stub(page, "auth/me", 200, makeMe({ permissions: ["report.sales"] }));
  await stub(page, "branches", 200, paged(BRANCHES), "GET");
  await page.route(/\/api\/v1\/reports\/dashboard(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ...DASHBOARD, scope: "own", profit: null }),
    }),
  );

  await page.goto("/admin/dashboard");
  await expect(page.getByTestId("kpi-sales")).toContainText("24,500.00");
  await expect(page.getByTestId("kpi-profit")).toHaveCount(0);
  await expect(page.getByText("Your sales only")).toBeVisible();
});

test("PG-46 sales report: filters by period, branch and payment method, shows totals and reconciliation", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, makeMe({ permissions: OWNER_PERMS }));
  await stub(page, "branches", 200, paged(BRANCHES), "GET");
  await stub(page, "members", 200, paged([]), "GET");
  await stub(
    page,
    "payment-methods",
    200,
    paged([
      {
        id: "pm-bkash",
        code: "bkash",
        name: "bKash",
        name_bn: "বিকাশ",
        requires_reference: true,
        is_active: true,
      },
    ]),
    "GET",
  );

  const queries: string[] = [];
  await page.route(/\/api\/v1\/reports\/sales(\?.*)?$/, (route) => {
    queries.push(new URL(route.request().url()).searchParams.toString());
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(SALES_REPORT) });
  });

  await page.goto("/admin/reports/sales");
  await expect(page.getByTestId("sales-report-totals")).toContainText("35,500.00");
  await expect(page.getByTestId("reconciliation-ok")).toContainText("100%");
  await expect(page.getByTestId("sales-report-table")).toContainText("2026-12-19");

  await page.getByLabel("Group by").selectOption("week");
  await expect(page).toHaveURL(/group_by=week/);
  await page.getByLabel("Payment method").selectOption("pm-bkash");
  await expect
    .poll(() =>
      queries.some((q) => q.includes("group_by=week") && q.includes("payment_method_id=pm-bkash")),
    )
    .toBe(true);
});

test("PG-33 stock report: filters and shows cost/value only with product.cost.view", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, makeMe({ permissions: OWNER_PERMS }));
  await stub(page, "branches", 200, paged(BRANCHES), "GET");
  await stub(
    page,
    "categories",
    200,
    paged([{ id: "c1", name: "Medicine", name_bn: "", parent_id: null, sort_order: 0 }]),
    "GET",
  );

  const queries: string[] = [];
  await page.route(/\/api\/v1\/reports\/stock(\?.*)?$/, (route) => {
    queries.push(new URL(route.request().url()).searchParams.toString());
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(STOCK_REPORT) });
  });

  await page.goto("/admin/reports/stock");
  await expect(page.getByTestId("stock-total-value")).toContainText("96.00");
  await expect(page.getByTestId("stock-report-table")).toContainText("Napa 500");
  await expect(page.getByTestId("stock-report-table")).toContainText("Expiring soon");

  await page.getByLabel("Category").selectOption("c1");
  await expect.poll(() => queries.some((q) => q.includes("category_id=c1"))).toBe(true);

  // Without product.cost.view, cost & total value are hidden
  await page.unroute("**/api/v1/auth/me");
  await stub(page, "auth/me", 200, makeMe({ permissions: ["report.stock", "stock.view"] }));
  await page.goto("/admin/reports/stock");
  await expect(page.getByTestId("stock-report-table")).toContainText("Napa 500");
  await expect(page.getByTestId("stock-total-value")).toHaveCount(0);
});
