import { expect, test, type Page } from "@playwright/test";

import type { SaleOut } from "../src/lib/terminal/pos-cart";
import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F1-05: POS screen (PG-40) — cart, weight prompt, discounts with approval, buyer details,
// hold/recall, single & split payments, draft survival across refresh — and Today's sales (PG-41).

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

const SUGAR = makeLookupItem({
  variant_id: "v-sugar",
  product_id: "p-sugar",
  name: "Loose Sugar",
  name_bn: "খোলা চিনি",
  sku: "SUGAR",
  price: "120.00",
  unit: { id: "u-kg", code: "kg", allows_decimal: true },
  is_weighted: true,
  stock_on_hand: "25.000",
});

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

function makePreview(body: {
  lines: {
    variant_id: string;
    unit_id: string;
    quantity: string;
    discount?: { type: string; value: string } | null;
  }[];
  bill_discount?: { type: string; value: string } | null;
}) {
  let subtotal = 0;
  let discountTotal = 0;
  const lines = body.lines.map((line) => {
    const item = line.variant_id === SUGAR.variant_id ? SUGAR : RICE;
    const unitPrice = Number(item.price);
    const gross = unitPrice * Number(line.quantity);
    let lineDiscount = 0;
    if (line.discount) {
      lineDiscount =
        line.discount.type === "percent"
          ? (gross * Number(line.discount.value)) / 100
          : Number(line.discount.value);
    }
    subtotal += gross;
    discountTotal += lineDiscount;
    return {
      variant_id: line.variant_id,
      name: item.name,
      name_bn: item.name_bn,
      sku: item.sku,
      unit: { id: line.unit_id, code: item.unit.code },
      quantity: line.quantity,
      unit_price: item.price,
      discount_amount: lineDiscount.toFixed(2),
      tax_type: "exempt",
      sd_percent: "0.00",
      sd_amount: "0.00",
      tax_rate_percent: "0.00",
      tax_amount: "0.00",
      line_total: (gross - lineDiscount).toFixed(2),
      promotions: [],
    };
  });
  if (body.bill_discount) {
    const billDisc =
      body.bill_discount.type === "percent"
        ? ((subtotal - discountTotal) * Number(body.bill_discount.value)) / 100
        : Number(body.bill_discount.value);
    discountTotal += billDisc;
  }
  const grand = Math.max(0, subtotal - discountTotal);
  const warnings =
    discountTotal > 0 && (discountTotal / Math.max(1, subtotal)) * 100 > 5
      ? [{ code: "DISCOUNT_OVER_LIMIT", message: "Discount exceeds limit" }]
      : [];
  return {
    subtotal: subtotal.toFixed(2),
    discount_total: discountTotal.toFixed(2),
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: grand.toFixed(2),
    lines,
    coupon_code: null,
    promotions: [],
    warnings,
  };
}

function makeSaleOut(overrides: Partial<SaleOut> = {}): SaleOut {
  return {
    id: "sale-1",
    bill_no: "MIR-01-00001",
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
        quantity: "2.000",
        unit_price: "100.00",
        discount_amount: "0.00",
        tax_type: "exempt",
        sd_percent: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        line_total: "200.00",
        promotions: [],
        batch: null,
      },
    ],
    subtotal: "200.00",
    discount_total: "0.00",
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: "200.00",
    paid_total: "200.00",
    change_given: "0.00",
    due_amount: "0.00",
    payments: [
      {
        id: "pay-1",
        method: "bkash",
        direction: "in",
        amount: "200.00",
        tendered: null,
        transaction_ref: "BK12345",
        verification_status: "verified",
        paid_at: "2026-12-16T06:00:00Z",
      },
    ],
    coupon_code: null,
    promotions: [],
    buyer: null,
    print_count: 0,
    note: "",
    sold_at: "2026-12-16T06:00:00Z",
    voided_by: null,
    voided_at: null,
    void_reason: "",
    ...overrides,
  };
}

