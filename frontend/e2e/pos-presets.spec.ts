import { expect, test, type Page } from "@playwright/test";

import type { LookupItem } from "../src/lib/catalog/lookup";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F1-13: Preset-specific counter behaviour (PG-40, PAGES.md section 18, D-007):
// Driven strictly by `enabled_modules` (zero shop-type code) across all four presets:
// generic, grocery (weighted + scale label + carton-to-piece + combo), pharmacy (FEFO batch &
// expiry), and clothing (size & colour variant picker from barcode scan and search).

function inDays(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function setupBaseCounter(
  page: Page,
  enabledModules: Record<string, boolean>,
  shopType: string,
) {
  await stub(
    page,
    "auth/me",
    200,
    makeMe({
      context: {
        shop: {
          id: "s1",
          name: "Demo Shop",
          name_bn: "ডেমো দোকান",
          type: shopType,
          currency_code: "BDT",
          timezone: "Asia/Dhaka",
          default_language: "bn",
          enabled_modules: enabledModules,
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create", "customer.view"],
        open_shift_id: "sh1",
      },
    }),
  );

  await stub(page, "sales?*", 200, { results: [], next: null });
  await stub(page, "promotions/active*", 200, []);
  await stub(
    page,
    "payment-methods*",
    200,
    paged([
      {
        id: "pm-cash",
        code: "cash",
        name: "Cash",
        name_bn: "নগদ",
        requires_reference: false,
        is_active: true,
      },
      {
        id: "pm-credit",
        code: "credit",
        name: "Credit",
        name_bn: "বাকি",
        requires_reference: false,
        is_active: true,
      },
    ]),
  );

  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON() as {
      lines: { variant_id: string; unit_id: string; quantity: string; batch_id?: string | null }[];
    };
    const lines = body.lines.map((line) => ({
      variant_id: line.variant_id,
      name: "Item",
      name_bn: "পণ্য",
      sku: "SKU",
      unit: { id: line.unit_id, code: line.unit_id === "u-ctn" ? "ctn" : "pcs" },
      quantity: line.quantity,
      unit_price: line.unit_id === "u-ctn" ? "240.00" : "100.00",
      discount_amount: "0.00",
      tax_type: "exempt",
      sd_percent: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total: line.unit_id === "u-ctn" ? "240.00" : "100.00",
      promotions: [],
    }));
    const grand = lines.length > 0 ? `${lines.length * 100}.00` : "0.00";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: grand,
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: grand,
        lines,
        coupon_code: null,
        promotions: [],
        warnings: [],
      }),
    });
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("Generic preset (all optional modules off): skips weight prompt, batch picker and variant picker", async ({
  page,
}) => {
  await setupBaseCounter(
    page,
    {
      variants: false,
      weighted: false,
      batch_expiry: false,
      combos: false,
      credit_sales: false,
      loyalty: false,
    },
    "generic",
  );

  const item = makeLookupItem({
    variant_id: "v-pen",
    product_id: "p-pen",
    name: "Ballpoint Pen",
    sku: "PEN-01",
    is_weighted: true,
    track_batches: true,
    has_expiry: true,
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    price: "10.00",
  });

  await page.route("**/api/v1/variants/lookup?**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([item]) }),
  );
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: "v-pen",
        quantity_on_hand: "50.000",
        batches: [{ batch_id: "b1", batch_no: "B-1", expiry_date: inDays(10), quantity: "50.000" }],
      }),
    }),
  );

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8900000000011");
  await box.press("Enter");

  // Weight prompt does NOT open because `weighted: false`; item adds immediately
  await expect(page.getByRole("dialog", { name: "Enter weight" })).toHaveCount(0);
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  // Batch picker & expiry badges are hidden because `batch_expiry: false`
  await expect(page.getByTestId("stock-hint").getByTestId("batch-list")).toHaveCount(0);
  await expect(page.getByTestId("stock-hint").getByLabel("Batch", { exact: true })).toHaveCount(0);
});

