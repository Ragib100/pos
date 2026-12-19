import { expect, test, type Page } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-08: Customers list (PG-49), customer detail (PG-50), customer groups & prices (PG-51),
// gift cards (PG-52), and overdue dues (PG-53).

const GROUPS = [
  { id: "grp-1", name: "Wholesale", discount_percent: "5.00" },
  { id: "grp-2", name: "VIP", discount_percent: "10.00" },
];

const KARIM = {
  id: "cust-1",
  name: "Karim Traders",
  phone: "01711000001",
  email: "karim@example.com",
  address: "Mirpur 10",
  birthday: "1990-05-12",
  group: { id: "grp-1", name: "Wholesale" },
  credit_limit: "1000.00",
  due_balance: "300.00",
  store_credit_balance: "0.00",
  loyalty_points: 50,
  status: "active",
  created_at: "2026-12-01T00:00:00Z",
};

const ZERO_BALANCE_CUST = {
  ...KARIM,
  id: "cust-2",
  name: "Nadia Rahman",
  phone: "01811223344",
  due_balance: "0.00",
  store_credit_balance: "0.00",
  loyalty_points: 10,
};

async function setupAdmin(page: Page) {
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
        role: { id: "role1", name: "Manager", max_discount_percent: "15.00", is_owner: false },
        permissions: [
          "customer.view",
          "customer.manage",
          "loyalty.adjust",
          "giftcard.manage",
          "sale.create",
          "sale.view_all",
        ],
        open_shift_id: "sh1",
      },
    }),
  );
  await stub(page, "customer-groups*", 200, paged(GROUPS));
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-49 customers list: URL filters, create customer, and open detail", async ({ page }) => {
  await setupAdmin(page);

  const queries: string[] = [];
  const list = [KARIM];
  await page.route("**/api/v1/customers?*", (route) => {
    queries.push(route.request().url());
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: list, next: null }),
    });
  });
  await page.route("**/api/v1/customers", (route) => {
    if (route.request().method() === "GET") {
      queries.push(route.request().url());
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ results: list, next: null }),
      });
    }
    const body = route.request().postDataJSON() as Record<string, unknown>;
    const created = {
      ...ZERO_BALANCE_CUST,
      id: "cust-new",
      name: String(body.name),
      phone: String(body.phone),
      credit_limit: String(body.credit_limit ?? "0.00"),
    };
    list.push(created);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(created),
    });
  });

  await page.goto("/admin/customers");
  await expect(page.getByText("Karim Traders")).toBeVisible();

  await page.getByLabel("Group").selectOption("grp-1");
  await expect(page).toHaveURL(/group_id=grp-1/);
  await page.getByLabel("Due").selectOption("true");
  await expect(page).toHaveURL(/has_due=true/);
  await expect
    .poll(() => queries.some((u) => u.includes("group_id=grp-1") && u.includes("has_due=true")))
    .toBe(true);

  await page.getByTestId("add-customer-btn").click();
  const dialog = page.getByRole("dialog", { name: "New customer" });
  await dialog.getByRole("textbox", { name: /^Name/ }).fill("Hasan Ali");
  await dialog.getByRole("textbox", { name: /^Phone/ }).fill("01911223344");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Hasan Ali")).toBeVisible();
});

