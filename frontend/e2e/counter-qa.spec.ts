import { expect, test, type Page } from "@playwright/test";

import { BILL_TARGET_MS, SCAN_TARGET_MS } from "../src/lib/terminal/perf";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F1-14: Counter performance (< 1s scan, < 3s bill), draft-bill & power-cut recovery with
// idempotent client_request_id retry, 48px touch targets & keyboard-only checkout, and
// PG-43 58mm/80mm ESC/POS hardware QA diagnostics.

const RICE = makeLookupItem({
  variant_id: "v-rice",
  product_id: "p-rice",
  name: "Miniket Rice 5kg",
  name_bn: "মিনিকেট চাল ৫ কেজি",
  sku: "RICE-5KG",
  unit: { id: "u-bag", code: "bag", allows_decimal: false },
  price: "420.00",
  stock_on_hand: "25.000",
});

const OIL = makeLookupItem({
  variant_id: "v-oil",
  product_id: "p-oil",
  name: "Soybean Oil 2L",
  name_bn: "সয়াবিন তেল ২ লিটার",
  sku: "OIL-2L",
  unit: { id: "u-btl", code: "btl", allows_decimal: false },
  price: "340.00",
  stock_on_hand: "18.000",
});

function makeCompletedSale(billNo: string, total: string) {
  return {
    id: `sale-${billNo}`,
    bill_no: billNo,
    status: "completed",
    branch: { id: "b1", name: "Mirpur" },
    register: { id: "r1", name: "Counter 1" },
    shift_id: "sh1",
    cashier: { id: "u1", name: "Rahim Uddin" },
    customer: null,
    lines: [],
    subtotal: total,
    discount_total: "0.00",
    tax_total: "0.00",
    sd_total: "0.00",
    service_charge: "0.00",
    grand_total: total,
    paid_total: total,
    change_given: "0.00",
    due_amount: "0.00",
    payments: [],
    coupon_code: null,
    promotions: [],
    buyer: null,
    print_count: 0,
    note: "",
    sold_at: "2026-12-29T06:00:00Z",
    voided_by: null,
    voided_at: null,
    void_reason: "",
  };
}

async function setupCounterStubs(page: Page) {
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
          enabled_modules: { weighted: true, combos: true, variants: false, batch_expiry: false },
          bin_number: "001234567-0101",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "10.00", is_owner: false },
        permissions: ["sale.create", "sale.discount", "customer.view"],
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
    ]),
  );

  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const code = new URL(route.request().url()).searchParams.get("barcode");
    const items = code === "8901000000011" ? [RICE] : code === "8901000000028" ? [OIL] : [];
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(items),
    });
  });

  await page.route("**/api/v1/stock/lookup?**", (route) => {
    const id = new URL(route.request().url()).searchParams.get("variant_id");
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ variant_id: id, quantity_on_hand: "25.000", batches: [] }),
    });
  });

  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON() as {
      lines: { variant_id: string; unit_id: string; quantity: string }[];
    };
    let grand = 0;
    const lines = body.lines.map((line) => {
      const unitPrice = line.variant_id === "v-oil" ? 340 : 420;
      const lineTotal = unitPrice * Number(line.quantity);
      grand += lineTotal;
      return {
        variant_id: line.variant_id,
        name: line.variant_id === "v-oil" ? OIL.name : RICE.name,
        name_bn: line.variant_id === "v-oil" ? OIL.name_bn : RICE.name_bn,
        sku: line.variant_id === "v-oil" ? OIL.sku : RICE.sku,
        unit: { id: line.unit_id, code: line.variant_id === "v-oil" ? "btl" : "bag" },
        quantity: line.quantity,
        unit_price: `${unitPrice}.00`,
        discount_amount: "0.00",
        tax_type: "exempt",
        sd_percent: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        line_total: `${lineTotal}.00`,
        promotions: [],
      };
    });
    const totalStr = `${grand}.00`;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: totalStr,
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: totalStr,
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

