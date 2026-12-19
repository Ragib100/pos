import { expect, test, type Page } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F1-08: Customer attach, loyalty, gift card, credit over limit (PG-40)
// and counter customer lookup, create & due collection (PG-54).

const RICE_WHOLESALE = makeLookupItem({
  variant_id: "v-rice",
  product_id: "p-rice",
  name: "Miniket Rice",
  name_bn: "মিনিকেট চাল",
  sku: "RICE-1KG",
  price: "200.00",
  unit: { id: "u-kg", code: "kg", allows_decimal: true },
  stock_on_hand: "50.000",
});

const KARIM = {
  id: "cust-1",
  name: "Karim Traders",
  phone: "01711000001",
  group: { id: "grp-1", name: "Wholesale" },
  loyalty_points: 50,
  due_balance: "300.00",
  store_credit_balance: "20.00",
  credit_limit: "400.00",
};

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
  {
    id: "pm-credit",
    code: "credit",
    name: "Credit",
    name_bn: "বাকি",
    requires_reference: false,
    is_active: true,
  },
  {
    id: "pm-gc",
    code: "gift_card",
    name: "Gift card",
    name_bn: "গিফট কার্ড",
    requires_reference: false,
    is_active: true,
  },
  {
    id: "pm-loyalty",
    code: "loyalty",
    name: "Loyalty points",
    name_bn: "লয়্যালটি পয়েন্ট",
    requires_reference: false,
    is_active: true,
  },
  {
    id: "pm-sc",
    code: "store_credit",
    name: "Store credit",
    name_bn: "স্টোর ক্রেডিট",
    requires_reference: false,
    is_active: true,
  },
];

async function setupBase(page: Page) {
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
          enabled_modules: {
            variants: true,
            weighted: true,
            batch_expiry: true,
            credit_sales: true,
            loyalty: true,
          },
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create", "customer.view", "customer.manage"],
        open_shift_id: "sh1",
      },
    }),
  );
  await stub(page, "payment-methods*", 200, paged(METHODS));
  await stub(page, "sales?*", 200, { results: [], next: null });
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        variant_id: "v-rice",
        track_inventory: true,
        track_batches: false,
        stock_policy: "warn_allow",
        on_hand: "50.000",
        batches: [],
      }),
    }),
  );
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-40 attach customer, redeem loyalty + gift card, and approve credit over limit", async ({
  page,
}) => {
  await setupBase(page);

  const customerLookupUrls: string[] = [];
  await page.route("**/api/v1/customers/lookup?**", (route) => {
    customerLookupUrls.push(route.request().url());
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([KARIM]),
    });
  });

  const variantLookupUrls: string[] = [];
  await page.route("**/api/v1/variants/lookup?**", (route) => {
    variantLookupUrls.push(route.request().url());
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([RICE_WHOLESALE]),
    });
  });

  const previewBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    previewBodies.push(body);
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        subtotal: "200.00",
        discount_total: "0.00",
        sd_total: "0.00",
        tax_total: "0.00",
        service_charge: "0.00",
        grand_total: "200.00",
        lines: [
          {
            variant_id: RICE_WHOLESALE.variant_id,
            name: RICE_WHOLESALE.name,
            name_bn: RICE_WHOLESALE.name_bn,
            sku: RICE_WHOLESALE.sku,
            unit: { id: "u-kg", code: "kg" },
            quantity: "1",
            unit_price: "200.00",
            discount_amount: "0.00",
            tax_type: "exempt",
            sd_percent: "0.00",
            sd_amount: "0.00",
            tax_rate_percent: "0.00",
            tax_amount: "0.00",
            line_total: "200.00",
            promotions: [],
          },
        ],
        coupon_code: null,
        promotions: [],
        warnings: [],
      }),
    });
  });

  await page.route("**/api/v1/gift-cards/by-code/*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        id: "gc-1",
        balance: "30.00",
        expires_at: "2027-12-31T00:00:00Z",
        status: "active",
      }),
    }),
  );

  await stub(page, "approvals/managers?*", 200, [{ user_id: "mgr-1", full_name: "Salma Manager" }]);

  const approvalBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/approvals", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    approvalBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ approval_id: "appr-credit-1" }),
    });
  });

  const saleBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    saleBodies.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 422,
        contentType: "application/json",
        body: JSON.stringify(envelope("CREDIT_LIMIT_EXCEEDED")),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "sale-m8-1",
        bill_no: "C1-00010",
        status: "completed",
        grand_total: "200.00",
        paid_total: "80.00",
        change_given: "0.00",
        due_amount: "120.00",
      }),
    });
  });

  await page.goto("/pos");

  // 1. Attach customer by phone
  await page.getByTestId("attach-customer-btn").click();
  const attachDialog = page.getByRole("dialog", { name: "Attach customer" });
  await attachDialog.getByLabel("Search customer").fill("01711");
  await attachDialog.getByRole("button", { name: /Karim Traders/ }).click();
  await expect(attachDialog).toBeHidden();
  expect(customerLookupUrls.some((u) => u.includes("phone=01711"))).toBe(true);

  const attached = page.getByTestId("attached-customer");
  await expect(attached).toContainText("Karim Traders");
  await expect(attached).toContainText("Wholesale");
  await expect(attached).toContainText("50 pts");
  await expect(attached).toContainText("300.00");

  // 2. Scan item with attached customer_id sent to lookup & preview
  const searchBox = page.getByLabel("Search or scan a product");
  await searchBox.fill("8901234567890");
  await searchBox.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("200.00");
  expect(variantLookupUrls.some((u) => u.includes("customer_id=cust-1"))).toBe(true);
  expect(previewBodies.some((b) => b.customer_id === "cust-1")).toBe(true);

  // 3. Pay with loyalty (50) + gift card (30) + credit (120 -> over limit)
  await page.getByTestId("pay-btn").click();
  const payDialog = page.getByRole("dialog", { name: "Take payment" });

  const line0 = payDialog.getByTestId("payment-line-0");
  await line0.getByLabel("Method").selectOption("pm-loyalty");
  await line0.getByRole("button", { name: "Use max" }).click();
  await expect(line0.getByLabel(/Points to redeem/)).toHaveValue("50");

  await payDialog.getByRole("button", { name: "Add another payment" }).click();
  const line1 = payDialog.getByTestId("payment-line-1");
  await line1.getByLabel("Method").selectOption("pm-gc");
  await line1.getByLabel(/Gift card code/).fill("GC-2026");
  await line1.getByRole("button", { name: "Check" }).click();
  await expect(payDialog.getByTestId("gift-card-info-1")).toContainText("30.00");
  await line1.getByRole("button", { name: "Apply balance" }).click();

  await payDialog.getByRole("button", { name: "Add another payment" }).click();
  const line2 = payDialog.getByTestId("payment-line-2");
  await line2.getByLabel("Method").selectOption("pm-credit");
  await expect(line2).toContainText("manager PIN will be required");

  await payDialog.getByTestId("complete-sale-btn").click();

  // 4. Manager PIN approval on CREDIT_LIMIT_EXCEEDED
  const approvalDialog = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approvalDialog.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approvalDialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("sale-completed")).toContainText("C1-00010");
  expect(approvalBodies).toHaveLength(1);
  expect(approvalBodies[0]).toMatchObject({
    action: "credit_limit",
    entity_type: "customer",
    entity_id: "cust-1",
  });
  expect(saleBodies).toHaveLength(2);
  expect(saleBodies[1]).toMatchObject({
    customer_id: "cust-1",
    approval_id: "appr-credit-1",
    payments: [
      { payment_method_id: "pm-loyalty", amount: "50.00", points: 50, confirmed: false },
      {
        payment_method_id: "pm-gc",
        amount: "30.00",
        gift_card_code: "GC-2026",
        confirmed: false,
      },
      { payment_method_id: "pm-credit", amount: "120.00", confirmed: false },
    ],
  });
});

