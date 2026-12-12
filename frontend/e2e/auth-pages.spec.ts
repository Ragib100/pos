import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { capture, envelope, stub } from "./helpers/api";

// F2-01 part 1: sign-in (PG-01), my account (PG-06), terms (PG-76).

const membership = (id: string, branches: { id: string; name: string }[], registers = []) => ({
  membership_id: id,
  shop: { id: `s-${id}`, name: `Shop ${id}`, type: "grocery" },
  role: { id: "r1", name: "Cashier" },
  all_branches: false,
  branches,
  registers,
});
const user = {
  id: "u1",
  full_name: "Rahim Uddin",
  phone: "+8801711000001",
  is_platform_admin: false,
  must_change_password: false,
};

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test.describe("sign in (PG-01)", () => {
  test("one shop and one branch: the context is chosen and the user lands", async ({ page }) => {
    await stub(page, "auth/login", 200, {
      user,
      memberships: [membership("m1", [{ id: "b1", name: "Mirpur" }])],
      needs_context: true,
    });
    const context = await capture(page, "auth/context", 200, makeMe());
    await stub(page, "auth/me", 200, makeMe());

    await page.goto("/login?next=%2Fpos");
    await page.getByLabel("Phone or email").fill("01711000001");
    await page.getByLabel("Password").fill("secret-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/pos$/);
    expect(context).toEqual([{ membership_id: "m1", branch_id: "b1", register_id: null }]);
  });

  test("several shops go to the context choice; platform admins to /platform/shops", async ({
    page,
  }) => {
    await stub(page, "auth/login", 200, {
      user,
      memberships: [
        membership("m1", [{ id: "b1", name: "A" }]),
        membership("m2", [{ id: "b2", name: "B" }]),
      ],
      needs_context: true,
    });
    await stub(page, "auth/me", 200, makeMe({ context: null }));
    await stub(page, "auth/memberships", 200, []);
    await page.goto("/login");
    await page.getByLabel("Phone or email").fill("a");
    await page.getByLabel("Password").fill("b");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/select-context$/);

    await page.unroute("**/api/v1/auth/login");
    await stub(page, "auth/login", 200, {
      user: { ...user, is_platform_admin: true },
      memberships: [],
      needs_context: false,
    });
    await page.goto("/login");
    await page.getByLabel("Phone or email").fill("a");
    await page.getByLabel("Password").fill("b");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/platform\/shops$/);
  });

  test("shows wrong-password and locked-account messages (D-043)", async ({ page }) => {
    await stub(
      page,
      "auth/login",
      401,
      envelope("AUTH_INVALID_CREDENTIALS", "Wrong phone, email or password."),
    );
    await page.goto("/login");
    await page.getByLabel("Phone or email").fill("a");
    await page.getByLabel("Password").fill("b");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Wrong phone, email or password.")).toBeVisible();

    await page.unroute("**/api/v1/auth/login");
    await stub(
      page,
      "auth/login",
      423,
      envelope("AUTH_LOCKED", "Locked", { locked_until: "2026-12-12T08:30:00Z" }),
    );
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/Too many wrong passwords\. Try again after/)).toBeVisible();
    await expect(
      page.getByText("Ask your shop owner to reset it.", { exact: false }),
    ).toBeVisible();
  });
});

test.describe("my account (PG-06)", () => {
  test("a temporary password shows only the change form, then goes on (D-063)", async ({
    page,
  }) => {
    await stub(page, "auth/me", 200, makeMe({ user: { must_change_password: true } }));
    const change = await capture(page, "auth/change-password", 204);
    await page.goto("/pos");
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await expect(page.getByText("Terminal PIN")).toHaveCount(0);

    await page.getByLabel("Current password").fill("temp-1234");
    await page.getByLabel(/^New password/).fill("my-own-pass");
    await page.getByLabel("Repeat the new password").fill("different");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("The two passwords are not the same")).toBeVisible();

    await page.unroute("**/api/v1/auth/me");
    await stub(page, "auth/me", 200, makeMe());
    await page.getByLabel("Repeat the new password").fill("my-own-pass");
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page).toHaveURL(/\/pos$/);
    expect(change).toEqual([{ current_password: "temp-1234", new_password: "my-own-pass" }]);
  });

  test("sets the terminal PIN and logs out everywhere", async ({ page }) => {
    await stub(page, "auth/me", 200, makeMe());
    const pin = await capture(page, "auth/pin", 204, undefined, "PUT");
    const everywhere = await capture(page, "auth/logout-all", 204);
    await page.goto("/account");
    await expect(page.getByText("Rahim Uddin")).toBeVisible();
    await page.getByLabel("Current password").nth(1).fill("pass");
    await page.getByLabel("New PIN").fill("12");
    await page.getByRole("button", { name: "Save PIN" }).click();
    await expect(page.getByText("Use 4 to 6 digits")).toBeVisible();
    await page.getByLabel("New PIN").fill("4321");
    await page.getByRole("button", { name: "Save PIN" }).click();
    await expect(page.getByText("PIN saved.")).toBeVisible();
    expect(pin).toEqual([{ current_password: "pass", pin: "4321" }]);

    await page.getByRole("button", { name: "Log out everywhere" }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(everywhere).toHaveLength(1);
  });
});

test.describe("terms (PG-76, D-067)", () => {
  test("an owner accepts the current version and goes on", async ({ page }) => {
    const me = makeMe({
      context: { role: { id: "o", name: "Owner", max_discount_percent: "100.00", is_owner: true } },
    });
    me.context!.shop.terms_accepted = false;
    await stub(page, "auth/me", 200, me);
    const accepted = await page.route("**/api/v1/shop/terms-acceptance", async (route) => {
      expect(route.request().postDataJSON()).toEqual({ terms_version: "2026-12-draft" });
      await page.unroute("**/api/v1/auth/me");
      await stub(page, "auth/me", 200, makeMe());
      await route.fulfill({ status: 204, body: "" });
    });
    void accepted;
    await page.goto("/pos");
    await expect(page).toHaveURL(/\/terms$/);
    const button = page.getByRole("button", { name: "Accept and continue" });
    await expect(button).toBeDisabled();
    await page.getByRole("checkbox").check();
    await button.click();
    await expect(page).toHaveURL(/\/pos$/);
  });

  test("other members wait for the owner", async ({ page }) => {
    const me = makeMe();
    me.context!.shop.terms_accepted = false;
    await stub(page, "auth/me", 200, me);
    await page.goto("/terms");
    await expect(page.getByRole("heading", { name: "Waiting for the shop owner" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Accept and continue" })).toHaveCount(0);
  });
});