test("Counter performance & keyboard-only checkout: scan < 1s, bill < 3s, touch controls >= 48px", async ({
  page,
}) => {
  await setupCounterStubs(page);

  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(makeCompletedSale("INV-QA-01", "420.00")),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await expect(box).toBeFocused();

  // Measure scan-to-priced-cart latency (< 1000 ms budget)
  const billStart = Date.now();
  await box.fill("8901000000011");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("420.00");
  const scanMs = Date.now() - billStart;
  expect(scanMs).toBeLessThan(SCAN_TARGET_MS);

  // Verify touch target heights >= 48px on primary counter controls (D-023)
  for (const locator of [
    box,
    page.getByTestId("pay-btn"),
    page.getByTestId("recall-btn"),
    page.getByRole("button", { name: "Increase quantity" }),
    page.getByRole("button", { name: "Decrease quantity" }),
    page.getByRole("button", { name: "Remove item" }),
  ]) {
    const rect = await locator.boundingBox();
    expect(rect?.height ?? 0).toBeGreaterThanOrEqual(48);
  }

  // Complete bill via keyboard (F9 -> complete) and verify < 3000 ms budget
  await page.keyboard.press("F9");
  const payDialog = page.getByRole("dialog", { name: "Take payment" });
  await expect(payDialog).toBeVisible();
  await payDialog.getByTestId("complete-sale-btn").click();
  await expect(payDialog).toBeHidden();
  const billMs = Date.now() - billStart;
  expect(billMs).toBeLessThan(BILL_TARGET_MS);
});

test("Power-cut draft recovery and idempotent client_request_id retry after network drop (D-032)", async ({
  page,
}) => {
  await setupCounterStubs(page);

  const requestIds: string[] = [];
  let attempt = 0;
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as { client_request_id: string };
    requestIds.push(body.client_request_id);
    attempt += 1;
    // Simulate transient server/network failure on first submit
    if (attempt === 1) {
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "SERVER_ERROR", message: "Temporary outage", details: {} },
        }),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(makeCompletedSale("INV-QA-02", "760.00")),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901000000011");
  await box.press("Enter");
  await expect(page.getByTestId("cart-line")).toHaveCount(1);

  await box.fill("8901000000028");
  await box.press("Enter");
  await expect(page.getByTestId("cart-line")).toHaveCount(2);
  await expect(page.getByTestId("pos-grand-total")).toContainText("760.00");

  // Simulate abrupt power cut / browser crash & reopen
  await page.goto("about:blank");
  await page.goto("/pos");

  // Both scanned items and totals survive in IndexedDB
  await expect(page.getByTestId("cart-line")).toHaveCount(2);
  await expect(page.getByTestId("pos-grand-total")).toContainText("760.00");

  // Attempt payment -> first submit hits 503 -> retry sends identical client_request_id
  await page.getByTestId("pay-btn").click();
  const payDialog = page.getByRole("dialog", { name: "Take payment" });
  await payDialog.getByTestId("complete-sale-btn").click();
  await expect(payDialog.getByRole("alert")).toBeVisible();

  await payDialog.getByTestId("complete-sale-btn").click();
  await expect(payDialog).toBeHidden();

  expect(requestIds).toHaveLength(2);
  expect(requestIds[0]).toBeTruthy();
  expect(requestIds[1]).toBe(requestIds[0]);

  // After completion, draft is cleared so a fresh reload starts empty
  await page.reload();
  await expect(page.getByTestId("cart-empty")).toBeVisible();
});

test("PG-43 hardware QA check verifies 58 mm and 80 mm ESC/POS commands (ASCII, QR, cut, drawer)", async ({
  page,
}) => {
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
          enabled_modules: { weighted: true },
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create"],
        open_shift_id: "sh1",
      },
    }),
  );
  await stub(page, "receipt-templates*", 200, {
    paper_width: "80",
    language: "en",
    header_text: "",
    footer_text: "",
    show_qr: true,
    logo_url: null,
    layout: {},
  });

  await page.goto("/pos/settings/hardware");
  await page.getByTestId("run-hardware-qa-btn").click();

  const matrix = page.getByTestId("hardware-qa-matrix");
  await expect(matrix).toBeVisible();
  for (const width of ["58mm", "80mm"]) {
    const card = matrix.getByTestId(`hardware-qa-${width}`);
    await expect(card).toContainText("All checks passed");
    await expect(card).toContainText("ASCII text");
    await expect(card).toContainText("QR command");
    await expect(card).toContainText("Partial cut");
    await expect(card).toContainText("Drawer kick");
  }
});