test("PG-54 counter customers: create new customer and collect due with MFS reference", async ({
  page,
}) => {
  await setupBase(page);

  const createdCustomers: Record<string, unknown>[] = [];
  await page.route("**/api/v1/customers", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    createdCustomers.push(body);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "cust-new-1",
        name: body.name,
        phone: body.phone,
        email: "",
        address: "",
        birthday: null,
        group: null,
        credit_limit: "0.00",
        due_balance: "0.00",
        store_credit_balance: "0.00",
        loyalty_points: 0,
        status: "active",
        created_at: "2026-12-19T10:00:00Z",
      }),
    });
  });

  await page.route("**/api/v1/customers/lookup?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([KARIM]),
    }),
  );

  const dueBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/customers/cust-1/due-collections", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    dueBodies.push(body);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        id: "dc-1",
        amount: body.amount,
        due_balance_after: "200.00",
      }),
    });
  });

  await page.goto("/pos/customers");

  // 1. Quick-create a new customer
  await page.getByTestId("new-customer-btn").click();
  const createForm = page.getByTestId("new-customer-form");
  await createForm.getByRole("textbox", { name: /^Name/ }).fill("Nadia Rahman");
  await createForm.getByRole("textbox", { name: /^Phone/ }).fill("01811223344");
  await createForm.getByRole("button", { name: "Save & select" }).click();

  expect(createdCustomers).toEqual([{ name: "Nadia Rahman", phone: "01811223344" }]);
  await expect(page.getByTestId("selected-customer-card")).toContainText("Nadia Rahman");
  await expect(page.getByTestId("no-due-note")).toBeVisible();

  // 2. Search existing customer with due and collect via bKash
  await page.getByLabel("Search customer").fill("Karim");
  await page.getByRole("button", { name: /Karim Traders/ }).click();
  await expect(page.getByTestId("customer-due-balance")).toContainText("300.00");

  const dueForm = page.getByTestId("collect-due-form");
  const amountInput = dueForm.getByLabel(/Amount to collect/);
  await amountInput.fill("100");
  await dueForm.getByLabel(/Method/).selectOption("pm-bkash");

  // Missing transaction ref blocks submit
  await dueForm.getByTestId("collect-due-submit").click();
  await expect(dueForm).toContainText("Enter the transaction ID.");
  expect(dueBodies).toHaveLength(0);

  await dueForm.getByLabel(/Transaction ID/).fill("BK-DUE-99");
  await dueForm.getByTestId("collect-due-submit").click();

  await expect(page.getByTestId("due-collected-alert")).toContainText("100.00");
  await expect(page.getByTestId("customer-due-balance")).toContainText("200.00");
  expect(dueBodies).toHaveLength(1);
  expect(dueBodies[0]).toMatchObject({
    amount: "100.00",
    payment_method_id: "pm-bkash",
    transaction_ref: "BK-DUE-99",
  });
  expect(typeof dueBodies[0].client_request_id).toBe("string");
});
