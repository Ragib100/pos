import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { capture, paged, stub } from "./helpers/api";

// F2-01 part 2: platform admin (PG-07 to PG-10).

const TYPES = [
  {
    id: "t-grocery",
    code: "grocery",
    name: "Grocery",
    default_modules: { weighted: true, credit_sales: true, batch_expiry: false },
    default_attributes: [],
    default_settings: { return_days: 7 },
  },
  {
    id: "t-pharmacy",
    code: "pharmacy",
    name: "Pharmacy",
    default_modules: { batch_expiry: true },
    default_attributes: [{ key: "generic_name", label: "Generic name" }],
    default_settings: {},
  },
];
const SHOP = {
  id: "s1",
  name: "Demo Grocery",
  type: "grocery",
  status: "active",
  owners_count: 1,
  branches_count: 2,
  created_at: "2026-12-01T00:00:00Z",
};
const DETAIL = {
  ...SHOP,
  name_bn: "ডেমো",
  type: { id: "t-grocery", code: "grocery", name: "Grocery" },
  bin_number: "",
  phone: "",
  email: "",
  currency_code: "BDT",
  timezone: "Asia/Dhaka",
  default_language: "bn",
  enabled_modules: {},
  is_demo: false,
  owners: [{ user_id: "u9", full_name: "Karim Owner", phone: "+8801700000009" }],
};

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, makeMe({ context: null, user: { is_platform_admin: true } }));
  await stub(page, "platform/shop-types", 200, TYPES, "GET");
});

test("shops: filters go to the URL, suspend asks for a reason", async ({ page }) => {
  const queries: string[] = [];
  await page.route("**/api/v1/platform/shops?**", (route) => {
    queries.push(new URL(route.request().url()).search);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(paged([SHOP])) });
  });
  await page.route("**/api/v1/platform/shops", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(paged([SHOP])) }),
  );
  const suspend = await capture(page, "platform/shops/s1/suspend", 200, {
    ...DETAIL,
    status: "suspended",
  });

  await page.goto("/platform/shops");
  await expect(page.getByRole("cell", { name: "Demo Grocery" })).toBeVisible();
  await page.getByLabel("Shop type").selectOption({ label: "Pharmacy" });
  await expect(page).toHaveURL(/shop_type_id=t-pharmacy/);
  await expect.poll(() => queries.some((q) => q.includes("shop_type_id=t-pharmacy"))).toBe(true);

  await page.getByRole("button", { name: "Suspend" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Suspend" })).toBeDisabled();
  await dialog.getByLabel("Reason").fill("Unpaid subscription");
  await dialog.getByRole("button", { name: "Suspend" }).click();
  await expect(dialog).toBeHidden();
  expect(suspend).toEqual([{ reason: "Unpaid subscription" }]);
});

test("reset a user's password shows the temporary password once", async ({ page }) => {
  await stub(page, "platform/shops", 200, paged([]));
  const reset = await capture(page, "platform/users/reset-password", 200, {
    temporary_password: "Tmp-8842-xq",
  });
  await page.goto("/platform/shops");
  const card = page.locator("form").filter({ hasText: "Reset password" });
  await card.getByLabel("Phone").fill("+8801711000001");
  await card.getByLabel("Reason").fill("Called and confirmed identity");
  await card.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByTestId("secret-value")).toHaveText("Tmp-8842-xq");
  await page.getByRole("button", { name: "I have copied it" }).click();
  await expect(page.getByTestId("secret-value")).toHaveCount(0);
  expect(reset).toEqual([{ phone: "+8801711000001", reason: "Called and confirmed identity" }]);
});

test("new shop: preset summary, Bangla by default, first owner", async ({ page }) => {
  const create = await capture(page, "platform/shops", 201, {
    ...DETAIL,
    id: "s-new",
    owner_membership_id: "m",
  });
  await stub(
    page,
    "platform/shops/s-new",
    200,
    { ...DETAIL, id: "s-new", name: "Shifa Pharmacy" },
    "GET",
  );
  await page.goto("/platform/shops/new");
  await page.getByLabel("Shop type").selectOption({ label: "Pharmacy" });
  await expect(page.getByTestId("preset-summary")).toContainText("Batch and expiry");
  await expect(page.getByTestId("preset-summary")).toContainText("Generic name");
  await page.getByLabel(/^Name/).first().fill("Shifa Pharmacy");
  await page.getByRole("button", { name: "Create shop" }).click();
  // Owner name and phone are required.
  await expect(page.getByText("Required").first()).toBeVisible();
  const ownerCard = page.getByTestId("first-owner");
  await ownerCard.getByLabel(/^Name/).fill("Nasrin Akter");
  await ownerCard.getByLabel(/^Phone/).fill("+8801800000001");
  await page.getByRole("button", { name: "Create shop" }).click();
  await expect(page).toHaveURL(/\/platform\/shops\/s-new$/);
  expect(create).toEqual([
    {
      name: "Shifa Pharmacy",
      shop_type_id: "t-pharmacy",
      timezone: "Asia/Dhaka",
      default_language: "bn",
      currency_code: "BDT",
      first_owner: { full_name: "Nasrin Akter", phone: "+8801800000001" },
    },
  ]);
});

test("shop detail: owners and add owner", async ({ page }) => {
  await stub(page, "platform/shops/s1", 200, DETAIL, "GET");
  const add = await capture(page, "platform/shops/s1/owners", 201, {
    membership_id: "m",
    shop_id: "s1",
    user_id: "u2",
  });
  await page.goto("/platform/shops/s1");
  await expect(page.getByRole("heading", { name: "Demo Grocery" })).toBeVisible();
  await expect(page.getByTestId("owners")).toContainText("Karim Owner");
  const form = page.locator("form").filter({ hasText: "Add owner" });
  await form.getByLabel(/^Name/).fill("Second Owner");
  await form.getByLabel(/^Phone/).fill("+8801900000002");
  await form.getByRole("button", { name: "Add owner" }).click();
  await expect(page.getByText("Owner added.")).toBeVisible();
  expect(add).toEqual([{ full_name: "Second Owner", phone: "+8801900000002" }]);
});

test("shop type presets: invalid JSON blocks saving", async ({ page }) => {
  const update = await capture(page, "platform/shop-types/t-grocery", 200, TYPES[0], "PATCH");
  await page.goto("/platform/shop-types");
  await expect(page.getByTestId("preset-grocery")).toContainText("Weighed items");
  await page.getByTestId("preset-grocery").getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Default settings (JSON)").fill("{ broken");
  await expect(dialog.getByText("Not valid JSON")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await dialog.getByLabel("Default settings (JSON)").fill('{"return_days": 10}');
  await dialog.getByRole("checkbox", { name: "Loyalty" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(update[0]).toMatchObject({
    name: "Grocery",
    default_modules: { weighted: true, credit_sales: true, loyalty: true, batch_expiry: false },
    default_settings: { return_days: 10 },
  });
});
