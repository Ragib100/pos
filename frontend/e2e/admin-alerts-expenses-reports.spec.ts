import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-12: Notification centre (PG-66), back-office expenses & categories (PG-67),
// and full reports with export/print (PG-69 to PG-74).

const OWNER_PERMS = [
  "notification.view",
  "expense.manage",
  "report.sales",
  "report.profit",
  "report.stock",
  "report.vat",
  "report.export",
  "stock.view",
  "product.cost.view",
  "customer.view",
  "supplier.manage",
  "branch.manage",
];

function ownerMe() {
  return makeMe({
    context: {
      shop: {
        id: "s1",
        name: "Bismillah Store",
        name_bn: "বিসমিল্লাহ স্টোর",
        type: "pharmacy",
        currency_code: "BDT",
        timezone: "Asia/Dhaka",
        default_language: "bn",
        enabled_modules: { batch_expiry: true },
        bin_number: "001234567-0101",
        terms_accepted: true,
      },
      branch: { id: "b1", name: "Mirpur" },
      register: { id: "r1", name: "Counter 1" },
      role: { id: "role-owner", name: "Owner", max_discount_percent: "100.00", is_owner: true },
      permissions: OWNER_PERMS,
      open_shift_id: "sh1",
    },
  });
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-66 notification centre (/admin/notifications): filters, mark read and mark all read", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, ownerMe());

  const alerts = [
    {
      id: "n1",
      notification_type: "expiry",
      title: "Napa 500mg expires in 7 days",
      message: "Batch B-101 at Mirpur.",
      branch_id: "b1",
      entity_type: "batch",
      entity_id: "batch-1",
      is_read: false,
      read_at: null as string | null,
      created_at: "2026-12-27T09:00:00Z",
    },
    {
      id: "n2",
      notification_type: "low_stock",
      title: "Seclo 20mg low stock",
      message: "Only 2 boxes left.",
      branch_id: "b1",
      entity_type: "variant",
      entity_id: "v1",
      is_read: false,
      read_at: null as string | null,
      created_at: "2026-12-27T08:00:00Z",
    },
    {
      id: "n3",
      notification_type: "shift_difference",
      title: "Shift short by ৳50.00",
      message: "Counter 1 shift closed short.",
      branch_id: "b1",
      entity_type: "shift",
      entity_id: "sh-old",
      is_read: true,
      read_at: "2026-12-26T20:00:00Z",
      created_at: "2026-12-26T19:00:00Z",
    },
  ];

  await page.route("**/api/v1/notifications/unread-count", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ count: alerts.filter((a) => !a.is_read).length }),
    }),
  );

  await page.route("**/api/v1/notifications/read-all", (route) => {
    for (const a of alerts) {
      a.is_read = true;
      a.read_at = "2026-12-27T11:00:00Z";
    }
    return route.fulfill({ status: 204, body: "" });
  });

  await page.route("**/api/v1/notifications/*/read", (route) => {
    const id = route
      .request()
      .url()
      .match(/\/notifications\/([^/]+)\/read/)?.[1];
    const found = alerts.find((a) => a.id === id);
    if (found) {
      found.is_read = true;
      found.read_at = "2026-12-27T10:30:00Z";
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ is_read: true, read_at: "2026-12-27T10:30:00Z" }),
    });
  });

  await page.route("**/api/v1/notifications?*", (route) => {
    const url = new URL(route.request().url());
    let rows = [...alerts];
    if (url.searchParams.get("is_read") === "false") rows = rows.filter((a) => !a.is_read);
    const type = url.searchParams.get("notification_type");
    if (type) rows = rows.filter((a) => a.notification_type === type);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: rows, next: null }),
    });
  });

  await page.goto("/admin/notifications");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(page.getByTestId("centre-unread-count")).toContainText("2");
  await expect(page.getByTestId("centre-notification-row")).toHaveCount(3);

  // Filter unread only -> 2 rows
  await page.getByLabel("Unread only").click();
  await expect(page.getByTestId("centre-notification-row")).toHaveCount(2);

  // Mark one read inline -> 1 unread row left
  await page.getByRole("button", { name: "Mark read" }).first().click();
  await expect(page.getByTestId("centre-unread-count")).toContainText("1");
  await expect(page.getByTestId("centre-notification-row")).toHaveCount(1);

  // Mark all read -> empty unread list & badge gone
  await page.getByTestId("centre-mark-all-read").click();
  await expect(page.getByTestId("centre-unread-count")).toHaveCount(0);
  await expect(page.getByTestId("centre-notifications-empty")).toBeVisible();
});

