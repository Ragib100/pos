import { expect, test, type Page } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";

// F1-01 integration tests: device setup (PG-03), PIN sign-in (PG-04), context choice (PG-02) and
// the screen lock (PG-05), through the Next.js proxy and its device cookie.

const DEVICE = {
  shop: { id: "s1", name: "Demo Grocery" },
  branch: { id: "b1", name: "Mirpur" },
  register: { id: "r1", name: "Counter 1" },
};

async function json(page: Page, url: string, status: number, body: unknown) {
  await page.route(url, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: body === null ? "" : JSON.stringify(body),
    }),
  );
}

const envelope = (code: string, details = {}) => ({
  error: { code, message: code, details },
});

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test.describe("device setup (PG-03)", () => {
  test("checks the code, stores it in an httpOnly cookie and opens PIN sign-in", async ({
    page,
    context,
  }) => {
    let checkedCode: string | undefined;
    await page.route("**/api/v1/auth/device/check", async (route) => {
      checkedCode = route.request().headers()["x-device-id"];
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(DEVICE) });
    });
    await json(page, "**/api/v1/auth/terminal/staff", 200, []);

    await page.goto("/pos/setup-device");
    await expect(page.getByText("This device is not set up as a register yet.")).toBeVisible();
    await page.getByLabel("Device code").fill("  dev-code-123456  ");
    await page.getByRole("button", { name: "Check code" }).click();
    expect(checkedCode).toBe("dev-code-123456");
    await expect(page.getByTestId("device-summary").first()).toContainText("Counter 1");

    await page.getByRole("button", { name: "Use this device" }).click();
    await expect(page).toHaveURL(/\/pos\/pin$/);
    const cookie = (await context.cookies()).find((c) => c.name === "pos_device");
    expect(cookie).toMatchObject({ value: "dev-code-123456", httpOnly: true, sameSite: "Strict" });
  });

  test("an unknown code shows a message and stores nothing", async ({ page, context }) => {
    await json(page, "**/api/v1/auth/device/check", 404, envelope("NOT_FOUND"));
    await page.goto("/pos/setup-device");
    await page.getByLabel("Device code").fill("wrong-code-1");
    await page.getByRole("button", { name: "Check code" }).click();
    await expect(page.getByText(/This code is not valid/)).toBeVisible();
    expect((await context.cookies()).some((c) => c.name === "pos_device")).toBe(false);
  });

  test("the device route refuses cross-site requests", async ({ request }) => {
    const response = await request.post("/terminal-device", {
      data: { code: "dev-code-123456" },
      headers: { Origin: "https://evil.example" },
    });
    expect(response.status()).toBe(403);
  });
});

test("the proxy sends the stored device code to the API as X-Device-Id", async ({
  page,
  baseURL,
}) => {
  // Without a device code, Prism rejects the call: the header is required by the contract.
  const without = await page.request.get("/api/v1/auth/terminal/staff");
  expect(without.status()).toBeGreaterThanOrEqual(400);

  const stored = await page.request.post("/terminal-device", {
    data: { code: "dev-code-123456" },
    headers: { Origin: baseURL! },
  });
  expect(stored.status()).toBe(204);
  const withCookie = await page.request.get("/api/v1/auth/terminal/staff");
  expect(withCookie.status()).toBe(200);
});

