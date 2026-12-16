import { expect, test, type Page } from "@playwright/test";

import type { LookupItem } from "../src/lib/catalog/lookup";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { stub } from "./helpers/api";

// F1-02: the search and scan box of the sales screen (PG-40) through the Next.js proxy.
// `variants.lookup` is not in contracts/schema.yml yet (B1-02), so it is answered here.

const rice = makeLookupItem();
const sack = makeLookupItem({
  units: [
    {
      unit_id: "u-sack",
      code: "sack",
      allows_decimal: false,
      factor_to_base: "25.000",
      price: "1900.00",
    },
  ],
  barcode_unit_id: "u-sack",
});
const polo = (size: string, price: string) =>
  makeLookupItem({
    variant_id: `v-polo-${size}`,
    product_id: "p-polo",
    name: "Polo Shirt",
    name_bn: "পোলো শার্ট",
    sku: `POLO-${size}`,
    option_values: { size },
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    price,
    stock_on_hand: "3.000",
  });

/** Answers lookups and records each query string. */
async function catalog(
  page: Page,
  byText: LookupItem[],
  byBarcode: Record<string, LookupItem> = {},
) {
  const seen: URLSearchParams[] = [];
  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    seen.push(params);
    const barcode = params.get("barcode");
    const q = (params.get("q") ?? "").toLowerCase();
    const items =
      barcode !== null
        ? byBarcode[barcode]
          ? [byBarcode[barcode]]
          : []
        : byText.filter((i) => `${i.name} ${i.name_bn} ${i.sku}`.toLowerCase().includes(q));
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(items) });
  });
  return seen;
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  // Selling needs an open shift (F1-04).
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  // The sales screen checks stock, held bills, and live totals (F1-03, F1-05).
  await page.route("**/api/v1/stock/lookup?**", (route) => {
    const variantId = new URL(route.request().url()).searchParams.get("variant_id");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ variant_id: variantId, quantity_on_hand: "40.000", batches: [] }),
    });
  });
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
      unit: { id: line.unit_id, code: line.unit_id === "u-sack" ? "sack" : "kg" },
      quantity: line.quantity,
      unit_price:
        line.unit_id === "u-sack" ? "1900.00" : line.variant_id === "v-polo-L" ? "690.00" : "78.00",
      discount_amount: "0.00",
      tax_type: "exempt",
      sd_percent: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total:
        line.unit_id === "u-sack" ? "1900.00" : line.variant_id === "v-polo-L" ? "690.00" : "78.00",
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

test("a scanned pack barcode is added at once in its unit, and the box is ready for the next", async ({
  page,
}) => {
  const seen = await catalog(page, [rice], { "8901234567890": sack });
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await expect(box).toBeFocused();
  // A scanner types fast and ends with Enter.
  await box.pressSequentially("8901234567890", { delay: 5 });
  await box.press("Enter");

  const cart = page.getByTestId("pos-cart");
  await expect(cart).toContainText("Miniket Rice");
  await expect(cart).toContainText("sack");
  await expect(cart).toContainText("1,900.00");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  expect(seen.map((p) => p.get("barcode"))).toEqual(["8901234567890"]);
});

test("search by name with the keyboard, the variant picker, and F3 to come back", async ({
  page,
}) => {
  await catalog(page, [polo("M", "650.00"), polo("L", "690.00"), rice]);
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("polo");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option")).toContainText("2 variants");

  await box.press("Enter");
  await expect(page.getByText("Choose a variant of Polo Shirt")).toBeVisible();
  await box.press("ArrowDown");
  await box.press("Enter");
  const cart = page.getByTestId("pos-cart");
  await expect(cart).toContainText("Polo Shirt");
  await expect(cart).toContainText("L");
  await expect(cart).toContainText("690.00");

  await page.getByTestId("pos-cart").click();
  await expect(box).not.toBeFocused();
  await page.keyboard.press("F3");
  await expect(box).toBeFocused();
});

test("an unknown code says so and nothing is added", async ({ page }) => {
  const seen = await catalog(page, [rice]);
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("4000000000000");
  await box.press("Enter");
  await expect(page.locator("[data-slot=alert]")).toHaveText(
    "No product has the barcode or SKU 4000000000000.",
  );
  await expect(page.getByTestId("pos-cart")).toContainText(
    "Scan or search for a product to start.",
  );
  expect(seen.map((p) => p.toString())).toEqual([
    "barcode=4000000000000",
    "q=4000000000000&limit=20",
  ]);
});

test("in Bangla, names, digits and a Bangla-typed barcode work", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "bn", url: baseURL! }]);
  const weighed = makeLookupItem({ is_weighted: true, scale_quantity: "0.750" });
  await catalog(page, [rice], { "2100042007505": weighed });
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "পণ্য খুঁজুন বা স্ক্যান করুন" });
  await box.fill("চাল");
  await expect(page.getByRole("option")).toContainText("মিনিকেট চাল");
  await expect(page.getByRole("option")).toContainText("৭৮.০০");

  await box.fill("২১০০০৪২০০৭৫০৫");
  await box.press("Enter");
  const cart = page.getByTestId("pos-cart");
  await expect(cart).toContainText("স্কেলের লেবেল থেকে ওজন");
  await expect(cart).toContainText("০.৭৫");
});