test("PG-67 expenses (/admin/expenses): categories CRUD, create, edit via get, and delete", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, ownerMe());
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));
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
        id: "pm-bkash",
        code: "bkash",
        name: "bKash",
        name_bn: "বিকাশ",
        requires_reference: true,
        is_active: true,
      },
    ]),
  );

  const categories = [
    { id: "cat-1", name: "Utilities", name_bn: "ইউটিলিটি" },
    { id: "cat-2", name: "Tea & Snacks", name_bn: "চা ও নাস্তা" },
  ];

  const expenses = [
    {
      id: "exp-1",
      branch: { id: "b1", name: "Mirpur" },
      category: { id: "cat-1", name: "Utilities" },
      amount: "500.00",
      expense_date: "2026-12-20",
      payment_method: "bkash",
      from_drawer: false,
      shift_id: null as string | null,
      note: "Internet bill",
      created_by: { id: "u1", name: "Rahim" },
      created_at: "2026-12-20T10:00:00Z",
    },
  ];

  await page.route("**/api/v1/expense-categories**", (route) => {
    const req = route.request();
    const url = req.url();
    if (req.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(paged(categories)),
      });
    }
    if (req.method() === "POST") {
      const body = req.postDataJSON() as { name: string; name_bn?: string };
      const created = {
        id: `cat-${categories.length + 1}`,
        name: body.name,
        name_bn: body.name_bn ?? "",
      };
      categories.push(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    if (req.method() === "DELETE") {
      const id = url.split("/expense-categories/")[1];
      if (id === "cat-1") {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify(envelope("CONFLICT", "Category in use")),
        });
      }
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fallback();
  });

  const fetchedIds: string[] = [];
  await page.route("**/api/v1/expenses**", (route) => {
    const req = route.request();
    const match = req.url().match(/\/expenses\/([^/?]+)/);
    const id = match?.[1];

    if (id && req.method() === "GET") {
      fetchedIds.push(id);
      const found = expenses.find((e) => e.id === id);
      return route.fulfill({
        status: found ? 200 : 404,
        contentType: "application/json",
        body: JSON.stringify(found ?? envelope("NOT_FOUND")),
      });
    }
    if (id && req.method() === "PATCH") {
      const body = req.postDataJSON() as { amount?: string; note?: string };
      const found = expenses.find((e) => e.id === id);
      if (found) {
        if (body.amount) found.amount = body.amount;
        if (body.note !== undefined) found.note = body.note;
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(found),
      });
    }
    if (id && req.method() === "DELETE") {
      const idx = expenses.findIndex((e) => e.id === id);
      if (idx >= 0) expenses.splice(idx, 1);
      return route.fulfill({ status: 204, body: "" });
    }
    if (!id && req.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: expenses, next: null }),
      });
    }
    if (!id && req.method() === "POST") {
      const body = req.postDataJSON() as {
        branch_id: string;
        expense_category_id: string;
        amount: string;
        expense_date: string;
        payment_method_id: string;
        from_drawer: boolean;
        note?: string;
      };
      const cat = categories.find((c) => c.id === body.expense_category_id);
      const created = {
        id: `exp-${expenses.length + 1}`,
        branch: { id: "b1", name: "Mirpur" },
        category: { id: body.expense_category_id, name: cat?.name ?? "Other" },
        amount: body.amount,
        expense_date: body.expense_date,
        payment_method: body.payment_method_id === "pm-bkash" ? "bkash" : "cash",
        from_drawer: body.from_drawer,
        shift_id: null,
        note: body.note ?? "",
        created_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-27T10:00:00Z",
      };
      expenses.unshift(created);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
    }
    return route.fallback();
  });

  await page.goto("/admin/expenses");
  await expect(page.getByTestId("expenses-total")).toContainText("500.00");

  // 1. Manage categories: add Transport, conflict when deleting in-use Utilities
  await page.getByTestId("manage-categories-btn").click();
  const catDialog = page.getByRole("dialog", { name: "Expense categories" });
  await catDialog
    .getByLabel(/^Name\b/)
    .first()
    .fill("Transport");
  await catDialog.getByLabel("Name in Bangla").fill("যাতায়াত");
  await catDialog.getByTestId("category-save-btn").click();
  await expect(catDialog.getByText("Transport")).toBeVisible();

  await catDialog.getByRole("button", { name: "Delete Utilities" }).click();
  await expect(catDialog.getByText(/cannot be deleted/i)).toBeVisible();
  await catDialog.getByRole("button", { name: "Close" }).click();

  // 2. Create new expense
  await page.getByTestId("new-expense-btn").click();
  const expDialog = page.getByRole("dialog", { name: "New expense" });
  await expDialog.getByLabel(/^Category/).selectOption("cat-3");
  await expDialog.getByLabel(/^Amount/).fill("1200.00");
  await expDialog.getByLabel(/^Payment method/).selectOption("pm-bkash");
  await expDialog.getByLabel(/^Note/).fill("Van delivery");
  await expDialog.getByTestId("expense-dialog-save").click();
  await expect(page.getByTestId("expenses-total")).toContainText("1,700.00");

  // 3. Edit Utilities expense (calls expenses.get + PATCH)
  await page.getByRole("button", { name: "Edit Utilities" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit expense" });
  await expect(editDialog.getByLabel(/^Note/)).toHaveValue("Internet bill");
  expect(fetchedIds).toContain("exp-1");
  await editDialog.getByLabel(/^Amount/).fill("600.00");
  await editDialog.getByTestId("expense-dialog-save").click();
  await expect(page.getByTestId("expenses-total")).toContainText("1,800.00");

  // 4. Delete Transport expense
  await page.getByRole("button", { name: "Delete Transport" }).click();
  const confirmDialog = page.getByRole("dialog", { name: "Delete this expense?" });
  await confirmDialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("expenses-total")).toContainText("600.00");
});

