import { expect, test } from "@playwright/test";

import type { SaleOut } from "../src/lib/terminal/pos-cart";
import { makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-05: Payment methods (PG-48), Tax settings check (PG-12), and Admin sales list/detail (PG-47).

const OWNER_PERMS = [
  "shop.settings.update",
  "sale.view_all",
  "sale.create",
  "shift.view_all",
  "member.manage",
];

const BRANCHES = [
  { id: "b1", name: "Mirpur", address: "Dhaka", phone: "+8801", is_active: true },
  { id: "b2", name: "Banani", address: "Dhaka", phone: "+8802", is_active: true },
];

const MEMBERS = [
  {
    id: "m1",
    user: { id: "u1", full_name: "Rahim Uddin", phone: "+8801711000001", email: null },
    role: { id: "r1", name: "Cashier" },
    all_branches: false,
    branches: [{ id: "b1", name: "Mirpur" }],
    status: "active",
    has_pin: true,
    pin_locked_until: null,
    joined_at: "2026-12-01T00:00:00Z",
  },
];

const SALE_SUMMARY = {
  id: "sale-1",
  bill_no: "MIR-01-00051",
  status: "completed",
  grand_total: "350.00",
  paid_total: "350.00",
  due_amount: "0.00",
  customer: { id: "c1", name: "Salma Begum" },
  cashier: { id: "u1", name: "Rahim Uddin" },
  sold_at: "2026-12-16T08:00:00Z",
};

const SALE_SUMMARY_2 = {
  id: "sale-2",
  bill_no: "MIR-01-00050",
  status: "voided",
  grand_total: "120.00",
  paid_total: "0.00",
  due_amount: "0.00",
  customer: null,
  cashier: { id: "u1", name: "Rahim Uddin" },
  sold_at: "2026-12-16T07:30:00Z",
};

function makeAdminSale(overrides: Partial<SaleOut> = {}): SaleOut {
  return {
    id: "sale-1",
    bill_no: "MIR-01-00051",
    status: "completed",
    branch: { id: "b1", name: "Mirpur" },
    register: { id: "reg1", name: "Counter 1" },
    shift_id: "sh1",
    cashier: { id: "u1", name: "Rahim Uddin" },
    customer: { id: "c1", name: "Salma Begum" },
    lines: [
      {
        id: "sl-1",
        variant_id: "v-rice",
        name: "Miniket Rice",
        name_bn: "মিনিকেট চাল",
        sku: "RICE-1KG",
        unit: { id: "u-kg", code: "kg" },
        quantity: "3.500",
        unit_price: "100.00",
        discount_amount: "0.00",
        tax_type: "exempt",
        sd_percent: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        line_total: "350.00",
        promotions: [],
        batch: null,
      },
    ],
    subtotal: "350.00",
    discount_total: "0.00",
    sd_total: "0.00",
    tax_total: "0.00",
    service_charge: "0.00",
    grand_total: "350.00",
    paid_total: "350.00",
    change_given: "0.00",
    due_amount: "0.00",
    payments: [
      {
        id: "pay-1",
        method: "bkash",
        direction: "in",
        amount: "350.00",
        tendered: null,
        transaction_ref: "TRX778899",
        verification_status: "verified",
        paid_at: "2026-12-16T08:00:00Z",
      },
    ],
    coupon_code: null,
    promotions: [{ promotion_id: "pr1", name: "Winter 10%", discount_amount: "20.00" }],
    buyer: { name: "Padma Traders", address: "Mirpur 10", bin: "000111222-0101" },
    print_count: 1,
    note: "Home delivery",
    sold_at: "2026-12-16T08:00:00Z",
    voided_by: null,
    voided_at: null,
    void_reason: "",
    ...overrides,
  };
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, makeMe({ permissions: OWNER_PERMS }));
});

