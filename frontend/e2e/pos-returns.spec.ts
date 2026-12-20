import { expect, test, type Page } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F1-09: Returns at the counter (PG-55, /pos/returns) — find bill by bill_no or customer,
// return window approval (PG-39), cash-only refund (D-051), Mushak 6.7 credit note (D-060),
// exchange flow with difference payment, and refund slip printing.

const METHODS = [
  {
    id: "pm-cash",
    code: "cash",
    name: "Cash",
    name_bn: "নগদ",
    requires_reference: false,
    is_active: true,
  },
  {
    id: "pm-bkash",
    code: "bkash",
    name: "bKash",
    name_bn: "বিকাশ",
    requires_reference: true,
    is_active: true,
  },
];

const OIL = makeLookupItem({
  variant_id: "v-oil",
  product_id: "p-oil",
  name: "Soybean Oil 1L",
  name_bn: "সয়াবিন তেল ১ লিটার",
  sku: "OIL-1L",
  price: "180.00",
  unit: { id: "u-ltr", code: "L", allows_decimal: false },
  stock_on_hand: "20.000",
});

async function setupCounter(page: Page) {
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
          enabled_modules: { variants: true, credit_sales: true, loyalty: true },
          bin_number: "001234567-0101",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create", "return.create", "customer.view"],
        open_shift_id: "sh1",
      },
    }),
  );
  await stub(page, "payment-methods*", 200, paged(METHODS));
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-55 cash-back return past return window triggers manager PIN approval and prints credit note slip", async ({
  page,
}) => {
  await setupCounter(page);

  await stub(page, "sales?*", 200, {
    results: [
      {
        id: "sale-10",
        bill_no: "C1-00010",
        status: "completed",
        grand_total: "200.00",
        paid_total: "200.00",
        due_amount: "0.00",
        customer: null,
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-01T10:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "sales/sale-10/returnable", 200, {
    within_window: false,
    window_ends_at: "2026-12-08T10:00:00Z",
    lines: [
      {
        sale_item_id: "si-1",
        name: "Miniket Rice",
        sold_qty: "2.000",
        returned_qty: "0.000",
        returnable_qty: "2.000",
        unit_price: "100.00",
      },
    ],
  });

  await stub(page, "approvals/managers?*", 200, [{ user_id: "mgr-1", full_name: "Salma Manager" }]);

  const approvalBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/approvals", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    approvalBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ approval_id: "appr-win-1" }),
    });
  });

  const returnBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/returns", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    returnBodies.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify(envelope("RETURN_WINDOW_EXCEEDED")),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "ret-1",
        return_no: "RET-0001",
        credit_note_no: "CN-0001",
        sale_id: "sale-10",
        bill_no: "C1-00010",
        refund_total: "100.00",
        refund_type: "cash_back",
        processed_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-20T12:00:00Z",
        branch: { id: "b1", name: "Mirpur" },
        shift_id: "sh1",
        approved_by: { id: "mgr-1", name: "Salma Manager" },
        exchange_sale_id: null,
        reason: "Damaged bag",
        lines: [],
        payments: [],
      }),
    });
  });

  await stub(page, "returns/ret-1/slip*", 200, {
    shop: {
      name: "Bismillah Store",
      name_bn: "বিসমিল্লাহ",
      bin_number: "001234567-0101",
      phone: "01700000000",
      email: "",
      address: "Mirpur 10",
      vat_regime: "standard",
    },
    branch: {
      name: "Mirpur",
      name_bn: "মিরপুর",
      bin_number: "001234567-0101",
      address: "Mirpur 10",
      phone: "01700000000",
      email: "",
    },
    buyer: { name: "Acme Ltd", address: "Dhaka", bin: "009876543-0101" },
    return_no: "RET-0001",
    credit_note_no: "CN-0001",
    bill_no: "C1-00010",
    sold_at: "2026-12-01T10:00:00Z",
    returned_at: "2026-12-20T12:00:00Z",
    processed_by_name: "Rahim",
    register_name: "Counter 1",
    lines: [
      {
        name: "Miniket Rice",
        name_bn: "মিনিকেট চাল",
        quantity: "1.000",
        unit: "kg",
        unit_price: "100.00",
        item_condition: "damaged",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        refund_amount: "100.00",
      },
    ],
    sd_total: "0.00",
    tax_total: "0.00",
    refund_total: "100.00",
    refund_type: "cash_back",
    paid_out: "100.00",
    exchange_bill_no: null,
    reason: "Damaged bag",
  });

  await page.goto("/pos/returns");
  await page.getByLabel("Bill number").fill("C1-00010");
  await page.getByRole("button", { name: "Search" }).click();
  await page
    .getByTestId("found-bills")
    .getByRole("button", { name: /C1-00010/ })
    .click();

  await expect(page.getByTestId("return-window-badge")).toContainText("Past return window");

  const line0 = page.getByTestId("return-line-0");
  await line0.getByLabel("Return qty").fill("1");
  await line0.getByLabel("Condition").selectOption("damaged");
  await expect(page.getByTestId("estimated-refund")).toContainText("100.00");

  await page.getByLabel("Reason").fill("Damaged bag");
  await page.getByTestId("confirm-return-btn").click();

  // Manager PIN approval on RETURN_WINDOW_EXCEEDED
  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("return-completed")).toContainText("RET-0001");
  await expect(page.getByTestId("completed-credit-note")).toContainText("CN-0001");
  expect(approvalBodies[0]).toMatchObject({
    action: "return_window",
    entity_type: "sale",
    entity_id: "sale-10",
  });
  expect(returnBodies[1]).toMatchObject({
    sale_id: "sale-10",
    refund_type: "cash_back",
    refund_payment_method_id: "pm-cash",
    approval_id: "appr-win-1",
    lines: [{ sale_item_id: "si-1", quantity: "1", item_condition: "damaged" }],
  });

  // Print refund slip
  await page.getByTestId("print-slip-btn").click();
  await expect(page.getByTestId("return-slip-preview")).toContainText("CREDIT NOTE (MUSHAK 6.7)");
  await expect(page.getByTestId("return-slip-preview")).toContainText("CN-0001");
});

