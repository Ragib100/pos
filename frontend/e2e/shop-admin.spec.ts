import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { capture, envelope, paged, stub } from "./helpers/api";

// F2-01 part 3: shop administration (PG-11 to PG-16).

const OWNER_PERMISSIONS = [
  "shop.settings.update",
  "branch.manage",
  "register.manage",
  "role.manage",
  "member.manage",
  "member.unlock_pin",
  "audit.view",
  "report.sales",
];
const owner = () =>
  makeMe({
    permissions: OWNER_PERMISSIONS,
    context: { role: { id: "ro", name: "Owner", max_discount_percent: "100.00", is_owner: true } },
  });

const SETTINGS = {
  vat_regime: "standard",
  turnover_tax_percent: "0.00",
  service_charge_percent: "0.00",
  return_days: 7,
  stock_policy: "warn_allow",
  idle_lock_minutes: 5,
  approval_minutes: 5,
  digits: "bn",
  loyalty_rule: { points_per_amount: "100.00", point_value: "1.00" },
  expiry_warning_days: 30,
  scale_barcode: null,
};
const SHOP = {
  id: "s1",
  name: "Demo Grocery",
  name_bn: "ডেমো মুদি দোকান",
  bin_number: "",
  phone: "",
  email: "",
  currency_code: "BDT",
  timezone: "Asia/Dhaka",
  default_language: "bn",
  enabled_modules: { weighted: true },
  status: "active",
  terms_version: "2026-12-draft",
  current_terms_version: "2026-12-draft",
};
const BRANCHES = [
  {
    id: "b1",
    code: "MIR",
    name: "Mirpur",
    address: "",
    phone: "",
    bin_number: "",
    status: "active",
  },
];
const ROLES = [
  {
    id: "ro",
    name: "Owner",
    is_owner: true,
    is_system: true,
    max_discount_percent: "100.00",
    permissions: [],
  },
  {
    id: "rc",
    name: "Cashier",
    is_owner: false,
    is_system: true,
    max_discount_percent: "5.00",
    permissions: [{ code: "sale.create", requires_approval: false }],
  },
];
const PERMISSIONS = [
  { code: "sale.create", area: "sales", description: "Sell" },
  { code: "sale.void", area: "sales", description: "Void a sale" },
  { code: "catalog.view", area: "catalog", description: "See products" },
];
const member = (overrides = {}) => ({
  id: "mem1",
  user: { id: "u2", full_name: "Karim Mia", phone: "+8801700000002", email: null },
  role: { id: "rc", name: "Cashier" },
  all_branches: false,
  branches: [{ id: "b1", name: "Mirpur" }],
  status: "active",
  has_pin: true,
  pin_locked_until: null,
  joined_at: "2026-12-01T00:00:00Z",
  ...overrides,
});

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, owner());
  await stub(page, "shop", 200, SHOP, "GET");
  await stub(page, "branches", 200, paged(BRANCHES), "GET");
  await stub(page, "roles", 200, paged(ROLES), "GET");
  await page.route(/\/api\/v1\/reports\/dashboard(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        date: "2026-12-19",
        scope: "all",
        sales_total: "0.00",
        bills_count: 0,
        average_bill: "0.00",
        profit: null,
        sales_by_hour: [],
        payment_split: [],
        low_stock: [],
        open_shifts: [],
      }),
    }),
  );
});

test("Settings in the menu opens the first allowed tab; shop details save", async ({ page }) => {
  const save = await capture(page, "shop", 200, { ...SHOP, phone: "+8802" }, "PATCH");
  await page.goto("/admin/dashboard");
  await page
    .getByRole("navigation", { name: "Dashboard" })
    .getByRole("link", { name: "Settings" })
    .click();
  await expect(page).toHaveURL(/\/admin\/settings\/shop$/);
  await expect(
    page.getByRole("navigation", { name: "Shop administration" }).getByRole("link"),
  ).toHaveCount(8);
  await page.getByLabel(/^Phone/).fill("+8802");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(save[0]).toMatchObject({
    name: "Demo Grocery",
    name_bn: "ডেমো মুদি দোকান",
    phone: "+8802",
  });
});

