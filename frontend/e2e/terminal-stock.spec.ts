import { expect, test, type Page } from "@playwright/test";

import type { LookupItem } from "../src/lib/catalog/lookup";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { stub } from "./helpers/api";

// F1-03: the stock and batch hint on the sales screen (PG-40) and the quick stock check (F4).

/** An ISO date `days` from today, so expiry labels do not depend on when the test runs. */
function inDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const napa = makeLookupItem({
  variant_id: "v-napa",
  product_id: "p-napa",
  name: "Napa 500",
  name_bn: "নাপা ৫০০",
  sku: "NAPA",
  unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
  units: [
    {
      unit_id: "u-box",
      code: "box",
      allows_decimal: false,
      factor_to_base: "100.000",
      price: "120.00",
    },
  ],
  price: "1.20",
  track_batches: true,
  has_expiry: true,
  stock_on_hand: "130.000",
});

async function catalog(
  page: Page,
  byBarcode: Record<string, LookupItem>,
  byText: LookupItem[] = [],
) {
  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const code = params.get("barcode");
    const q = (params.get("q") ?? "").toLowerCase();
    const items =
      code !== null
        ? byBarcode[code]
          ? [byBarcode[code]]
          : []
        : byText.filter((i) => `${i.name} ${i.sku}`.toLowerCase().includes(q));
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(items) });
  });
}

async function stock(
  page: Page,
  onHand: string,
  batches: { id: string; no: string; days: number; qty: string }[],
) {
  const asked: string[] = [];
  await page.route("**/api/v1/stock/lookup?**", (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("variant_id") ?? "");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: "v-napa",
        quantity_on_hand: onHand,
        batches: batches.map((b) => ({
          batch_id: b.id,
          batch_no: b.no,
          expiry_date: inDays(b.days),
          quantity: b.qty,
        })),
      }),
    });
  });
  return asked;
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  // Selling needs an open shift (F1-04).
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );
  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON() as {
      lines: { variant_id: string; unit_id: string; quantity: string }[];
    };
    const previewLines = body.lines.map((line) => ({
      variant_id: line.variant_id,
      name: "Item",
      name_bn: "পণ্য",
      sku: "SKU",
      unit: { id: line.unit_id, code: line.unit_id === "u-box" ? "box" : "pcs" },
      quantity: line.quantity,
      unit_price: line.unit_id === "u-box" ? "120.00" : "1.20",
      discount_amount: "0.00",
      tax_type: "exempt",
      sd_percent: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total: line.unit_id === "u-box" ? "120.00" : "1.20",
      promotions: [],
    }));
    const grand = previewLines[0]?.line_total ?? "0.00";
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: grand,
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: grand,
        lines: previewLines,
        coupon_code: null,
        promotions: [],
        warnings: [],
      }),
    });
  });
});

test("a scanned batch item shows stock and sells from the first batch that has not expired", async ({
  page,
}) => {
  await catalog(page, { "8941000000017": napa });
  const asked = await stock(page, "130.000", [
    { id: "old", no: "N-099", days: -3, qty: "10.000" },
    { id: "soon", no: "N-101", days: 7, qty: "20.000" },
    { id: "later", no: "N-102", days: 200, qty: "100.000" },
  ]);
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8941000000017");
  await box.press("Enter");

  const hint = page.getByTestId("stock-hint");
  await expect(hint.getByTestId("stock-on-hand")).toHaveText("130 pcs");
  const list = hint.getByTestId("batch-list");
  await expect(list.getByRole("listitem").nth(0)).toContainText("Expired");
  await expect(list.getByRole("listitem").nth(1)).toContainText("7 days left");
  await expect(list.getByRole("listitem").nth(1)).toContainText("Sell first");
  await expect(hint.getByLabel("Batch", { exact: true })).toHaveValue("soon");
  await expect(hint.getByRole("status")).toHaveCount(0);
  expect(asked).toEqual(["v-napa"]);

  await hint.getByLabel("Batch", { exact: true }).selectOption("old");
  await expect(hint.getByRole("status")).toHaveText("This batch has expired.");
});

test("a pack barcode bigger than the stock warns the cashier", async ({ page }) => {
  await catalog(page, { "8941000000024": { ...napa, barcode_unit_id: "u-box" } });
  await stock(page, "60.000", [{ id: "soon", no: "N-101", days: 90, qty: "60.000" }]);
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8941000000024");
  await box.press("Enter");
  await expect(page.getByTestId("pos-cart")).toContainText("box");
  await expect(page.getByTestId("stock-hint").getByRole("status")).toHaveText(
    "The quantity is more than the stock here.",
  );
});

test("an item with no stock here says so", async ({ page }) => {
  const rice = makeLookupItem({ stock_on_hand: "0.000" });
  await catalog(page, { "8901234567890": rice });
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ variant_id: "v-rice", quantity_on_hand: "0.000", batches: [] }),
    }),
  );
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("stock-hint").getByRole("status")).toHaveText("Out of stock here.");
});

test("F4 checks stock without adding anything to the sale", async ({ page }) => {
  await catalog(page, {}, [napa]);
  await stock(page, "130.000", [{ id: "soon", no: "N-101", days: 7, qty: "130.000" }]);
  await page.goto("/pos");
  await expect(page.getByRole("combobox", { name: "Search or scan a product" })).toBeFocused();
  await page.keyboard.press("F4");
  const dialog = page.getByRole("dialog", { name: "Check stock" });
  await expect(dialog).toBeVisible();
  const box = dialog.getByRole("combobox", { name: "Search or scan a product" });
  await expect(box).toBeFocused();
  await box.fill("napa");
  await expect(dialog.getByRole("option")).toContainText("Napa 500");
  await box.press("Enter");
  const result = dialog.getByTestId("stock-check-result");
  await expect(result).toContainText("Napa 500");
  await expect(result.getByTestId("stock-on-hand")).toHaveText("130 pcs");
  await expect(result.getByTestId("batch-list")).toContainText("Sell first");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("pos-cart")).toContainText(
    "Scan or search for a product to start.",
  );
});