async function setupPosBase(page: Page) {
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  await page.route("**/api/v1/payment-methods?**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(paged(METHODS)) }),
  );
  await page.route("**/api/v1/stock/lookup?**", (route) => {
    const variantId = new URL(route.request().url()).searchParams.get("variant_id");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ variant_id: variantId, quantity_on_hand: "50.000", batches: [] }),
    });
  });
  await page.route("**/api/v1/variants/lookup?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const barcode = params.get("barcode");
    const q = (params.get("q") ?? "").toLowerCase();
    const items =
      barcode === "8901234567890"
        ? [RICE]
        : [RICE, SUGAR].filter((i) => `${i.name} ${i.sku}`.toLowerCase().includes(q));
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(items) });
  });
  await page.route("**/api/v1/sales/preview", (route) => {
    const body = route.request().postDataJSON();
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(makePreview(body)),
    });
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("keyboard-first sale: weight prompt, discount over limit with approval, buyer BIN, cash with change", async ({
  page,
}) => {
  await setupPosBase(page);
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );

  const createdBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    createdBodies.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify(envelope("APPROVAL_REQUIRED")),
      });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(
        makeSaleOut({
          bill_no: "MIR-01-00010",
          grand_total: "144.00",
          paid_total: "144.00",
          change_given: "56.00",
        }),
      ),
    });
  });
  await stub(page, "approvals/managers?action=discount_over_limit", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(
    page,
    "approvals",
    201,
    { approval_id: "ap-disc-1", expires_at: "2026-12-16T07:00:00Z" },
    "POST",
  );

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await expect(box).toBeFocused();

  // Scan rice once (100.00)
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");

  // Search weighted sugar -> prompts for weight (0.5 kg = 60.00 -> subtotal 160.00)
  await box.fill("sugar");
  await expect(page.getByRole("option")).toContainText("Loose Sugar");
  await box.press("Enter");
  const weightDialog = page.getByRole("dialog", { name: "Enter weight" });
  await expect(weightDialog).toBeVisible();
  await weightDialog.getByLabel(/Weight/).fill("0.5");
  await weightDialog.getByRole("button", { name: "Add to bill" }).click();
  await expect(page.getByTestId("pos-grand-total")).toContainText("160.00");

  // Bill discount 10% (above 5% cashier limit) via Alt+D -> grand total 144.00
  await page.keyboard.press("Alt+d");
  const discDialog = page.getByRole("dialog", { name: "Bill discount" });
  await discDialog.getByLabel("Discount percent").fill("10");
  await discDialog.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("pos-grand-total")).toContainText("144.00");
  await expect(page.getByTestId("preview-warnings")).toContainText("manager PIN");

  // Optional buyer details (Mushak 6.3) via Alt+B
  await page.keyboard.press("Alt+b");
  const buyerDialog = page.getByRole("dialog", { name: /Buyer details/ });
  await buyerDialog.getByLabel("Buyer name").fill("Padma Traders");
  await buyerDialog.getByLabel("Buyer BIN").fill("000999888-0101");
  await buyerDialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("buyer-badge")).toContainText("Padma Traders");

  // Pay via F9 -> cash tendered 200 -> change 56 -> approval dialog -> completes
  await page.keyboard.press("F9");
  const payDialog = page.getByRole("dialog", { name: "Take payment" });
  await expect(payDialog).toBeVisible();
  await payDialog.getByLabel("Cash tendered").fill("200");
  await expect(payDialog.getByTestId("pay-change")).toContainText("56.00");
  await payDialog.getByTestId("complete-sale-btn").click();

  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");

  const done = page.getByTestId("sale-completed");
  await expect(done).toContainText("MIR-01-00010");
  await expect(done).toContainText("56.00");
  await done.getByRole("button", { name: "New sale" }).click();
  await expect(page.getByTestId("cart-empty")).toBeVisible();

  expect(createdBodies).toHaveLength(2);
  expect(createdBodies[1].client_request_id).toBe(createdBodies[0].client_request_id);
  expect(createdBodies[1].approval_id).toBe("ap-disc-1");
  expect(createdBodies[1].buyer).toEqual({
    name: "Padma Traders",
    address: "",
    bin: "000999888-0101",
  });
});