test("PG-50 customer detail: profile update, tabs, loyalty adjust, due collect, and anonymize", async ({
  page,
}) => {
  await setupAdmin(page);

  let currentCustomer = { ...KARIM };
  await page.route("**/api/v1/customers/cust-1", (route) => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      currentCustomer = {
        ...currentCustomer,
        name: String(body.name ?? currentCustomer.name),
        address: String(body.address ?? currentCustomer.address),
      };
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(currentCustomer),
    });
  });
  await stub(page, "customers/cust-1/sales*", 200, {
    results: [
      {
        id: "sale-1",
        bill_no: "C1-00050",
        status: "completed",
        grand_total: "500.00",
        paid_total: "200.00",
        due_amount: "300.00",
        customer: { id: "cust-1", name: "Karim Traders" },
        cashier: { id: "u1", name: "Rahim" },
        sold_at: "2026-12-18T10:00:00Z",
      },
    ],
    next: null,
  });
  await stub(page, "customers/cust-1/ledger*", 200, {
    results: [
      {
        id: "led-1",
        balance_type: "due",
        entry_type: "credit_sale",
        amount: "300.00",
        balance_after: "300.00",
        sale_id: "sale-1",
        note: "Bill C1-00050",
        created_at: "2026-12-18T10:00:00Z",
      },
    ],
    next: null,
  });

  const loyaltyRows: {
    id: string;
    entry_type: string;
    points_delta: number;
    balance_after: number;
    sale_id: string | null;
    note: string;
    created_at: string;
  }[] = [
    {
      id: "loy-1",
      entry_type: "earn",
      points_delta: 50,
      balance_after: 50,
      sale_id: "sale-1",
      note: "Purchase",
      created_at: "2026-12-18T10:00:00Z",
    },
  ];
  await page.route("**/api/v1/customers/cust-1/loyalty*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: loyaltyRows, next: null }),
    }),
  );
  await page.route("**/api/v1/customers/cust-1/loyalty-adjustments", (route) => {
    const body = route.request().postDataJSON() as { points_delta: number; reason: string };
    currentCustomer = {
      ...currentCustomer,
      loyalty_points: currentCustomer.loyalty_points + body.points_delta,
    };
    loyaltyRows.unshift({
      id: "loy-2",
      entry_type: "adjust",
      points_delta: body.points_delta,
      balance_after: currentCustomer.loyalty_points,
      sale_id: null,
      note: body.reason,
      created_at: "2026-12-19T10:00:00Z",
    });
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ loyalty_points: currentCustomer.loyalty_points }),
    });
  });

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

  const dueRows: unknown[] = [];
  await page.route("**/api/v1/customers/cust-1/due-collections*", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { amount: string };
      currentCustomer = { ...currentCustomer, due_balance: "0.00" };
      dueRows.unshift({
        id: "dc-1",
        amount: body.amount,
        method: "cash",
        received_by: { id: "u1", name: "Manager" },
        received_at: "2026-12-19T11:00:00Z",
      });
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "dc-1", amount: body.amount, due_balance_after: "0.00" }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: dueRows, next: null }),
    });
  });

  await page.route("**/api/v1/customers/cust-1/anonymize", (route) => {
    currentCustomer = {
      ...currentCustomer,
      name: "",
      phone: "",
      email: "",
      address: "",
      status: "deleted",
    };
    return route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/admin/customers/cust-1");
  await expect(page.getByTestId("detail-due-balance")).toContainText("300.00");
  // Anonymize disabled while due > 0
  await expect(page.getByTestId("anonymize-btn")).toBeDisabled();

  // Save profile edit
  await page.getByLabel("Address").fill("Mirpur 12");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("profile-saved")).toBeVisible();

  // Sales & Ledger tabs
  await page.getByRole("tab", { name: "Sales" }).click();
  await expect(page.getByText("C1-00050")).toBeVisible();
  await page.getByRole("tab", { name: "Ledger" }).click();
  await expect(page.getByText("Bill C1-00050")).toBeVisible();

  // Loyalty tab + adjust points
  await page.getByRole("tab", { name: "Loyalty" }).click();
  const loyaltyForm = page.getByTestId("loyalty-adjust-form");
  await loyaltyForm.getByLabel(/Points change/).fill("+25");
  await loyaltyForm.getByLabel(/Reason/).fill("Birthday bonus");
  await loyaltyForm.getByRole("button", { name: "Adjust" }).click();
  await expect(page.getByTestId("detail-loyalty-points")).toContainText("75");

  // Dues tab + collect full 300.00 due -> clears balance
  await page.getByRole("tab", { name: "Dues" }).click();
  await page
    .getByTestId("admin-collect-due-form")
    .getByRole("button", { name: "Record payment" })
    .click();
  await expect(page.getByTestId("detail-due-balance")).toContainText("0.00");

  // Return to Profile -> Anonymize is now enabled (D-054)
  await page.getByRole("tab", { name: "Profile" }).click();
  await expect(page.getByTestId("anonymize-btn")).toBeEnabled();
  await page.getByTestId("anonymize-btn").click();
  const anonDialog = page.getByRole("dialog", { name: /Delete Karim Traders/ });
  await anonDialog.getByLabel(/Reason/).fill("Customer request");
  await anonDialog.getByRole("button", { name: "Delete customer" }).click();
  await expect(page.getByRole("heading", { name: "Deleted customer" })).toBeVisible();
});