test("PG-55 exchange flow: find bill by customer, add replacement item, pay difference", async ({
  page,
}) => {
  await setupCounter(page);

  await stub(page, "customers/lookup?*", 200, [
    {
      id: "cust-1",
      name: "Karim Traders",
      phone: "01711000001",
      group: null,
      loyalty_points: 10,
      due_balance: "0.00",
      store_credit_balance: "0.00",
      credit_limit: "500.00",
    },
  ]);

  await stub(page, "sales?*", 200, {
    results: [
      {
        id: "sale-20",
        bill_no: "C1-00020",
        status: "completed",
        grand_total: "100.00",
        paid_total: "100.00",
        due_amount: "0.00",
        customer: { id: "cust-1", name: "Karim Traders" },
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-19T10:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "sales/sale-20/returnable", 200, {
    within_window: true,
    window_ends_at: "2026-12-26T10:00:00Z",
    lines: [
      {
        sale_item_id: "si-20",
        name: "Miniket Rice",
        sold_qty: "1.000",
        returned_qty: "0.000",
        returnable_qty: "1.000",
        unit_price: "100.00",
      },
    ],
  });

  await stub(page, "variants/lookup?*", 200, [OIL]);
  await page.route("**/api/v1/sales/preview", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: "180.00",
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: "180.00",
        lines: [
          {
            variant_id: OIL.variant_id,
            name: OIL.name,
            name_bn: OIL.name_bn,
            sku: OIL.sku,
            unit: { id: "u-ltr", code: "L" },
            quantity: "1",
            unit_price: "180.00",
            discount_amount: "0.00",
            tax_type: "exempt",
            sd_percent: "0.00",
            sd_amount: "0.00",
            tax_rate_percent: "0.00",
            tax_amount: "0.00",
            line_total: "180.00",
            promotions: [],
          },
        ],
        coupon_code: null,
        promotions: [],
        warnings: [],
      }),
    }),
  );

  const returnBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/returns", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    returnBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "ret-2",
        return_no: "RET-0002",
        credit_note_no: null,
        sale_id: "sale-20",
        bill_no: "C1-00020",
        refund_total: "100.00",
        refund_type: "exchange",
        processed_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-20T12:15:00Z",
        branch: { id: "b1", name: "Mirpur" },
        shift_id: "sh1",
        approved_by: null,
        exchange_sale_id: "sale-ex-1",
        reason: "",
        lines: [],
        payments: [],
      }),
    });
  });

  await page.goto("/pos/returns");
  await page.getByRole("button", { name: "Customer" }).click();
  await page.getByLabel("Search customer").fill("01711");
  await page.getByRole("button", { name: /Karim Traders/ }).click();
  await page
    .getByTestId("found-bills")
    .getByRole("button", { name: /C1-00020/ })
    .click();

  await page.getByTestId("return-line-0").getByRole("button", { name: "Max" }).click();
  await page.getByRole("button", { name: "Exchange" }).click();

  const exchangeBox = page.getByTestId("exchange-section").getByLabel("Search or scan a product");
  await exchangeBox.fill("OIL-1L");
  await exchangeBox.press("Enter");

  await expect(page.getByTestId("exchange-diff")).toContainText("80.00");
  await page.getByTestId("confirm-return-btn").click();

  await expect(page.getByTestId("return-completed")).toContainText("RET-0002");
  expect(returnBodies).toHaveLength(1);
  expect(returnBodies[0]).toMatchObject({
    sale_id: "sale-20",
    refund_type: "exchange",
    exchange_sale: {
      status: "completed",
      customer_id: "cust-1",
      lines: [{ variant_id: "v-oil", unit_id: "u-ltr", quantity: "1" }],
      payments: [
        { payment_method_id: "pm-cash", amount: "80.00", tendered: "80.00", confirmed: false },
      ],
    },
  });
});