test("split payment (cash + bKash) requires TrxID and confirmed tick (D-042)", async ({ page }) => {
  await setupPosBase(page);
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );

  const created: Record<string, unknown>[] = [];
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    created.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(makeSaleOut({ bill_no: "MIR-01-00011", grand_total: "200.00" })),
    });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("200.00");

  await page.getByTestId("pay-btn").click();
  const payDialog = page.getByRole("dialog", { name: "Take payment" });

  // Split: 80 cash + 120 bKash
  await payDialog
    .getByTestId("payment-line-0")
    .getByLabel(/^Amount/)
    .fill("80");
  await payDialog.getByRole("button", { name: "Add another payment" }).click();
  const second = payDialog.getByTestId("payment-line-1");
  await expect(second.getByLabel(/^Amount/)).toHaveValue("120.00");

  // Attempt without TrxID or tick -> blocked
  await payDialog.getByTestId("complete-sale-btn").click();
  await expect(second.getByText("Enter the transaction ID.")).toBeVisible();
  await expect(
    second.getByText("Confirm the slip or MFS message before completing."),
  ).toBeVisible();
  expect(created).toHaveLength(0);

  await second.getByLabel(/^Transaction ID/).fill("BK887766");
  await second.getByLabel("I checked the card slip or MFS confirmation message").click();
  await payDialog.getByTestId("complete-sale-btn").click();

  await expect(page.getByTestId("sale-completed")).toContainText("MIR-01-00011");
  expect(created).toHaveLength(1);
  expect(created[0].payments).toEqual([
    { payment_method_id: "pm-cash", amount: "80.00", tendered: "80.00", confirmed: false },
    {
      payment_method_id: "pm-bkash",
      amount: "120.00",
      transaction_ref: "BK887766",
      confirmed: true,
    },
  ]);
});

test("hold bill, recall, edit and complete, plus discard held bill", async ({ page }) => {
  await setupPosBase(page);

  let heldList = [
    {
      id: "held-1",
      bill_no: null,
      status: "held",
      grand_total: "100.00",
      paid_total: "0.00",
      due_amount: "0.00",
      customer: null,
      cashier: { id: "u1", name: "Rahim Uddin" },
      sold_at: null,
    },
  ];
  const events: string[] = [];

  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: heldList, next: null }),
    }),
  );
  await page.route("**/api/v1/sales", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as { status: string };
    events.push(`POST:${body.status}`);
    heldList = [
      ...heldList,
      {
        id: "held-2",
        bill_no: null,
        status: "held",
        grand_total: "100.00",
        paid_total: "0.00",
        due_amount: "0.00",
        customer: null,
        cashier: { id: "u1", name: "Rahim Uddin" },
        sold_at: null,
      },
    ];
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(
        makeSaleOut({ id: "held-2", bill_no: null, status: "held", grand_total: "100.00" }),
      ),
    });
  });
  await page.route("**/api/v1/sales/held-1", (route) => {
    const method = route.request().method();
    events.push(`${method}:held-1`);
    if (method === "GET") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(
          makeSaleOut({
            id: "held-1",
            bill_no: null,
            status: "held",
            grand_total: "100.00",
            lines: [
              {
                id: "sl-h1",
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
            payments: [],
            sold_at: null,
          }),
        ),
      });
    }
    if (method === "PUT") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(
          makeSaleOut({ id: "held-1", bill_no: null, status: "held", grand_total: "200.00" }),
        ),
      });
    }
    return route.fallback();
  });
  await page.route("**/api/v1/sales/held-1/complete", (route) => {
    events.push("POST:held-1/complete");
    heldList = heldList.filter((h) => h.id !== "held-1");
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(
        makeSaleOut({ id: "held-1", bill_no: "MIR-01-00012", grand_total: "200.00" }),
      ),
    });
  });
  await page.route("**/api/v1/sales/held-2", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    events.push("DELETE:held-2");
    heldList = heldList.filter((h) => h.id !== "held-2");
    return route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");

  // Hold with F6
  await page.keyboard.press("F6");
  await expect(page.getByTestId("pos-status")).toHaveText("Bill held.");
  await expect(page.getByTestId("cart-empty")).toBeVisible();

  // Recall with F7 -> discard held-2, then recall held-1
  await page.keyboard.press("F7");
  const recallDialog = page.getByRole("dialog", { name: "Held bills" });
  await expect(recallDialog.getByTestId("held-bills-list").getByRole("listitem")).toHaveCount(2);
  await recallDialog.getByRole("button", { name: "Discard" }).nth(1).click();
  await page
    .getByRole("dialog", { name: "Discard held bill?" })
    .getByRole("button", { name: "Discard" })
    .click();
  await expect(recallDialog.getByTestId("held-bills-list").getByRole("listitem")).toHaveCount(1);

  await recallDialog.getByRole("button", { name: "Recall" }).first().click();
  await expect(page.getByTestId("recalled-badge")).toBeVisible();

  // Increase quantity from 1 -> 2, then complete
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await expect(page.getByTestId("pos-grand-total")).toContainText("200.00");
  await page.getByTestId("pay-btn").click();
  await page.getByTestId("complete-sale-btn").click();
  await expect(page.getByTestId("sale-completed")).toContainText("MIR-01-00012");

  expect(events).toEqual([
    "POST:held",
    "DELETE:held-2",
    "GET:held-1",
    "PUT:held-1",
    "POST:held-1/complete",
  ]);
});