test("PG-51 customer groups: create group, search variant, save special prices, conflict on delete", async ({
  page,
}) => {
  await setupAdmin(page);

  const groupsState = [...GROUPS];
  let pricesState = [
    {
      variant: {
        id: "v-rice",
        sku: "RICE-1KG",
        name: "Miniket Rice",
        product_id: "p-rice",
        product_name: "Miniket Rice",
      },
      price: "72.00",
    },
  ];

  await page.route("**/api/v1/customer-groups?*", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(paged(groupsState)) }),
  );
  await page.route("**/api/v1/customer-groups", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as { name: string; discount_percent: string };
    const created = { id: "grp-3", name: body.name, discount_percent: body.discount_percent };
    groupsState.push(created);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(created),
    });
  });
  await page.route("**/api/v1/customer-groups/*/prices", (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON() as {
        prices: { variant_id: string; price: string }[];
      };
      pricesState = body.prices.map((p) => ({
        variant: {
          id: p.variant_id,
          sku: p.variant_id === "v-oil" ? "OIL-1L" : "RICE-1KG",
          name: p.variant_id === "v-oil" ? "Soybean Oil" : "Miniket Rice",
          product_id: "p-1",
          product_name: p.variant_id === "v-oil" ? "Soybean Oil" : "Miniket Rice",
        },
        price: p.price,
      }));
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ prices: pricesState }),
      });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(pricesState) });
  });
  await page.route("**/api/v1/customer-groups/grp-1", (route) => {
    if (route.request().method() === "DELETE") {
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify(envelope("CONFLICT")),
      });
    }
    return route.fallback();
  });
  await stub(page, "variants?*", 200, {
    results: [
      {
        id: "v-oil",
        product_id: "p-oil",
        sku: "OIL-1L",
        scale_plu: null,
        name: "Soybean Oil",
        option_values: {},
        cost_price: "150.00",
        sale_price: "180.00",
        is_default: true,
        status: "active",
        barcodes: [],
        conversions: [],
        combo_items: [],
      },
    ],
    next: null,
  });

  await page.goto("/admin/customer-groups");
  await expect(page.getByTestId("group-prices-list")).toContainText("Miniket Rice");

  // Add another variant and save prices
  await page.getByLabel("Add product to price list").fill("Oil");
  await page
    .getByTestId("variant-price-results")
    .getByRole("button", { name: /Soybean Oil/ })
    .click();
  await page.getByLabel("Special price for Soybean Oil").fill("165");
  await page.getByTestId("save-prices-btn").click();
  await expect(page.getByTestId("prices-saved")).toBeVisible();

  // Delete conflict shows clear message
  await page.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: /Delete Wholesale/ })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByText(/still has customers assigned/i)).toBeVisible();

  // Create new group
  await page.getByTestId("new-group-btn").click();
  const groupDialog = page.getByRole("dialog", { name: "New group" });
  await groupDialog.getByRole("textbox", { name: /^Name/ }).fill("Corporate");
  await groupDialog.getByLabel(/Discount percent/).fill("7.5");
  await groupDialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("groups-list")).toContainText("Corporate");
});

