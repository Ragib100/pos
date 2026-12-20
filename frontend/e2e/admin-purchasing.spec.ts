import { expect, test, type Page } from "@playwright/test";

import { makeLookupItem, makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-10: Suppliers (PG-57), Supplier detail & payments (PG-58), Purchase orders (PG-59 & PG-60),
// Goods receipts (PG-61), and Purchase returns (PG-62).

const SUPPLIER = {
  id: "sup-1",
  name: "Fresh Foods Ltd",
  contact_person: "Kamal Uddin",
  phone: "01711000001",
  email: "fresh@example.com",
  address: "Tejgaon, Dhaka",
  bin_number: "001122334-0101",
  payable_balance: "500.00",
  status: "active",
  created_at: "2026-12-01T00:00:00Z",
};

const RICE = makeLookupItem({
  variant_id: "v-rice",
  product_id: "p-rice",
  name: "Miniket Rice",
  name_bn: "মিনিকেট চাল",
  sku: "RICE-1KG",
  price: "80.00",
  unit: { id: "u-kg", code: "kg", allows_decimal: true },
  stock_on_hand: "20.000",
});

async function setupPurchasingAdmin(page: Page) {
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
          enabled_modules: { batch_expiry: true, variants: true },
          bin_number: "001234567-0101",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Manager", max_discount_percent: "15.00", is_owner: false },
        permissions: ["supplier.manage", "purchase.manage", "purchase.receive"],
        open_shift_id: "sh1",
      },
    }),
  );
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
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-57 & PG-58 suppliers: create supplier, view detail, pay from drawer with overpay approval", async ({
  page,
}) => {
  await setupPurchasingAdmin(page);

  const suppliers = [SUPPLIER];
  let detailSupplier = { ...SUPPLIER };
  await page.route(/\/api\/v1\/suppliers(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const created = {
        ...SUPPLIER,
        id: "sup-2",
        name: String(body.name),
        payable_balance: "0.00",
      };
      suppliers.push(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: suppliers, next: null }),
    });
  });

  await page.route("**/api/v1/suppliers/sup-1", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(detailSupplier) }),
  );
  await stub(page, "suppliers/sup-1/ledger*", 200, {
    results: [
      {
        id: "sl-1",
        entry_type: "goods_receipt",
        amount: "500.00",
        balance_after: "500.00",
        goods_receipt_id: "gr-1",
        purchase_return_id: null,
        supplier_payment_id: null,
        created_at: "2026-12-18T10:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "approvals/managers?*", 200, [{ user_id: "mgr-1", full_name: "Salma Manager" }]);
  const approvalBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/approvals", (route) => {
    approvalBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ approval_id: "appr-overpay-1" }),
    });
  });

  const payBodies: Record<string, unknown>[] = [];
  await page.route("**/api/v1/suppliers/sup-1/payments*", (route) => {
    if (route.request().method() !== "POST") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ results: [], next: null }),
      });
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    payBodies.push(body);
    if (!body.approval_id) {
      return route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify(envelope("APPROVAL_REQUIRED")),
      });
    }
    detailSupplier = { ...detailSupplier, payable_balance: "0.00" };
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ id: "sp-1", amount: body.amount, payable_balance_after: "0.00" }),
    });
  });

  await page.goto("/admin/suppliers");
  await expect(page.getByText("Fresh Foods Ltd")).toBeVisible();

  await page.getByTestId("new-supplier-btn").click();
  const dialog = page.getByRole("dialog", { name: "New supplier" });
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Square Distributors");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Square Distributors")).toBeVisible();

  await page.getByText("Fresh Foods Ltd").click();
  await expect(page).toHaveURL(/\/admin\/suppliers\/sup-1/);
  await expect(page.getByTestId("supplier-payable")).toContainText("500.00");

  await page.getByRole("tab", { name: "Payments" }).click();
  const payForm = page.getByTestId("supplier-pay-form");
  await payForm.getByLabel(/Amount/).fill("600");
  await payForm.getByLabel(/Paid from the cash drawer/).click();
  await payForm.getByRole("button", { name: "Record payment" }).click();

  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("supplier-paid-alert")).toContainText("600.00");
  expect(approvalBodies[0]).toMatchObject({ action: "supplier_overpay", entity_type: "supplier" });
  expect(payBodies[1]).toMatchObject({
    amount: "600.00",
    from_drawer: true,
    approval_id: "appr-overpay-1",
  });
});