test("draft bill survives browser refresh with its items intact", async ({ page }) => {
  await setupPosBase(page);
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );

  await page.goto("/pos");
  const box = page.getByRole("combobox", { name: "Search or scan a product" });
  await box.fill("8901234567890");
  await box.press("Enter");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");

  // Reload the page (simulates refresh / power cut)
  await page.reload();
  await expect(page.getByTestId("pos-cart")).toContainText("Miniket Rice");
  await expect(page.getByTestId("pos-grand-total")).toContainText("100.00");
});

test("PG-41 Today's sales: inspect bill, mark MFS payment failed, and void with manager approval", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));

  let sale = makeSaleOut();
  const failCalls: unknown[] = [];
  const voidCalls: unknown[] = [];

  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            id: sale.id,
            bill_no: sale.bill_no,
            status: sale.status,
            grand_total: sale.grand_total,
            paid_total: sale.paid_total,
            due_amount: sale.due_amount,
            customer: null,
            cashier: sale.cashier,
            sold_at: sale.sold_at,
          },
        ],
        next: null,
      }),
    }),
  );
  await page.route("**/api/v1/sales/sale-1", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(sale) }),
  );
  await page.route("**/api/v1/payments/pay-1", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    failCalls.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify(envelope("APPROVAL_REQUIRED")),
      });
    }
    sale = {
      ...sale,
      payments: [{ ...sale.payments[0], verification_status: "failed" }],
    };
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ...sale.payments[0], sale_id: sale.id }),
    });
  });
  await page.route("**/api/v1/sales/sale-1/void", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    voidCalls.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify(envelope("APPROVAL_REQUIRED")),
      });
    }
    sale = {
      ...sale,
      status: "voided",
      voided_by: { id: "u9", name: "Karim Mia" },
      voided_at: "2026-12-16T06:15:00Z",
      void_reason: String(body.reason),
    };
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(sale) });
  });
  await stub(page, "approvals/managers?action=payment_failed", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(page, "approvals/managers?action=void_sale", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(
    page,
    "approvals",
    201,
    { approval_id: "ap-mgr-1", expires_at: "2026-12-16T07:00:00Z" },
    "POST",
  );

  await page.goto("/pos/sales");
  await expect(page.getByTestId("sales-list")).toContainText("MIR-01-00001");
  const detail = page.getByTestId("sale-detail");
  await expect(detail).toContainText("Miniket Rice");
  await expect(detail.getByTestId("sale-payments")).toContainText("BK12345");

  // Mark bKash payment failed
  await detail.getByRole("button", { name: "Mark failed" }).click();
  const failDialog = page.getByRole("dialog", { name: "Mark payment as failed?" });
  await failDialog.getByLabel(/Reason payment failed/).fill("Fake SMS");
  await failDialog.getByRole("button", { name: "Mark failed" }).click();
  const failApproval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(failApproval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(failApproval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("sales-feedback")).toHaveText("Payment marked as failed.");
  await expect(detail.getByTestId("sale-payments")).toContainText("Failed");

  // Void bill while shift is open
  await detail.getByRole("button", { name: "Void bill" }).click();
  const voidDialog = page.getByRole("dialog", { name: "Void this bill?" });
  await voidDialog.getByLabel(/Reason for void/).fill("Wrong items billed");
  await voidDialog.getByRole("button", { name: "Void bill" }).click();
  const voidApproval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(voidApproval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(voidApproval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("sales-feedback")).toHaveText("Bill voided.");
  await expect(detail).toContainText("Voided");
  await expect(detail).toContainText("Wrong items billed");

  expect(failCalls).toEqual([
    { verification_status: "failed", reason: "Fake SMS" },
    { verification_status: "failed", reason: "Fake SMS", approval_id: "ap-mgr-1" },
  ]);
  expect(voidCalls).toEqual([
    { reason: "Wrong items billed", approval_id: null },
    { reason: "Wrong items billed", approval_id: "ap-mgr-1" },
  ]);
});