test("PG-48 payment methods: list, create, edit and toggle active", async ({ page }) => {
  let rows = [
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
  const created: unknown[] = [];
  const patched: { id: string; body: unknown }[] = [];

  await page.route("**/api/v1/payment-methods", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(paged(rows)) });
    }
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      created.push(body);
      const next = {
        id: "pm-nagad",
        code: String(body.code),
        name: String(body.name),
        name_bn: String(body.name_bn ?? ""),
        requires_reference: Boolean(body.requires_reference),
        is_active: Boolean(body.is_active),
      };
      rows = [...rows, next];
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(next),
      });
    }
    return route.fallback();
  });

  await page.route("**/api/v1/payment-methods/*", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const id = route.request().url().split("/").pop()!;
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patched.push({ id, body });
    rows = rows.map((r) => (r.id === id ? { ...r, ...body } : r));
    const updated = rows.find((r) => r.id === id);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(updated) });
  });

  await page.goto("/admin/settings/payment-methods");
  const table = page.getByTestId("payment-methods-table");
  await expect(table).toContainText("Cash");
  await expect(table).toContainText("bKash");

  // Create Nagad (requires_reference auto-checked for MFS)
  await page.getByRole("button", { name: "Add payment method" }).click();
  const dialog = page.getByRole("dialog", { name: "Add payment method" });
  await dialog.getByLabel(/^Type/).selectOption("nagad");
  await expect(dialog.getByRole("checkbox", { name: /Needs transaction ID/ })).toBeChecked();
  await dialog.getByRole("textbox", { name: "Name (Required)" }).fill("Nagad Merchant");
  await dialog.getByRole("textbox", { name: "Name in Bangla" }).fill("নগদ মার্চেন্ট");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(table).toContainText("Nagad Merchant");

  // Edit bKash name
  await table.getByRole("row", { name: /bKash/ }).getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit payment method" });
  await expect(editDialog.getByLabel(/^Type/)).toBeDisabled();
  await editDialog.getByRole("textbox", { name: "Name (Required)" }).fill("bKash Personal");
  await editDialog.getByRole("button", { name: "Save" }).click();
  await expect(table).toContainText("bKash Personal");

  // Toggle Cash inactive
  await table.getByRole("row", { name: /Cash/ }).getByRole("button", { name: "Disable" }).click();
  await expect(table.getByRole("row", { name: /Cash/ })).toContainText("Inactive");

  expect(created).toEqual([
    {
      code: "nagad",
      name: "Nagad Merchant",
      name_bn: "নগদ মার্চেন্ট",
      requires_reference: true,
      is_active: true,
    },
  ]);
  expect(patched).toEqual([
    {
      id: "pm-bkash",
      body: {
        name: "bKash Personal",
        name_bn: "বিকাশ",
        requires_reference: true,
        is_active: true,
      },
    },
    { id: "pm-cash", body: { is_active: false } },
  ]);
});

