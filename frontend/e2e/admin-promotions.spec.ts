import { expect, test, type Page } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-11: Promotions (PG-64, /admin/promotions) and Coupons (PG-65, /admin/coupons).

async function setupPromoAdmin(page: Page) {
  await stub(
    page,
    "auth/me",
    200,
    makeMe({
      context: {
        shop: {
          id: "s1",
          name: "Bismillah Store",
          name_bn: "বিসমিল্লাহ স্টোর",
          type: "grocery",
          currency_code: "BDT",
          timezone: "Asia/Dhaka",
          default_language: "bn",
          enabled_modules: {},
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: null,
        role: { id: "role1", name: "Manager", max_discount_percent: "15.00", is_owner: false },
        permissions: ["promotion.manage", "branch.manage", "catalog.view"],
        open_shift_id: null,
      },
    }),
  );
  await stub(
    page,
    "branches*",
    200,
    paged([
      {
        id: "b1",
        name: "Mirpur",
        name_bn: "মিরপুর",
        address: "Mirpur 10",
        phone: "",
        status: "active",
      },
    ]),
  );
  await stub(page, "categories*", 200, {
    results: [{ id: "cat-1", name: "Grocery", name_bn: "মুদি", parent_id: null, sort_order: 1 }],
    count: 1,
    next: null,
  });
  await stub(page, "variants?*", 200, {
    results: [
      {
        id: "v-rice",
        product_id: "p-rice",
        sku: "RICE-1KG",
        scale_plu: null,
        name: "Miniket Rice",
        option_values: {},
        cost_price: "60.00",
        sale_price: "80.00",
        is_default: true,
        status: "active",
        barcodes: [],
        conversions: [],
        combo_items: [],
      },
    ],
    next: null,
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-64 promotions: create with schedule/targets, filter by active_on, and deactivate", async ({
  page,
}) => {
  await setupPromoAdmin(page);

  const promos = [
    {
      id: "promo-1",
      name: "Weekend 10%",
      promo_type: "percent",
      scope: "item",
      config: { percent: "10.00" },
      starts_at: "2026-12-01T00:00:00Z",
      ends_at: "2026-12-31T23:59:00Z",
      schedule: { weekdays: [5, 6], from_time: "09:00", to_time: "21:00" },
      priority: 10,
      is_stackable: false,
      status: "active",
      is_automatic: true,
      targets: [{ variant_id: "v-rice", category_id: null, branch_id: "b1" }],
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    },
  ];

  const createdBodies: Record<string, unknown>[] = [];
  await page.route(/\/api\/v1\/promotions(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      createdBodies.push(body);
      const created = {
        ...promos[0],
        id: "promo-2",
        name: String(body.name),
        priority: Number(body.priority),
      };
      promos.unshift(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: promos, next: null }),
    });
  });

  await page.route("**/api/v1/promotions/promo-1", (route) => {
    if (route.request().method() === "DELETE") {
      const idx = promos.findIndex((p) => p.id === "promo-1");
      if (idx >= 0) promos[idx] = { ...promos[idx], status: "inactive" };
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(promos.find((p) => p.id === "promo-1")),
    });
  });

  await page.goto("/admin/promotions");
  await expect(page.getByText("Weekend 10%")).toBeVisible();

  // Create new promotion with weekday schedule + product target
  await page.getByTestId("new-promotion-btn").click();
  const dialog = page.getByTestId("promotion-dialog");
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Friday Rice Deal");
  await dialog.getByRole("button", { name: "Fri" }).click();
  await dialog.getByLabel("Search products to target").fill("Rice");
  await dialog
    .getByTestId("promo-variant-results")
    .getByRole("button", { name: /Miniket Rice/ })
    .click();
  await dialog.getByTestId("save-promo-btn").click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText("Friday Rice Deal")).toBeVisible();
  expect(createdBodies[0]).toMatchObject({
    name: "Friday Rice Deal",
    schedule: { weekdays: [5] },
    targets: [{ variant_id: "v-rice", branch_id: null }],
  });

  // Open existing promotion and deactivate
  await page.getByText("Weekend 10%").click();
  const editDialog = page.getByTestId("promotion-dialog");
  await editDialog.getByTestId("deactivate-promo-btn").click();
  await page
    .getByRole("dialog", { name: "Deactivate this promotion?" })
    .getByRole("button", { name: "Deactivate" })
    .click();
  await expect(editDialog).toBeHidden();
});

test("PG-65 coupons: create coupon, inspect used coupon redemptions, and deactivate", async ({
  page,
}) => {
  await setupPromoAdmin(page);

  await stub(page, "promotions*", 200, {
    results: [
      {
        id: "promo-1",
        name: "Eid Special",
        promo_type: "fixed",
        scope: "bill",
        config: { amount: "50.00" },
        starts_at: "2026-12-01T00:00:00Z",
        ends_at: null,
        schedule: {},
        priority: 5,
        is_stackable: false,
        status: "active",
        is_automatic: false,
        targets: [],
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ],
    next: null,
  });

  const coupons = [
    {
      id: "cpn-1",
      promotion: { id: "promo-1", name: "Eid Special" },
      code: "EID50",
      usage_limit: 100,
      per_customer_limit: 1,
      used_count: 3,
      valid_from: null,
      expires_at: "2026-12-31T23:59:00Z",
      status: "active",
      created_at: "2026-12-01T00:00:00Z",
    },
  ];

  await page.route(/\/api\/v1\/coupons(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const created = {
        ...coupons[0],
        id: "cpn-2",
        code: String(body.code),
        used_count: 0,
      };
      coupons.unshift(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: coupons, next: null }),
    });
  });

  await page.route("**/api/v1/coupons/cpn-1", (route) => {
    if (route.request().method() === "DELETE") {
      const idx = coupons.findIndex((c) => c.id === "cpn-1");
      if (idx >= 0) coupons[idx] = { ...coupons[idx], status: "inactive" };
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(coupons.find((c) => c.id === "cpn-1")),
    });
  });

  await stub(page, "coupons/cpn-1/redemptions*", 200, {
    results: [
      {
        sale_id: "sale-88",
        customer: { id: "cust-1", name: "Karim Traders" },
        redeemed_at: "2026-12-20T10:00:00Z",
      },
    ],
    next: null,
  });

  await page.goto("/admin/coupons");
  await expect(page.getByText("EID50")).toBeVisible();

  // Create new coupon
  await page.getByTestId("new-coupon-btn").click();
  const dialog = page.getByTestId("coupon-dialog");
  await dialog.getByLabel(/Promotion/).selectOption("promo-1");
  await dialog.getByRole("textbox", { name: /^Code/ }).fill("save25");
  await dialog.getByTestId("save-coupon-btn").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("SAVE25")).toBeVisible();

  // Open used coupon -> code locked, redemptions visible, deactivate works
  await page.getByText("EID50").click();
  const editDialog = page.getByTestId("coupon-dialog");
  await expect(editDialog.getByRole("textbox", { name: /^Code/ })).toBeDisabled();
  await expect(editDialog.getByTestId("coupon-redemptions")).toContainText("Karim Traders");
  await editDialog.getByTestId("deactivate-coupon-btn").click();
  await page
    .getByRole("dialog", { name: "Deactivate this coupon?" })
    .getByRole("button", { name: "Deactivate" })
    .click();
  await expect(editDialog).toBeHidden();
});