test("PG-59, PG-60 & PG-61 purchase order create, send, print, and receive goods with landed totals", async ({
  page,
}) => {
  await setupPurchasingAdmin(page);

  await stub(page, "suppliers*", 200, { results: [SUPPLIER], next: null });
  await stub(page, "variants/lookup?*", 200, [RICE]);

  let poState = {
    id: "po-1",
    po_no: "PO-0010",
    status: "draft",
    branch: { id: "b1", name: "Mirpur" },
    supplier: { id: "sup-1", name: "Fresh Foods Ltd" },
    order_date: "2026-12-20",
    expected_date: null,
    total: "700.00",
    note: "",
    created_at: "2026-12-20T10:00:00Z",
    items: [
      {
        id: "poi-1",
        variant: { id: "v-rice", sku: "RICE-1KG", name: "Miniket Rice" },
        unit: { id: "u-kg", code: "kg" },
        qty_ordered: "10.000",
        qty_received: "0.000",
        unit_cost: "70.00",
        line_total: "700.00",
      },
    ],
  };

  await page.route(/\/api\/v1\/purchase-orders(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(poState),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [poState], next: null }),
    });
  });
  await page.route("**/api/v1/purchase-orders/po-1", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(poState) }),
  );
  await page.route("**/api/v1/purchase-orders/po-1/send", (route) => {
    poState = { ...poState, status: "sent" };
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(poState) });
  });
  await stub(page, "purchase-orders/po-1/print*", 200, {
    shop: {
      name: "Bismillah Store",
      name_bn: "বিসমিল্লাহ",
      bin_number: "00123",
      phone: "017",
      address: "Dhaka",
    },
    branch: { name: "Mirpur", name_bn: "মিরপুর", bin_number: "", phone: "", address: "" },
    supplier: {
      name: "Fresh Foods Ltd",
      contact_person: "Kamal",
      phone: "01711",
      address: "Dhaka",
      bin_number: "",
    },
    po_no: "PO-0010",
    status: "sent",
    order_date: "2026-12-20",
    expected_date: null,
    lines: poState.items,
    total: "700.00",
    note: "",
  });

  const postedGR: Record<string, unknown>[] = [];
  await page.route(/\/api\/v1\/goods-receipts(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      postedGR.push(route.request().postDataJSON() as Record<string, unknown>);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "gr-10",
          receipt_no: "GR-0010",
          branch: { id: "b1", name: "Mirpur" },
          supplier: { id: "sup-1", name: "Fresh Foods Ltd" },
          purchase_order_id: "po-1",
          supplier_invoice_no: "INV-10",
          subtotal: "700.00",
          discount_total: "20.00",
          sd_total: "0.00",
          vat_total: "15.00",
          total: "695.00",
          received_by: { id: "u1", name: "Manager" },
          received_at: "2026-12-20T12:00:00Z",
          items: [],
        }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            id: "gr-10",
            receipt_no: "GR-0010",
            branch: { id: "b1", name: "Mirpur" },
            supplier: { id: "sup-1", name: "Fresh Foods Ltd" },
            purchase_order_id: "po-1",
            supplier_invoice_no: "INV-10",
            subtotal: "700.00",
            discount_total: "20.00",
            sd_total: "0.00",
            vat_total: "15.00",
            total: "695.00",
            received_by: { id: "u1", name: "Manager" },
            received_at: "2026-12-20T12:00:00Z",
            items: [],
          },
        ],
        next: null,
      }),
    });
  });

  await page.goto("/admin/purchase-orders/new");
  await page.getByLabel(/Supplier/).selectOption("sup-1");
  const search = page.getByLabel("Search or scan a product");
  await search.fill("RICE-1KG");
  await search.press("Enter");
  const line0 = page.getByTestId("po-line-0");
  await line0.getByLabel("Quantity").fill("10");
  await line0.getByLabel("Unit cost").fill("70");
  await expect(page.getByTestId("po-total")).toContainText("700.00");
  await page.getByTestId("save-po-btn").click();
  await expect(page).toHaveURL(/\/admin\/purchase-orders\/po-1/);

  // Send & Print PO
  await page.getByTestId("po-send-btn").click();
  await expect(page.getByTestId("po-status-badge")).toHaveText("sent");
  await page.getByTestId("po-print-btn").click();
  await expect(page.getByTestId("po-print-preview")).toContainText("PO-0010");
  await page.getByTestId("po-print-dialog").getByRole("button", { name: "Close" }).first().click();

  // Receive goods -> PG-61 pre-filled
  await page.getByTestId("po-receive-link").click();
  await expect(page).toHaveURL(/\/admin\/goods-receipts\/new/);
  await expect(page.getByTestId("admin-gr-line-0")).toContainText("Miniket Rice");

  await page.getByLabel("Discount").fill("20");
  await page.getByLabel("Purchase VAT").fill("15");
  await expect(page.getByTestId("admin-gr-total")).toContainText("695.00");
  await page.getByTestId("admin-post-gr-btn").click();

  await expect(page).toHaveURL(/\/admin\/goods-receipts$/);
  await expect(page.getByText("GR-0010")).toBeVisible();
  expect(postedGR[0]).toMatchObject({
    supplier_id: "sup-1",
    purchase_order_id: "po-1",
    discount_total: "20.00",
    vat_total: "15.00",
  });
});