test("PG-12 tax settings: VAT regime, turnover tax percent, read-only rounding and payment link", async ({
  page,
}) => {
  const settings = {
    vat_regime: "standard",
    turnover_tax_percent: "4.00",
    service_charge_percent: "0.00",
    return_days: 7,
    stock_policy: "warn_allow",
    idle_lock_minutes: 5,
    approval_minutes: 5,
    digits: "bn",
    loyalty_rule: { points_per_amount: "100.00", point_value: "1.00" },
    expiry_warning_days: 30,
    scale_barcode: null,
  };
  await stub(page, "shop", 200, { enabled_modules: {} }, "GET");
  await stub(page, "settings", 200, settings, "GET");
  const patches: unknown[] = [];
  await page.route("**/api/v1/settings", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const body = route.request().postDataJSON();
    patches.push(body);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.goto("/admin/settings/general");
  await expect(page.getByText(/VAT is rounded once per bill/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Payment methods" }).first()).toBeVisible();

  await page.getByLabel(/^VAT regime/).selectOption("turnover_tax");
  const turnoverInput = page.getByLabel(/^Turnover tax/);
  await expect(turnoverInput).toBeVisible();
  await turnoverInput.fill("3.5");
  await turnoverInput.blur();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  expect(patches[0]).toMatchObject({
    vat_regime: "turnover_tax",
    turnover_tax_percent: "3.50",
  });
});

test("PG-47 sales list and bill detail: filters, load more, mark payment failed and void", async ({
  page,
}) => {
  await stub(page, "branches", 200, paged(BRANCHES), "GET");
  await stub(page, "members", 200, paged(MEMBERS), "GET");

  const queries: string[] = [];
  await page.route(/\/api\/v1\/sales(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    queries.push(url.searchParams.toString());
    if (url.searchParams.get("cursor") === "c2") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ results: [SALE_SUMMARY_2], next: null }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [SALE_SUMMARY], next: "c2" }),
    });
  });

  let sale = makeAdminSale();
  const failBodies: unknown[] = [];
  const voidBodies: unknown[] = [];
  await page.route("**/api/v1/sales/sale-1", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(sale) }),
  );
  await page.route("**/api/v1/payments/pay-1", (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    failBodies.push(body);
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
    voidBodies.push(body);
    sale = {
      ...sale,
      status: "voided",
      voided_by: { id: "u1", name: "Owner" },
      voided_at: "2026-12-16T09:00:00Z",
      void_reason: String(body.reason),
    };
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(sale) });
  });
  await stub(page, "approvals/managers?action=payment_failed", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(
    page,
    "approvals",
    201,
    { approval_id: "ap-fail-1", expires_at: "2026-12-16T10:00:00Z" },
    "POST",
  );

  await page.goto("/admin/sales");
  await expect(page.getByText("MIR-01-00051")).toBeVisible();
  await expect(page.getByTestId("sales-summary")).toContainText("350.00");

  // Load more cursor page
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("MIR-01-00050")).toBeVisible();

  // Filter by branch & status updates URL + query
  await page.getByLabel("Branch").selectOption("b1");
  await expect(page).toHaveURL(/branch_id=b1/);
  await page.getByLabel("Status").selectOption("completed");
  await expect(page).toHaveURL(/branch_id=b1/);
  await expect(page).toHaveURL(/status=completed/);
  await expect
    .poll(() => queries.some((q) => q.includes("branch_id=b1") && q.includes("status=completed")))
    .toBe(true);

  // Open bill detail
  await page.getByRole("link", { name: "MIR-01-00051" }).click();
  await expect(page).toHaveURL(/\/admin\/sales\/sale-1$/);
  const detail = page.getByTestId("sale-detail");
  await expect(detail).toContainText("Salma Begum");
  await expect(detail).toContainText("Winter 10%");
  await expect(detail).toContainText("Padma Traders");
  await expect(page.getByRole("link", { name: "View shift" })).toHaveAttribute(
    "href",
    "/admin/shifts/sh1",
  );

  // Mark bKash payment failed (requires approval)
  await detail.getByRole("button", { name: "Mark failed" }).click();
  const failDialog = page.getByRole("dialog", { name: "Mark payment as failed?" });
  await failDialog.getByLabel(/Reason payment failed/).fill("Reversed MFS");
  await failDialog.getByRole("button", { name: "Mark failed" }).click();
  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("4321");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("admin-sale-feedback")).toHaveText("Payment marked as failed.");
  await expect(detail.getByTestId("sale-payments")).toContainText("Failed");

  // Void completed bill (direct without approval for owner role)
  await detail.getByRole("button", { name: "Void bill" }).click();
  const voidDialog = page.getByRole("dialog", { name: "Void this bill?" });
  await voidDialog.getByLabel(/Reason for void/).fill("Duplicate bill");
  await voidDialog.getByRole("button", { name: "Void bill" }).click();
  await expect(page.getByTestId("admin-sale-feedback")).toHaveText("Bill voided.");
  await expect(detail).toContainText("Voided");

  expect(failBodies).toEqual([
    { verification_status: "failed", reason: "Reversed MFS" },
    { verification_status: "failed", reason: "Reversed MFS", approval_id: "ap-fail-1" },
  ]);
  expect(voidBodies).toEqual([{ reason: "Duplicate bill", approval_id: null }]);
});
