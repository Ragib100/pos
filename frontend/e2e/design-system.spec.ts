import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";

// F2-00 integration tests: the shared building blocks in a real browser (D-030).
// /design-system sits in the back office, so it needs a signed-in session (auth.me).

test.beforeEach(async ({ context, page }) => {
  await context.clearCookies();
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(makeMe()) }),
  );
});

test("opens in Bangla and switches to English, keeping the choice", async ({ page }) => {
  await page.goto("/design-system");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ডিজাইন সিস্টেম");
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.getByTestId("number-money")).toHaveText("৳১২,৩৪,৫৬৭.৫০");

  await page.getByRole("button", { name: "ভাষা" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Design system");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByTestId("number-money")).toHaveText("৳12,34,567.50");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Design system");
});

test.describe("in English", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  });

  test("marks the current page in the navigation", async ({ page }) => {
    await page.goto("/design-system");
    await expect(page.getByRole("link", { name: "Sales counter" })).toHaveAttribute("href", "/pos");
    await expect(page.locator("[aria-current=page]")).toHaveCount(0);
  });

  test("the PIN keypad works by keyboard", async ({ page }) => {
    await page.goto("/design-system");
    await page.getByRole("group", { name: "PIN" }).focus();
    await page.keyboard.type("2580");
    await page.keyboard.press("Enter");
    await expect(page.getByText("PIN accepted (4 digits)")).toBeVisible();
  });

  test("the generated form shows field errors, then submits", async ({ page }) => {
    await page.goto("/design-system");
    await page.getByRole("button", { name: "Save" }).click();
    const genericName = page.getByLabel("Generic name");
    await expect(genericName).toHaveAttribute("aria-invalid", "true");

    await genericName.fill("Paracetamol");
    await page.getByLabel("Strength (mg)").fill("৫০০");
    await page.getByLabel("Fabric").selectOption("cotton");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("form-result")).toContainText('"strength_mg":"500"');
  });

  test("the table loads more rows on request", async ({ page }) => {
    await page.goto("/design-system");
    const rows = page.getByRole("table").locator("tbody tr");
    await expect(rows).toHaveCount(3);
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(rows).toHaveCount(5);
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  });

  test("touch controls are at least 48px tall", async ({ page }) => {
    await page.goto("/design-system");
    const box = await page.getByRole("button", { name: "Open shift" }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(48);
  });
});
