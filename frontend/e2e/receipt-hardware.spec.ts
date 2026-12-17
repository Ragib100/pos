import { expect, test } from "@playwright/test";

import { ean13CheckDigit } from "../src/lib/hardware/scanner";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F1-06: Hardware settings (PG-43), receipt printing & duplicate reprints (PG-40, PG-41),
// scale-barcode scanner check, and installable PWA manifest.

const RICE = makeLookupItem({
  variant_id: "v-rice",
  product_id: "p-rice",
  name: "Miniket Rice",
  name_bn: "মিনিকেট চাল",
  sku: "RICE-1KG",
  price: "100.00",
  unit: { id: "u-kg", code: "kg", allows_decimal: true },
  stock_on_hand: "50.000",
});

const RECEIPT_BASE = {
  shop: {
    name: "Demo Grocery",
    name_bn: "ডেমো মুদি দোকান",
    bin_number: "000123456-0101",
    phone: "+8801711000001",
    email: "",
    address: "Mirpur 10, Dhaka",
    vat_regime: "standard",
  },
  branch: {
    name: "Mirpur",
    name_bn: "মিরপুর",
    bin_number: "",
    phone: "",
    email: "",
    address: "Mirpur 10",
  },
  buyer: null,
  template: {
    paper_width: "80",
    header_text: "Welcome",
    footer_text: "Thank you!",
    show_qr: true,
    logo_url: null,
    layout: {},
  },
  bill_no: "MIR-01-00077",
  status: "completed",
  sold_at: "2026-12-17T10:00:00+06:00",
  cashier_name: "Rahim Uddin",
  register_name: "Counter 1",
  customer: null,
  lines: [
    {
      name: "Miniket Rice",
      name_bn: "মিনিকেট চাল",
      quantity: "1.000",
      unit: "kg",
      unit_price: "100.00",
      discount: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total: "100.00",
    },
  ],
  totals: {
    subtotal: "100.00",
    discount_total: "0.00",
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: "100.00",
    paid_total: "100.00",
    due_amount: "0.00",
  },
  sd_total: "0.00",
  tax_breakdown: [],
  payments: [{ method: "cash", amount: "100.00", tendered: "100.00", transaction_ref: "" }],
  change_given: "0.00",
  qr_payload: "POS|MIR-01-00077|100.00",
  is_duplicate: false,
  print_count: 0,
};

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
});

test("PG-43 hardware setup: reads template paper width, tests local service emulator, drawer & scale scanner", async ({
  page,
}) => {
  await page.route("**/api/v1/receipt-templates?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        level: "branch",
        branch_id: "b1",
        paper_width: "58",
        language: "en",
        header_text: "",
        footer_text: "",
        show_qr: true,
        logo_url: null,
        layout: {},
      }),
    }),
  );

  // Stub the local print service on 127.0.0.1:19100
  const tokens: string[] = [];
  await page.route("http://127.0.0.1:19100/**", (route) => {
    const url = new URL(route.request().url());
    const token = route.request().headers()["x-print-token"] ?? "";
    if (url.pathname === "/health") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ok: true, version: "0.1.0", mode: "ready" }),
      });
    }
    tokens.push(token);
    if (url.pathname === "/print/test") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          transport: "emulator",
          text: "POS PRINTER TEST\n58mm (32 columns)\n[QR: POS-TEST-OK]",
          cutCount: 1,
          drawerKickCount: 1,
        }),
      });
    }
    if (url.pathname === "/drawer/open") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ok: true, transport: "emulator", drawerKickCount: 1 }),
      });
    }
    return route.fulfill({ status: 404, body: "{}" });
  });

  await page.goto("/pos/settings/hardware");
  // Reads default paper width ("58" -> "58mm") from receipt_templates.get
  await expect(page.getByLabel("Paper width")).toHaveValue("58mm");

  await page.getByLabel("Pairing token").fill("device-token-42");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("hardware-saved")).toBeVisible();

  // Persists locally across reload
  await page.reload();
  await expect(page.getByLabel("Pairing token")).toHaveValue("device-token-42");

  // Check service, test print, and open cash drawer
  await page.getByRole("button", { name: "Check service" }).click();
  await expect(page.getByTestId("service-health-ok")).toContainText("v0.1.0");

  await page.getByTestId("test-print-btn").click();
  await expect(page.getByTestId("test-print-result")).toContainText("POS PRINTER TEST");
  await expect(page.getByTestId("test-print-result")).toContainText("Cut ×1");

  await page.getByTestId("test-drawer-btn").click();
  await expect(page.getByTestId("drawer-test-ok")).toBeVisible();
  expect(tokens).toEqual(["device-token-42", "device-token-42"]);

  // Test weighing-scale barcode label (PLU 00042, 0.750 kg)
  const scaleCode = `210004200750${ean13CheckDigit("210004200750")}`;
  const scanBox = page.getByLabel("Scan here");
  await scanBox.fill(scaleCode);
  await scanBox.press("Enter");
  await expect(page.getByTestId("scanner-test-result")).toContainText("Weighing-scale label");
  await expect(page.getByTestId("scanner-test-result")).toContainText("0.750 kg");
});

