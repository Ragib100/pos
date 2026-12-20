import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-09: Return history (PG-56, /admin/returns) — filters (bill number, branch, date range),
// return detail with lines/condition/payments/approver, slip reprint, and PG-12 return-days link.

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-56 returns list: filters, detail with approver & lines, reprint slip, and PG-12 setting link", async ({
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
          enabled_modules: {},
          bin_number: "001234567-0101",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: null,
        role: { id: "role1", name: "Owner", max_discount_percent: "100.00", is_owner: true },
        permissions: ["sale.view_all", "return.create", "shop.settings.update", "branch.manage"],
        open_shift_id: null,
      },
    }),
  );

  await stub(
    page,
    "branches*",
    200,
    paged([
      {
        id: "b1",
        name: "Mirpur",
        name_bn: "মিরপুর",
        address: "Mirpur 10",
        phone: "",
        status: "active",
      },
      {
        id: "b2",
        name: "Uttara",
        name_bn: "উত্তরা",
        address: "Sector 7",
        phone: "",
        status: "active",
      },
    ]),
  );

  const listQueries: string[] = [];
  await page.route(/\/api\/v1\/returns(\?.*)?$/, (route) => {
    listQueries.push(route.request().url());
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        results: [
          {
            id: "ret-1",
            return_no: "RET-0001",
            credit_note_no: "CN-0001",
            sale_id: "sale-10",
            bill_no: "C1-00010",
            refund_total: "150.00",
            refund_type: "cash_back",
            processed_by: { id: "u1", name: "Rahim" },
            created_at: "2026-12-20T10:00:00Z",
          },
        ],
        next: null,
      }),
    });
  });

  await stub(page, "sales?*", 200, {
    results: [
      {
        id: "sale-10",
        bill_no: "C1-00010",
        status: "partially_returned",
        grand_total: "300.00",
        paid_total: "300.00",
        due_amount: "0.00",
        customer: null,
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-15T10:00:00Z",
      },
    ],
    next: null,
  });

  await stub(page, "returns/ret-1", 200, {
    id: "ret-1",
    return_no: "RET-0001",
    credit_note_no: "CN-0001",
    sale_id: "sale-10",
    bill_no: "C1-00010",
    refund_total: "150.00",
    refund_type: "cash_back",
    processed_by: { id: "u1", name: "Rahim" },
    created_at: "2026-12-20T10:00:00Z",
    branch: { id: "b1", name: "Mirpur" },
    shift_id: "sh1",
    approved_by: { id: "u2", name: "Salma Manager" },
    exchange_sale_id: null,
    reason: "Damaged seal",
    lines: [
      {
        id: "rl-1",
        sale_item_id: "si-1",
        variant_id: "v-1",
        name: "Miniket Rice",
        quantity: "1.500",
        item_condition: "damaged",
        refund_amount: "150.00",
        sd_amount: "0.00",
        tax_amount: "0.00",
      },
    ],
    payments: [
      {
        id: "rp-1",
        method: "cash",
        direction: "out",
        amount: "150.00",
        tendered: null,
        transaction_ref: "",
        verification_status: "verified",
        paid_at: "2026-12-20T10:00:00Z",
        sale_return_id: "ret-1",
      },
    ],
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
    sold_at: "2026-12-15T10:00:00Z",
    returned_at: "2026-12-20T10:00:00Z",
    processed_by_name: "Rahim",
    register_name: "Counter 1",
    lines: [
      {
        name: "Miniket Rice",
        name_bn: "মিনিকেট চাল",
        quantity: "1.500",
        unit: "kg",
        unit_price: "100.00",
        item_condition: "damaged",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        refund_amount: "150.00",
      },
    ],
    sd_total: "0.00",
    tax_total: "0.00",
    refund_total: "150.00",
    refund_type: "cash_back",
    paid_out: "150.00",
    exchange_bill_no: null,
    reason: "Damaged seal",
  });

  await page.goto("/admin/returns");
  await expect(page.getByTestId("returns-summary")).toContainText("150.00");
  await expect(page.getByTestId("return-settings-link")).toHaveAttribute(
    "href",
    "/admin/settings/general",
  );

  // Filter by branch and bill number
  await page.getByLabel("Branch").selectOption("b1");
  await expect(page).toHaveURL(/branch_id=b1/);
  await page.getByLabel("Bill number").fill("C1-00010");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/bill_no=C1-00010/);
  await expect
    .poll(() =>
      listQueries.some((u) => u.includes("branch_id=b1") && u.includes("sale_id=sale-10")),
    )
    .toBe(true);

  // Open detail modal -> verify lines, condition, approver, payment, and reprint slip
  await page.getByText("RET-0001").click();
  const detail = page.getByTestId("return-detail-dialog");
  await expect(detail).toContainText("Salma Manager");
  await expect(detail).toContainText("Damaged seal");
  await expect(detail).toContainText("Miniket Rice");

  await detail.getByTestId("reprint-slip-btn").click();
  await expect(page.getByTestId("return-slip-preview")).toContainText("CREDIT NOTE (MUSHAK 6.7)");
  await expect(page.getByTestId("return-slip-preview")).toContainText("CN-0001");
});