test("general settings: scale barcode rules, then decimals saved as strings", async ({ page }) => {
  await stub(page, "settings", 200, SETTINGS, "GET");
  const save = await capture(page, "settings", 200, SETTINGS, "PATCH");
  await page.goto("/admin/settings/general");
  await expect(page.getByText(/VAT is rounded once per bill/)).toBeVisible();
  await page.getByLabel("Shop uses a weighing scale that prints barcodes").check();
  await page.getByLabel(/^Prefix/).fill("20");
  await page.getByLabel(/^Value digits/).fill("4");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Two digits, not 20")).toBeVisible();
  await expect(page.getByText("Item and value digits must add up to 10 (EAN-13).")).toBeVisible();

  await page.getByLabel(/^Prefix/).fill("21");
  await page.getByLabel(/^Value digits/).fill("5");
  await page.getByLabel(/^Service charge percent/).fill("2.5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => save.length).toBe(1);
  expect(save[0]).toMatchObject({
    service_charge_percent: "2.50",
    scale_barcode: { prefix: "21", item_digits: 5, value_type: "weight", value_digits: 5 },
  });
});

test("modules: saving reloads auth.me", async ({ page }) => {
  await stub(page, "settings", 200, SETTINGS, "GET");
  const modules = await capture(page, "settings/modules", 200, {}, "PATCH");
  await page.goto("/admin/settings/general");
  await page.getByRole("checkbox", { name: "Loyalty" }).check();
  const meReload = page.waitForRequest((r) => r.url().endsWith("/api/v1/auth/me"));
  await page.getByRole("button", { name: "Save modules" }).click();
  await meReload;
  expect(modules[0]).toEqual({
    enabled_modules: {
      batch_expiry: false,
      variants: false,
      weighted: true,
      combos: false,
      credit_sales: false,
      loyalty: true,
    },
  });
});

test("branches: adding a register shows its device code once (D-033)", async ({ page }) => {
  await stub(page, "registers?branch_id=b1", 200, paged([]), "GET");
  const create = await capture(page, "registers", 201, {
    id: "r1",
    branch_id: "b1",
    code: "C1",
    name: "Counter 1",
    status: "active",
    device_code: "DEV-7Q2M-9KX4",
  });
  await page.goto("/admin/branches");
  await page.getByRole("cell", { name: "Mirpur", exact: true }).click();
  await expect(page.getByText("No registers yet.")).toBeVisible();
  await page.getByRole("button", { name: "Add register" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Code/).fill("C1");
  await dialog.getByLabel(/^Name/).fill("Counter 1");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("secret-value")).toHaveText("DEV-7Q2M-9KX4");
  expect(create).toEqual([{ branch_id: "b1", code: "C1", name: "Counter 1" }]);
});

test("roles: the matrix sends grants with approval flags; owner role is read-only", async ({
  page,
}) => {
  await stub(page, "permissions", 200, paged(PERMISSIONS), "GET");
  const update = await capture(page, "roles/rc", 200, ROLES[1], "PATCH");
  await page.goto("/admin/roles");
  await page.getByRole("button", { name: /Owner/ }).click();
  await expect(page.getByText("The owner role always has every permission.")).toBeVisible();

  await page.getByRole("button", { name: /Cashier/ }).click();
  const matrix = page.getByTestId("permission-matrix");
  await matrix.getByRole("checkbox", { name: /Void a sale/ }).check();
  await matrix.getByRole("checkbox", { name: "Needs approval: sale.void" }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => update.length).toBe(1);
  expect(update[0]).toEqual({
    name: "Cashier",
    max_discount_percent: "5.00",
    permissions: [
      { code: "sale.create", requires_approval: false },
      { code: "sale.void", requires_approval: true },
    ],
  });
});

test("members: removing the last owner is refused with a clear message", async ({ page }) => {
  await stub(page, "members", 200, paged([member({ role: { id: "ro", name: "Owner" } })]), "GET");
  await stub(page, "members/mem1", 422, envelope("LAST_OWNER"), "DELETE");
  await page.goto("/admin/members");
  await page.getByRole("button", { name: "Remove Karim Mia" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("This is the last owner. Add another owner first.")).toBeVisible();
});

test("members: a manager with only member.unlock_pin sees just Unlock PIN", async ({ page }) => {
  await page.unroute("**/api/v1/auth/me");
  await stub(page, "auth/me", 200, makeMe({ permissions: ["member.unlock_pin"] }));
  await stub(
    page,
    "members",
    200,
    paged([member({ pin_locked_until: "2099-01-01T00:00:00Z" })]),
    "GET",
  );
  const unlock = await capture(page, "members/mem1/unlock-pin", 204);
  await page.goto("/admin/members");
  await expect(page.getByText("Locked")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add member" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove Karim Mia" })).toHaveCount(0);
  await page.getByRole("button", { name: "Unlock PIN" }).click();
  await expect(page.getByText("PIN unlocked.")).toBeVisible();
  expect(unlock).toHaveLength(1);
});

test("members: add a member with chosen branches", async ({ page }) => {
  await stub(page, "members", 200, paged([]), "GET");
  const create = await capture(page, "members", 201, member());
  await page.goto("/admin/members");
  await page.getByRole("button", { name: "Add member" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Name/).fill("Karim Mia");
  await dialog.getByLabel(/^Phone/).fill("+8801700000002");
  await dialog.getByLabel(/^Roles/).selectOption({ label: "Cashier" });
  await dialog.getByRole("checkbox", { name: "Mirpur" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(create).toEqual([
    {
      full_name: "Karim Mia",
      phone: "+8801700000002",
      email: null,
      role_id: "rc",
      all_branches: false,
      branch_ids: ["b1"],
    },
  ]);
});

test("audit log: expand a row to see before and after, then load more", async ({ page }) => {
  await stub(page, "members", 200, paged([member()]), "GET");
  const entry = (id: string) => ({
    id,
    actor: { id: "u1", full_name: "Rahim Uddin" },
    action: "shop.update",
    entity_type: "shop",
    entity_id: "s1",
    old_data: { phone: "" },
    new_data: { phone: "+8802" },
    ip_address: "203.0.113.7",
    created_at: "2026-12-12T08:00:00Z",
  });
  await page.route("**/api/v1/audit-logs?**", (route) => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        cursor ? { results: [entry("a2")], next: null } : { results: [entry("a1")], next: "c2" },
      ),
    });
  });
  await page.goto("/admin/audit-log");
  await page.getByRole("cell", { name: "shop.update" }).click();
  await expect(page.getByTestId("audit-diff")).toContainText("+8802");
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("cell", { name: "shop.update" })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
});