test("PG-40 print receipt and PG-41 duplicate reprint mark copies via receipts.printed", async ({
  page,
}) => {
  await page.route("**/api/v1/payment-methods?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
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
      ),
    }),
  );
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: RICE.variant_id,
        quantity_on_hand: "50.000",
        batches: [],
      }),
    }),
  );
  await page.route("**/api/v1/variants/lookup?**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify([RICE]) }),
  );
  await page.route("**/api/v1/sales/preview", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: "100.00",
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: "100.00",
        lines: [
          {
            variant_id: RICE.variant_id,
            name: RICE.name,
            name_bn: RICE.name_bn,
            sku: RICE.sku,
            unit: { id: RICE.unit.id, code: RICE.unit.code },
            quantity: "1",
            unit_price: "100.00",
            discount_amount: "0.00",
            tax_type: "exempt",
            sd_percent: "0.00",
            sd_amount: "0.00",
            tax_rate_percent: "0.00",
            tax_amount: "0.00",
            line_total: "100.00",
            promotions: [],
          },
        ],
        coupon_code: null,
        promotions: [],
        warnings: [],
      }),
    }),
  );

  const saleOut = {
    id: "sale-77",
    bill_no: "MIR-01-00077",
    status: "completed",
    branch: { id: "b1", name: "Mirpur" },
    register: { id: "r1", name: "Counter 1" },
    shift_id: "sh1",
    cashier: { id: "u1", name: "Rahim Uddin" },
    customer: null,
    lines: [
      {
        id: "sl-1",
        variant_id: RICE.variant_id,
        name: RICE.name,
        name_bn: RICE.name_bn,
        sku: RICE.sku,
        unit: { id: RICE.unit.id, code: RICE.unit.code },
        quantity: "1.000",
        unit_price: "100.00",
        discount_amount: "0.00",
        tax_type: "exempt",
        sd_percent: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        line_total: "100.00",
        promotions: [],
        batch: null,
      },
    ],
    subtotal: "100.00",
    discount_total: "0.00",
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: "100.00",
    paid_total: "100.00",
    change_given: "0.00",
    due_amount: "0.00",
    payments: [
      {
        id: "pay-1",
        method: "cash",
        direction: "in",
        amount: "100.00",
        tendered: "100.00",
        transaction_ref: "",
        verification_status: "none",
        paid_at: "2026-12-17T04:00:00Z",
      },
    ],
    coupon_code: null,
    promotions: [],
    buyer: null,
    print_count: 0,
    note: "",
    sold_at: "2026-12-17T04:00:00Z",
    voided_by: null,
    voided_at: null,
    void_reason: "",
  };

  let printCount = 0;
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results:
          new URL(route.request().url()).searchParams.get("status") === "held"
            ? []
            : [
                {
                  id: saleOut.id,
                  bill_no: saleOut.bill_no,
                  status: saleOut.status,
                  grand_total: saleOut.grand_total,
                  paid_total: saleOut.paid_total,
                  due_amount: saleOut.due_amount,
                  customer: null,
                  cashier: saleOut.cashier,
                  sold_at: saleOut.sold_at,
                },
              ],
        next: null,
      }),
    }),
  );
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(saleOut),
    });
  });
  await page.route("**/api/v1/sales/sale-77", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(saleOut) }),
  );
  await page.route("**/api/v1/sales/sale-77/receipt?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ...RECEIPT_BASE,
        is_duplicate: printCount > 0,
        print_count: printCount,
      }),
    }),
  );
  await page.route("**/api/v1/sales/sale-77/receipt/printed", (route) => {
    printCount += 1;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ print_count: printCount, is_duplicate: printCount > 1 }),
    });
  });

  // Complete a sale on /pos and print the first copy
  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");
  await page.getByTestId("pay-btn").click();
  await page.getByTestId("complete-sale-btn").click();
  await expect(page.getByTestId("sale-completed")).toBeVisible();

  await page.getByTestId("print-receipt-btn").click();
  await expect(page.getByTestId("receipt-preview")).toContainText("MIR-01-00077");
  await expect(page.getByTestId("duplicate-badge")).toHaveCount(0);
  expect(printCount).toBe(1);

  // Reprint on /pos/sales -> marked DUPLICATE COPY
  await page.goto("/pos/sales");
  await page.getByRole("button", { name: "Reprint receipt" }).click();
  await expect(page.getByTestId("duplicate-badge")).toBeVisible();
  await expect(page.getByTestId("receipt-preview")).toContainText("*** DUPLICATE COPY ***");
  expect(printCount).toBe(2);
});

test("installable PWA manifest is served at /manifest.webmanifest (D-027)", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/pos");
});