test.describe("PIN sign-in (PG-04)", () => {
  test.beforeEach(async ({ page }) => {
    await json(page, "**/api/v1/auth/device/check", 200, DEVICE);
    await json(page, "**/api/v1/auth/terminal/staff", 200, [
      { user_id: "u1", full_name: "Rahim Uddin" },
      { user_id: "u2", full_name: "Karim Mia" },
    ]);
  });

  test("tap a name, enter the PIN and land on the terminal", async ({ page }) => {
    let body: unknown;
    await page.route("**/api/v1/auth/pin-login", async (route) => {
      body = route.request().postDataJSON();
      await page.unroute("**/api/v1/auth/me");
      await json(page, "**/api/v1/auth/me", 200, makeMe());
      await route.fulfill({ contentType: "application/json", body: JSON.stringify(makeMe()) });
    });
    await page.goto("/pos/pin");
    await expect(page.getByTestId("pin-device")).toHaveText("Demo Grocery · Mirpur · Counter 1");
    await page.getByRole("button", { name: "Rahim Uddin" }).click();
    await expect(page.getByRole("heading", { name: "Enter your PIN, Rahim Uddin" })).toBeVisible();
    // The keypad takes focus: a PIN can be typed straight away.
    await page.keyboard.type("4321");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/pos$/);
    expect(body).toEqual({ user_id: "u1", pin: "4321" });
  });

  test("shows the wrong-PIN and locked messages (D-043)", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/v1/auth/pin-login", (route) =>
      route.fulfill({
        status: calls++ === 0 ? 401 : 423,
        contentType: "application/json",
        body: JSON.stringify(
          calls === 1
            ? envelope("AUTH_INVALID_CREDENTIALS")
            : envelope("AUTH_LOCKED", { locked_until: "2026-12-12T08:30:00Z" }),
        ),
      }),
    );
    await page.goto("/pos/pin");
    await page.getByRole("button", { name: "Karim Mia" }).click();
    await page.keyboard.type("0000");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Wrong PIN. Try again.")).toBeVisible();
    await page.keyboard.type("0000");
    await page.keyboard.press("Enter");
    await expect(page.getByText(/Too many wrong PINs\. Try again after/)).toBeVisible();
  });

  test("a device that is not set up offers setup and password sign-in", async ({ page }) => {
    await page.unroute("**/api/v1/auth/terminal/staff");
    await json(page, "**/api/v1/auth/terminal/staff", 404, envelope("NOT_FOUND"));
    await page.goto("/pos/pin");
    await expect(page.getByText("This device is not set up as a register.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Set up this device" })).toHaveAttribute(
      "href",
      "/pos/setup-device",
    );
    await expect(page.getByRole("link", { name: "Use password instead" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});

test("choose shop, branch and register (PG-02), remembered for next time", async ({ page }) => {
  await json(page, "**/api/v1/auth/me", 200, makeMe({ context: null }));
  await json(page, "**/api/v1/auth/memberships", 200, [
    {
      membership_id: "m1",
      shop: { id: "s1", name: "Demo Grocery", type: "grocery" },
      role: { id: "r1", name: "Cashier" },
      all_branches: false,
      branches: [
        { id: "b1", name: "Mirpur" },
        { id: "b2", name: "Uttara" },
      ],
      registers: [
        { id: "reg1", name: "Counter 1", branch_id: "b1" },
        { id: "reg2", name: "Counter 2", branch_id: "b2" },
        { id: "reg3", name: "Counter 3", branch_id: "b2" },
      ],
    },
    {
      membership_id: "m2",
      shop: { id: "s2", name: "Demo Pharmacy", type: "pharmacy" },
      role: { id: "r2", name: "Manager" },
      all_branches: true,
      branches: [{ id: "b9", name: "Dhanmondi" }],
      registers: [],
    },
  ]);
  let body: unknown;
  await page.route("**/api/v1/auth/context", async (route) => {
    body = route.request().postDataJSON();
    await page.unroute("**/api/v1/auth/me");
    await json(page, "**/api/v1/auth/me", 200, makeMe());
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(makeMe()) });
  });

  await page.goto("/pos");
  await expect(page).toHaveURL(/\/select-context$/);
  await page.getByText("Demo Grocery").click();
  await page.getByLabel("Branch").selectOption({ label: "Uttara" });
  await expect(page.getByLabel("Register").locator("option")).toHaveText([
    "No register (back office)",
    "Counter 2",
    "Counter 3",
  ]);
  await page.getByLabel("Register").selectOption({ label: "Counter 3" });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/pos$/);
  expect(body).toEqual({ membership_id: "m1", branch_id: "b2", register_id: "reg3" });

  // Next time the same choice is filled in.
  await page.unroute("**/api/v1/auth/me");
  await json(page, "**/api/v1/auth/me", 200, makeMe({ context: null }));
  await page.goto("/select-context");
  await expect(page.getByLabel("Branch")).toHaveValue("b2");
  await expect(page.getByLabel("Register")).toHaveValue("reg3");
});

test.describe("screen lock (PG-05)", () => {
  test.beforeEach(async ({ page }) => {
    await json(page, "**/api/v1/auth/me", 200, makeMe());
  });

  test("Lock covers the screen, survives a refresh and unlocks with the PIN", async ({ page }) => {
    let pin: unknown;
    await page.route("**/api/v1/auth/verify-pin", async (route) => {
      pin = route.request().postDataJSON();
      await route.fulfill({ status: 204, body: "" });
    });
    await page.goto("/pos");
    await page.getByRole("button", { name: "Lock" }).click();
    const lock = page.getByRole("dialog", { name: "Screen locked" });
    await expect(lock).toBeVisible();

    await page.reload();
    await expect(lock).toBeVisible();
    await page.keyboard.type("1234");
    await page.keyboard.press("Enter");
    await expect(lock).toBeHidden();
    expect(pin).toEqual({ pin: "1234" });
  });

  test("locks by itself after 5 idle minutes", async ({ page }) => {
    await page.clock.install();
    await page.goto("/pos");
    await expect(page.getByTestId("context-shop")).toBeVisible();
    await page.clock.fastForward("05:01");
    await expect(page.getByRole("dialog", { name: "Screen locked" })).toBeVisible();
  });
});