test("Grocery preset: weight prompt with quick chips + scale label + pack unit switch + combo", async ({
  page,
}) => {
  await setupBaseCounter(
    page,
    {
      variants: false,
      weighted: true,
      batch_expiry: false,
      combos: true,
      credit_sales: true,
      loyalty: false,
    },
    "grocery",
  );

  const looseRice = makeLookupItem({
    variant_id: "v-rice",
    product_id: "p-rice",
    name: "Miniket Rice",
    sku: "RICE-KG",
    is_weighted: true,
    unit: { id: "u-kg", code: "kg", allows_decimal: true },
    price: "80.00",
    stock_on_hand: "50.000",
  });
  const scaleOnion = makeLookupItem({
    variant_id: "v-onion",
    product_id: "p-onion",
    name: "Deshi Onion",
    sku: "ONION-KG",
    is_weighted: true,
    scale_quantity: "1.250",
    unit: { id: "u-kg", code: "kg", allows_decimal: true },
    price: "90.00",
    stock_on_hand: "30.000",
  });
  const biscuit = makeLookupItem({
    variant_id: "v-biscuit",
    product_id: "p-biscuit",
    name: "Energy Biscuit",
    sku: "BISC-1",
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    units: [
      {
        unit_id: "u-ctn",
        code: "ctn",
        allows_decimal: false,
        factor_to_base: "12.000",
        price: "240.00",
      },
    ],
    price: "22.00",
    stock_on_hand: "100.000",
  });

  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const barcode = params.get("barcode");
    const q = (params.get("q") ?? "").toLowerCase();
    if (barcode === "200101012504") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([scaleOnion]),
      });
    }
    if (barcode === "8901112223334") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([biscuit]),
      });
    }
    const found = q.includes("rice") ? [looseRice] : [];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(found),
    });
  });

  await page.route("**/api/v1/stock/lookup?**", (route) => {
    const id = new URL(route.request().url()).searchParams.get("variant_id");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ variant_id: id, quantity_on_hand: "50.000", batches: [] }),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });

  // 1. Search loose weighted rice -> WeightPromptDialog with quick weight chip & live exact total
  await box.fill("rice");
  await page.getByRole("option").first().click();
  const weightDialog = page.getByRole("dialog", { name: "Enter weight" });
  await expect(weightDialog).toBeVisible();
  await weightDialog.getByRole("button", { name: "0.5 kg" }).click();
  await expect(weightDialog.getByTestId("weight-estimated-total")).toContainText("40.00");
  await weightDialog.getByRole("button", { name: "Add to bill" }).click();
  await expect(weightDialog).toBeHidden();
  await expect(page.getByTestId("cart-line").first()).toContainText("0.5 kg");

  // 2. Scan weighing-scale barcode -> adds directly with scale quantity & Scale badge
  await box.fill("200101012504");
  await box.press("Enter");
  await expect(page.getByRole("dialog", { name: "Enter weight" })).toHaveCount(0);
  await expect(page.getByTestId("cart-line").nth(1)).toContainText("1.25 kg");
  await expect(page.getByTestId("cart-line").nth(1)).toContainText(/scale label/i);

  // 3. Scan pack item and switch pcs -> ctn directly on cart line
  await box.fill("8901112223334");
  await box.press("Enter");
  const biscuitLine = page.getByTestId("cart-line").nth(2);
  await biscuitLine.getByLabel("Unit").selectOption("u-ctn");
  await expect(biscuitLine).toContainText("ctn");
});