test("PG-69..PG-72 and PG-74 reports: breakdown, top products, P&L, dues, expiry and export links", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, ownerMe());
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));

  await page.route("**/api/v1/reports/sales/breakdown?*", (route) => {
    const by = new URL(route.request().url()).searchParams.get("by");
    const isPm = by === "payment_method";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        by: by ?? "product",
        scope: "all",
        rows: isPm
          ? [
              {
                key: "pm-cash",
                label: "Cash",
                code: "cash",
                bills: 12,
                quantity: null,
                sales_total: "8500.00",
                discount_total: null,
                profit: null,
              },
            ]
          : [
              {
                key: "v1",
                label: "Napa 500mg",
                code: "NAPA-500",
                bills: 10,
                quantity: "25.000",
                sales_total: "5000.00",
                discount_total: "100.00",
                profit: "1400.00",
              },
            ],
        totals: {
          quantity: isPm ? null : "25.000",
          sales_total: isPm ? "8500.00" : "5000.00",
          discount_total: isPm ? null : "100.00",
          profit: isPm ? null : "1400.00",
        },
      }),
    });
  });

  await stub(page, "reports/products/top?*", 200, [
    {
      variant: {
        id: "v1",
        sku: "NAPA-500",
        name: "Strip",
        product_name: "Napa 500mg",
        unit_code: "box",
      },
      quantity_sold: "40.000",
      sales_total: "4800.00",
    },
  ]);

  await stub(page, "reports/profit-loss?*", 200, {
    date_from: "2026-12-01",
    date_to: "2026-12-28",
    sales: "10000.00",
    returns: "500.00",
    net_sales: "9500.00",
    cost_of_goods: "6000.00",
    gross_profit: "3500.00",
    expenses_by_category: [{ category_id: "cat-1", category: "Utilities", amount: "800.00" }],
    expenses_total: "800.00",
    net_profit: "2700.00",
  });

  await page.route("**/api/v1/reports/dues?*", (route) => {
    const type = new URL(route.request().url()).searchParams.get("type") ?? "customer";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        type,
        as_of: "2026-12-28",
        rows: [
          {
            party: { id: "p1", name: type === "supplier" ? "Square Pharma" : "Karim Traders" },
            balance: "2400.00",
            oldest_date: "2026-12-10",
          },
        ],
        total: "2400.00",
      }),
    });
  });

  await stub(page, "reports/expiry?*", 200, [
    {
      branch_id: "b1",
      variant: {
        id: "v1",
        sku: "NAPA-500",
        name: "Strip",
        product_name: "Napa 500mg",
        unit_code: "box",
      },
      batch_no: "B-OLD",
      expiry_date: "2026-12-20",
      days_to_expiry: -8,
      quantity: "3.000",
      value: "300.00",
    },
    {
      branch_id: "b1",
      variant: {
        id: "v2",
        sku: "SECLO-20",
        name: "Box",
        product_name: "Seclo 20mg",
        unit_code: "box",
      },
      batch_no: "B-SOON",
      expiry_date: "2027-01-10",
      days_to_expiry: 13,
      quantity: "5.000",
      value: "550.00",
    },
  ]);

  // PG-69 Sales breakdown
  await page.goto("/admin/reports/sales-breakdown");
  await expect(page.getByTestId("breakdown-row")).toContainText("Napa 500mg");
  await expect(page.getByTestId("breakdown-totals")).toContainText("1,400.00");
  await expect(page.getByRole("link", { name: "Export PDF" })).toHaveAttribute(
    "href",
    /\/api\/v1\/reports\/sales-breakdown\/export\?format=pdf/,
  );
  await page.getByLabel("Group by").selectOption("payment_method");
  await expect(page.getByTestId("breakdown-row")).toContainText("Cash");
  await expect(page.getByTestId("breakdown-totals")).toContainText("8,500.00");

  // PG-70 Top products
  await page.getByRole("link", { name: "Best & worst" }).click();
  await expect(page).toHaveURL(/\/admin\/reports\/top-products/);
  await expect(page.getByTestId("top-product-row")).toContainText("Napa 500mg");
  await expect(page.getByRole("link", { name: "Export Excel" })).toHaveAttribute(
    "href",
    /\/api\/v1\/reports\/top-products\/export\?format=xlsx/,
  );

  // PG-71 Profit & loss
  await page.getByRole("link", { name: "Profit & loss" }).click();
  await expect(page).toHaveURL(/\/admin\/reports\/profit-loss/);
  await expect(page.getByTestId("pl-net-profit")).toContainText("2,700.00");
  await expect(page.getByTestId("pl-statement")).toContainText("Utilities");

  // PG-72 Dues
  await page.getByRole("link", { name: "Dues" }).click();
  await expect(page).toHaveURL(/\/admin\/reports\/dues/);
  await expect(page.getByTestId("dues-row")).toContainText("Karim Traders");
  await page.getByLabel("Party type").selectOption("supplier");
  await expect(page.getByTestId("dues-row")).toContainText("Square Pharma");
  await expect(page.getByTestId("dues-total")).toContainText("2,400.00");

  // PG-74 Expiry
  await page.getByRole("link", { name: "Expiry" }).click();
  await expect(page).toHaveURL(/\/admin\/reports\/expiry/);
  await expect(page.getByTestId("expiry-row")).toHaveCount(2);
  await expect(page.getByText("Expired 8d ago")).toBeVisible();
  await expect(page.getByText("13d left")).toBeVisible();
  await expect(page.getByTestId("expiry-totals")).toContainText("850.00");
});

