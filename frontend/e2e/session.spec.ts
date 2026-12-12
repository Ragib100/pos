import { expect, test, type Page } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";

// F1-00 integration tests: the app shell, through the Next.js proxy. Prism serves
// contracts/schema.yml (health, log out); auth.me is answered per test with contract-shaped data,
// because Prism's generated values are not a usable session.

const envelope = (code: string, message = code, requestId?: string) => ({
  error: { code, message, details: {}, ...(requestId ? { request_id: requestId } : {}) },
});

async function stubMe(page: Page, status: number, body: unknown) {
  await page.unroute("**/api/v1/auth/me");
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

test.beforeEach(async ({ context, page }) => {
  await context.clearCookies();
  await stubMe(page, 200, makeMe({ permissions: ["sale.create", "customer.view"] }));
});

test("a cashier session lands on the terminal with its context in the toolbar", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/pos$/);
  await expect(page.getByTestId("context-shop")).toHaveText("ডেমো মুদি দোকান");
  await expect(page.getByText("Counter 1")).toBeVisible();
  await expect(page.getByText("কোনো শিফট চালু নেই")).toBeVisible();
});

test("an ended session goes to sign-in and remembers the page", async ({ page }) => {
  await stubMe(page, 401, envelope("AUTH_SESSION_ENDED"));
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fdashboard$/);
});

test("an ended session on the terminal goes back to PIN sign-in", async ({ page }) => {
  await stubMe(page, 401, envelope("AUTH_SESSION_ENDED"));
  await page.goto("/pos");
  await expect(page).toHaveURL(/\/pos\/pin$/);
});

test("a temporary password allows only the password change (D-063)", async ({ page }) => {
  await stubMe(page, 403, envelope("AUTH_PASSWORD_CHANGE_REQUIRED"));
  await page.goto("/pos");
  await expect(page).toHaveURL(/\/account$/);
});

test("a shop without accepted terms goes to the terms page (D-067)", async ({ page }) => {
  const me = makeMe();
  me.context!.shop.terms_accepted = false;
  await stubMe(page, 200, me);
  await page.goto("/pos");
  await expect(page).toHaveURL(/\/terms$/);
});

test("a server error shows its request ID and can be retried", async ({ page }) => {
  await stubMe(page, 503, envelope("UNAVAILABLE", "Down", "req-503"));
  await page.goto("/pos");
  await expect(page.getByText("req-503")).toBeVisible({ timeout: 10_000 });
  await stubMe(page, 200, makeMe());
  await page.getByRole("button", { name: "আবার চেষ্টা করুন" }).click();
  await expect(page.getByTestId("context-shop")).toBeVisible();
});

test.describe("in English", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  });

  test("the back office hides menu items the role may not use", async ({ page }) => {
    await page.goto("/admin/dashboard");
    await expect(page.getByTestId("context-shop")).toHaveText("Demo Grocery");
    const nav = page.getByRole("navigation");
    await expect(nav.getByRole("link")).toHaveText(["Customers"]);
    await expect(page.getByRole("link", { name: "Sales counter" })).toBeVisible();
  });

  test("the keyboard help opens with Ctrl + /", async ({ page }) => {
    await page.goto("/pos");
    await expect(page.getByTestId("context-shop")).toBeVisible();
    await page.keyboard.press("Control+/");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Show keyboard shortcuts")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("log out on the terminal calls auth.logout and goes to PIN sign-in", async ({ page }) => {
    await page.goto("/pos");
    const logout = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/auth/logout") && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Log out" }).click();
    expect((await logout).status()).toBeLessThan(500);
    await expect(page).toHaveURL(/\/pos\/pin$/);
  });
});