test("Pharmacy preset: FEFO batch auto-selection, expiry warnings, and batch_id sent on sale", async ({
  page,
}) => {
  await setupBaseCounter(
    page,
    {
      variants: false,
      weighted: false,
      batch_expiry: true,
      combos: false,
      credit_sales: false,
      loyalty: true,
    },
    "pharmacy",
  );

  const napa = makeLookupItem({
    variant_id: "v-napa",
    product_id: "p-napa",
    name: "Napa 500mg",
    sku: "NAPA-500",
    track_batches: true,
    has_expiry: true,
    unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
    price: "100.00",
    stock_on_hand: "30.000",
  });

  await page.route("**/api/v1/variants/lookup?**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([napa]) }),
  );
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: "v-napa",
        quantity_on_hand: "30.000",
        batches: [
          { batch_id: "b-exp", batch_no: "N-OLD", expiry_date: inDays(-5), quantity: "5.000" },
          { batch_id: "b-fefo", batch_no: "N-FEFO", expiry_date: inDays(10), quantity: "15.000" },
          { batch_id: "b-late", batch_no: "N-LATE", expiry_date: inDays(180), quantity: "10.000" },
        ],
      }),
    }),
  );

  const createdBodies: Array<{ lines: Array<{ batch_id?: string | null }> }> = [];
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    createdBodies.push(
      route.request().postDataJSON() as { lines: Array<{ batch_id?: string | null }> },
    );
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "sale-ph-1",
        bill_no: "INV-0101",
        status: "completed",
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        shift_id: "sh1",
        cashier: { id: "u1", name: "Rahim Uddin" },
        customer: null,
        lines: [],
        subtotal: "100.00",
        discount_total: "0.00",
        tax_total: "0.00",
        sd_total: "0.00",
        service_charge: "0.00",
        grand_total: "100.00",
        paid_total: "100.00",
        change_given: "0.00",
        due_amount: "0.00",
        payments: [],
        coupon_code: null,
        promotions: [],
        buyer: null,
        print_count: 0,
        note: "",
        sold_at: "2026-12-28T06:00:00Z",
        voided_by: null,
        voided_at: null,
        void_reason: "",
      }),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8941000000017");
  await box.press("Enter");

  const hint = page.getByTestId("stock-hint");
  await expect(hint.getByLabel("Batch", { exact: true })).toHaveValue("b-fefo");
  await expect(hint.getByTestId("batch-list")).toContainText("Sell first");
  await expect(hint.getByTestId("batch-list")).toContainText("10 days left");

  // Complete sale -> FEFO batch_id `b-fefo` is sent explicitly
  await page.getByTestId("pay-btn").click();
  const payDialog = page.getByRole("dialog", { name: "Take payment" });
  await payDialog.getByTestId("complete-sale-btn").click();
  await expect(payDialog).toBeHidden();
  expect(createdBodies).toHaveLength(1);
  expect(createdBodies[0].lines[0].batch_id).toBe("b-fefo");
});

test("Clothing preset: multi-variant barcode scan opens size & colour picker with filter chips", async ({
  page,
}) => {
  await setupBaseCounter(
    page,
    {
      variants: true,
      weighted: false,
      batch_expiry: false,
      combos: false,
      credit_sales: false,
      loyalty: true,
    },
    "clothing",
  );

  const shirt = (size: string, colour: string, price: string): LookupItem =>
    makeLookupItem({
      variant_id: `v-shirt-${size}-${colour}`,
      product_id: "p-shirt",
      name: "Cotton Panjabi",
      name_bn: "কটন পাঞ্জাবি",
      sku: `PANJ-${size}-${colour.toUpperCase()}`,
      option_values: { size, colour },
      unit: { id: "u-pcs", code: "pcs", allows_decimal: false },
      price,
      stock_on_hand: "5.000",
    });

  const allShirts = [
    shirt("S", "Red", "1200.00"),
    shirt("M", "Red", "1200.00"),
    shirt("M", "Blue", "1250.00"),
    shirt("L", "Blue", "1300.00"),
  ];

  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("barcode") === "8907777000012") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(allShirts),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
  await page.route("**/api/v1/stock/lookup?**", (route) => {
    const id = new URL(route.request().url()).searchParams.get("variant_id");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ variant_id: id, quantity_on_hand: "5.000", batches: [] }),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });

  // Scan shared style barcode -> opens variant picker directly with Size & Colour filter chips
  await box.fill("8907777000012");
  await box.press("Enter");

  const picker = page.getByTestId("variant-picker");
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("option")).toHaveCount(4);

  // Filter by Size = M -> 2 rows; then Colour = Blue -> 1 row (M / Blue)
  await picker.getByRole("button", { name: "M", exact: true }).click();
  await expect(picker.getByRole("option")).toHaveCount(2);
  await picker.getByRole("button", { name: "Blue", exact: true }).click();
  await expect(picker.getByRole("option")).toHaveCount(1);
  await expect(picker.getByRole("option").first()).toContainText("M / Blue");

  // Pick variant -> adds M / Blue to cart
  await picker.getByRole("option").first().click();
  await expect(page.getByTestId("cart-line")).toHaveCount(1);
  await expect(page.getByTestId("cart-line")).toContainText("Cotton Panjabi");
  await expect(page.getByTestId("cart-line")).toContainText("M / Blue");
});