test("PG-52 gift cards & PG-53 overdue dues", async ({ page }) => {
  await setupAdmin(page);

  const cards: {
    id: string;
    code: string;
    customer: { id: string; name: string } | null;
    initial_value: string;
    balance: string;
    expires_at: string | null;
    status: string;
    created_at: string;
  }[] = [
    {
      id: "gc-1",
      code: "GC-2026-0001",
      customer: { id: "cust-1", name: "Karim Traders" },
      initial_value: "500.00",
      balance: "350.00",
      expires_at: "2027-01-31",
      status: "active",
      created_at: "2026-12-01T00:00:00Z",
    },
  ];
  let cardDetail = {
    ...cards[0],
    transactions: [
      {
        id: "t-1",
        entry_type: "issue",
        amount_delta: "500.00",
        balance_after: "500.00",
        sale_id: null,
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
  };

  await page.route("**/api/v1/gift-cards?*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: cards, next: null }),
    }),
  );
  await page.route("**/api/v1/gift-cards", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ results: cards, next: null }),
      });
    }
    const body = route.request().postDataJSON() as { initial_value: string; code?: string };
    const created = {
      id: "gc-2",
      code: body.code || "9988776655443322",
      customer: null,
      initial_value: body.initial_value,
      balance: body.initial_value,
      expires_at: null,
      status: "active",
      created_at: "2026-12-19T10:00:00Z",
    };
    cards.unshift(created);
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(created),
    });
  });
  await page.route("**/api/v1/gift-cards/gc-1", (route) => {
    if (route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as {
        status?: string;
        expires_at?: string | null;
      };
      if (body.status) {
        cardDetail = { ...cardDetail, status: body.status };
        cards[cards.findIndex((c) => c.id === "gc-1")].status = body.status;
      }
      if ("expires_at" in body) {
        cardDetail = { ...cardDetail, expires_at: body.expires_at ?? "" };
      }
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(cardDetail) });
  });

  await page.goto("/admin/gift-cards");
  await expect(page.getByText("GC-2026-0001")).toBeVisible();

  // Issue new card
  await page.getByTestId("issue-card-btn").click();
  const issueDialog = page.getByRole("dialog", { name: "Issue gift card" });
  await issueDialog.getByLabel(/Initial value/).fill("1000");
  await issueDialog.getByRole("button", { name: "Issue card" }).click();
  await expect(page.getByTestId("issued-card-banner")).toContainText("9988776655443322");

  // Open detail and cancel GC-2026-0001
  await page.getByText("GC-2026-0001").click();
  const detailDialog = page.getByTestId("gift-card-detail-dialog");
  await expect(detailDialog).toContainText("350.00");
  await detailDialog.getByTestId("cancel-card-btn").click();
  await page
    .getByRole("dialog", { name: "Cancel this gift card?" })
    .getByRole("button", { name: "Cancel card" })
    .click();
  await expect(detailDialog).toContainText("Cancelled");
  await detailDialog.getByRole("button", { name: "Close" }).first().click();

  // PG-53 Overdue dues
  await stub(page, "customers/dues*", 200, {
    results: [
      {
        customer: {
          id: "cust-1",
          name: "Karim Traders",
          phone: "01711000001",
          group: { id: "grp-1", name: "Wholesale" },
          loyalty_points: 50,
          due_balance: "300.00",
          store_credit_balance: "0.00",
          credit_limit: "1000.00",
        },
        due_balance: "300.00",
        oldest_due_date: "2026-11-10",
        days_overdue: 39,
      },
    ],
    next: null,
  });
  await stub(page, "customers/cust-1", 200, KARIM);
  await stub(page, "customers/cust-1/due-collections*", 200, { results: [], next: null });
  await stub(page, "payment-methods*", 200, paged([]));

  await page.goto("/admin/customers/dues");
  await expect(page.getByTestId("sms-deferred-note")).toContainText(
    "SMS reminders are not available yet",
  );
  await page.getByText("Karim Traders").click();
  await expect(page).toHaveURL(/\/admin\/customers\/cust-1\?tab=dues/);
});