test("PG-62 purchase returns: pre-fill from goods receipt and submit return", async ({ page }) => {
  await setupPurchasingAdmin(page);

  await stub(page, "suppliers*", 200, { results: [SUPPLIER], next: null });
  const gr = {
    id: "gr-10",
    receipt_no: "GR-0010",
    branch: { id: "b1", name: "Mirpur" },
    supplier: { id: "sup-1", name: "Fresh Foods Ltd" },
    purchase_order_id: null,
    supplier_invoice_no: "INV-10",
    subtotal: "700.00",
    discount_total: "0.00",
    sd_total: "0.00",
    vat_total: "0.00",
    total: "700.00",
    received_by: { id: "u1", name: "Manager" },
    received_at: "2026-12-20T10:00:00Z",
    items: [
      {
        id: "gi-1",
        variant: { id: "v-rice", sku: "RICE-1KG", name: "Miniket Rice" },
        unit: { id: "u-kg", code: "kg" },
        purchase_order_item_id: null,
        batch_id: null,
        batch_no: "",
        expiry_date: null,
        quantity: "10.000",
        base_quantity: "10.000",
        unit_cost: "70.00",
        line_total: "700.00",
        landed_unit_cost: "70.00",
      },
    ],
  };
  await stub(page, "goods-receipts?*", 200, { results: [gr], next: null });
  await stub(page, "goods-receipts/gr-10", 200, gr);

  const returns: unknown[] = [];
  await page.route(/\/api\/v1\/purchase-returns(\?.*)?$/, (route) => {
    if (route.request().method() === "POST") {
      const created = {
        id: "pr-1",
        return_no: "PR-0001",
        branch: { id: "b1", name: "Mirpur" },
        supplier: { id: "sup-1", name: "Fresh Foods Ltd" },
        goods_receipt_id: "gr-10",
        total: "140.00",
        reason: "Expired",
        created_by: { id: "u1", name: "Manager" },
        created_at: "2026-12-20T12:30:00Z",
        items: [],
      };
      returns.unshift(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: returns, next: null }),
    });
  });

  await page.goto("/admin/purchase-returns");
  await page.getByTestId("new-pr-btn").click();
  const dialog = page.getByTestId("new-pr-dialog");
  await dialog.getByLabel(/Supplier/).selectOption("sup-1");
  await dialog.getByLabel(/Goods receipt/).selectOption("gr-10");
  await dialog
    .getByTestId("pr-line-0")
    .getByLabel(/Return qty/)
    .fill("2");
  await dialog.getByLabel("Reason").fill("Expired");
  await expect(dialog.getByTestId("pr-total")).toContainText("140.00");
  await dialog.getByTestId("save-pr-btn").click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText("PR-0001")).toBeVisible();
});