test("PG-73 VAT report (/admin/reports/vat): Mushak 9.1 summary, 6.2 sales and 6.1 purchase registers", async ({
  page,
}) => {
  await stub(page, "auth/me", 200, ownerMe());
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));

  await page.route("**/api/v1/reports/vat?*", (route) => {
    const url = new URL(route.request().url());
    const reg = url.searchParams.get("register") ?? "summary";
    const month = url.searchParams.get("month") ?? "2026-12";
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        month,
        register: reg,
        vat_regime: "standard",
        summary:
          reg === "summary"
            ? {
                bills_count: 18,
                sales_total: "23000.00",
                sales_by_tax_type: [
                  {
                    tax_type: "standard",
                    rate: "15.00",
                    taxable: "20000.00",
                    sd: "0.00",
                    vat: "3000.00",
                  },
                ],
                sd_total: "0.00",
                sales_vat_total: "3000.00",
                vat_rounding: "0.00",
                returns_count: 1,
                returns_total: "1150.00",
                returns_sd: "0.00",
                returns_vat: "150.00",
                receipts_count: 2,
                purchase_value: "10000.00",
                purchase_vat_total: "1500.00",
                input_credit: "1500.00",
                net_vat_payable: "1350.00",
                net_sd_payable: "0.00",
                turnover: "21850.00",
                turnover_tax_percent: null,
                turnover_tax: null,
              }
            : null,
        sales:
          reg === "sales"
            ? [
                {
                  kind: "sale",
                  id: "sale-1",
                  document_no: "INV-0001",
                  credit_note_no: null,
                  bill_no: "INV-0001",
                  at: "2026-12-15T10:00:00Z",
                  buyer_name: "Dhaka Hospital",
                  buyer_bin: "009876543-0102",
                  taxable: "10000.00",
                  sd: "0.00",
                  vat: "1500.00",
                  total: "11500.00",
                },
                {
                  kind: "return",
                  id: "ret-1",
                  document_no: "RET-0001",
                  credit_note_no: "CN-0001",
                  bill_no: "INV-0001",
                  at: "2026-12-16T11:00:00Z",
                  buyer_name: "Dhaka Hospital",
                  buyer_bin: "009876543-0102",
                  taxable: "1000.00",
                  sd: "0.00",
                  vat: "150.00",
                  total: "1150.00",
                },
              ]
            : null,
        purchases:
          reg === "purchases"
            ? [
                {
                  id: "gr-1",
                  receipt_no: "GR-0004",
                  supplier_invoice_no: "SUP-INV-9",
                  at: "2026-12-10T09:00:00Z",
                  supplier_name: "Square Distributors",
                  supplier_bin: "005556667-0101",
                  value: "10000.00",
                  sd: "0.00",
                  vat: "1500.00",
                  total: "11500.00",
                },
              ]
            : null,
      }),
    });
  });

  await page.goto("/admin/reports/vat");
  await expect(page.getByTestId("vat-regime-badge")).toContainText("Standard VAT");
  await expect(page.getByTestId("vat-net-payable")).toContainText("1,350.00");
  await expect(page.getByTestId("export-pdf-link")).toHaveAttribute(
    "href",
    /\/api\/v1\/reports\/vat\/export\?format=pdf.*register=summary/,
  );

  // Mushak 6.2 sales register
  await page.getByRole("tab", { name: /Mushak 6\.2/ }).click();
  await expect(page.getByTestId("vat-sales-row")).toHaveCount(2);
  await expect(page.getByTestId("vat-sales-register")).toContainText("009876543-0102");
  await expect(page.getByTestId("vat-sales-register")).toContainText("CN-0001");

  // Mushak 6.1 purchase register
  await page.getByRole("tab", { name: /Mushak 6\.1/ }).click();
  await expect(page.getByTestId("vat-purchase-row")).toHaveCount(1);
  await expect(page.getByTestId("vat-purchases-register")).toContainText("Square Distributors");
  await expect(page.getByTestId("vat-purchases-register")).toContainText("005556667-0101");
});
