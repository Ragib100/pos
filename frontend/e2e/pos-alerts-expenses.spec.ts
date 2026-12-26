import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F1-12: In-app alerts bell menu (PG-66) and drawer expense entry at the counter (PG-68).

type MockNotification = {
  id: string;
  notification_type: string;
  title: string;
  message: string;
  branch_id: string | null;
  entity_type: string;
  entity_id: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

type MockExpense = {
  id: string;
  branch: { id: string; name: string };
  category: { id: string; name: string };
  amount: string;
  expense_date: string;
  payment_method: string;
  from_drawer: boolean;
  shift_id: string | null;
  note: string;
  created_by: { id: string; name: string };
  created_at: string;
};

test.beforeEach(async ({ context, baseURL }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
});

test("PG-66 terminal alerts bell: badge count, filters, open alert to mark read & navigate, mark all read", async ({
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
          type: "pharmacy",
          currency_code: "BDT",
          timezone: "Asia/Dhaka",
          default_language: "bn",
          enabled_modules: { batch_expiry: true },
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Manager", max_discount_percent: "10.00", is_owner: false },
        permissions: ["sale.create", "notification.view", "stock.view", "expense.manage"],
        open_shift_id: "sh1",
      },
    }),
  );

  // Supporting stubs for /pos and destination /admin/stock
  await stub(page, "sales?*", 200, { results: [], next: null });
  await stub(page, "promotions/active*", 200, []);
  await stub(page, "stock/levels*", 200, paged([]));
  await stub(page, "categories*", 200, paged([]));
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));

  const alerts: MockNotification[] = [
    {
      id: "n-exp",
      notification_type: "expiry",
      title: "Napa 500mg expires in 10 days",
      message: "Batch B-2026 expires soon at Mirpur.",
      branch_id: "b1",
      entity_type: "batch",
      entity_id: "batch-1",
      is_read: false,
      read_at: null,
      created_at: "2026-12-26T09:00:00Z",
    },
    {
      id: "n-low",
      notification_type: "low_stock",
      title: "Seclo 20mg is low on stock",
      message: "Only 3 boxes left at Mirpur.",
      branch_id: "b1",
      entity_type: "variant",
      entity_id: "v-1",
      is_read: false,
      read_at: null,
      created_at: "2026-12-26T08:30:00Z",
    },
    {
      id: "n-due",
      notification_type: "due_overdue",
      title: "Karim Traders due overdue",
      message: "৳2,500.00 overdue by 7 days.",
      branch_id: null,
      entity_type: "customer",
      entity_id: "c-1",
      is_read: true,
      read_at: "2026-12-25T12:00:00Z",
      created_at: "2026-12-25T10:00:00Z",
    },
  ];

  const readIds: string[] = [];
  let readAllCalls = 0;

  await page.route("**/api/v1/notifications/unread-count", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ count: alerts.filter((a) => !a.is_read).length }),
    }),
  );

  await page.route("**/api/v1/notifications/read-all", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    readAllCalls += 1;
    for (const item of alerts) {
      item.is_read = true;
      item.read_at = "2026-12-26T10:00:00Z";
    }
    return route.fulfill({ status: 204, body: "" });
  });

  await page.route("**/api/v1/notifications/*/read", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const match = route
      .request()
      .url()
      .match(/\/notifications\/([^/]+)\/read/);
    const id = match?.[1] ?? "";
    readIds.push(id);
    const found = alerts.find((a) => a.id === id);
    if (found) {
      found.is_read = true;
      found.read_at = "2026-12-26T09:45:00Z";
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ is_read: true, read_at: "2026-12-26T09:45:00Z" }),
    });
  });

  await page.route("**/api/v1/notifications?*", (route) => {
    const url = new URL(route.request().url());
    const isReadParam = url.searchParams.get("is_read");
    const typeParam = url.searchParams.get("notification_type");
    let rows = [...alerts];
    if (isReadParam === "false") rows = rows.filter((a) => !a.is_read);
    if (typeParam) rows = rows.filter((a) => a.notification_type === typeParam);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: rows, next: null }),
    });
  });

  await page.goto("/pos");

  const bell = page.getByRole("button", { name: /^Alerts/ });

  // Bell badge shows 2 unread alerts
  await expect(bell.getByTestId("notification-badge")).toHaveText("2");

  // Open alerts menu
  await bell.click();
  const dialog = page.getByRole("dialog", { name: "Alerts" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("notification-item")).toHaveCount(3);

  // Filter unread only -> 2 items
  await dialog.getByLabel("Unread only").click();
  await expect(dialog.getByTestId("notification-item")).toHaveCount(2);

  // Filter by expiry type -> 1 item
  await dialog.getByLabel("Filter by alert type").selectOption("expiry");
  await expect(dialog.getByTestId("notification-item")).toHaveCount(1);
  await expect(dialog.getByText("Napa 500mg expires in 10 days")).toBeVisible();

  // Click expiry alert -> marks read and navigates to expiring stock (PG-32)
  await dialog.getByTestId("notification-item").first().click();
  await expect(page).toHaveURL(/\/admin\/stock\?view=expiring&branch_id=b1/);
  await expect(page.getByRole("heading", { name: "Stock levels" })).toBeVisible();
  expect(readIds).toEqual(["n-exp"]);

  // Badge on admin shell now shows 1 unread alert; Mark all read clears badge
  await expect(bell.getByTestId("notification-badge")).toHaveText("1");
  await bell.click();
  const adminDialog = page.getByRole("dialog", { name: "Alerts" });
  await adminDialog.getByTestId("mark-all-read-btn").click();
  await expect(bell.getByTestId("notification-badge")).toHaveCount(0);
  expect(readAllCalls).toBe(1);
});

test("PG-68 drawer expense: navigate from /pos, validate and save cash expense from drawer", async ({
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
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create", "expense.manage"],
        open_shift_id: "sh1",
      },
    }),
  );

  await stub(page, "sales?*", 200, { results: [], next: null });
  await stub(page, "promotions/active*", 200, []);
  await stub(
    page,
    "expense-categories*",
    200,
    paged([
      { id: "cat-1", name: "Tea & Snacks", name_bn: "চা ও নাস্তা" },
      { id: "cat-2", name: "Stationery", name_bn: "স্টেশনারি" },
    ]),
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

  const expenses: MockExpense[] = [];
  const createBodies: unknown[] = [];

  await page.route("**/api/v1/expenses*", (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: expenses, next: null }),
      });
    }
    if (req.method() === "POST") {
      const body = req.postDataJSON() as {
        branch_id: string;
        expense_category_id: string;
        amount: string;
        expense_date: string;
        payment_method_id: string;
        from_drawer: boolean;
        note?: string;
      };
      createBodies.push(body);
      const created: MockExpense = {
        id: `exp-${expenses.length + 1}`,
        branch: { id: "b1", name: "Mirpur" },
        category: {
          id: body.expense_category_id,
          name: body.expense_category_id === "cat-1" ? "Tea & Snacks" : "Stationery",
        },
        amount: body.amount,
        expense_date: body.expense_date,
        payment_method: "cash",
        from_drawer: body.from_drawer,
        shift_id: "sh1",
        note: body.note ?? "",
        created_by: { id: "u1", name: "Rahim" },
        created_at: "2026-12-26T10:15:00Z",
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

  // Start on /pos and click Expenses link
  await page.goto("/pos");
  await page.getByRole("link", { name: "Expenses" }).click();
  await expect(page).toHaveURL(/\/pos\/expenses/);
  await expect(page.getByTestId("from-drawer-badge")).toBeVisible();

  // Submitting empty shows validation errors
  await page.getByTestId("save-expense-btn").click();
  await expect(page.getByText("Choose an expense category.")).toBeVisible();
  await expect(page.getByText("Enter an amount above zero.")).toBeVisible();
  expect(createBodies).toHaveLength(0);

  // Fill category, amount and note and save
  await page.getByLabel(/^Category/).selectOption("cat-1");
  await page.getByLabel(/^Amount/).fill("125.50");
  await page.getByLabel(/^Note/).fill("Evening tea");
  await page.getByTestId("save-expense-btn").click();

  await expect(page.getByTestId("expense-saved")).toContainText("Tea & Snacks");
  await expect(page.getByTestId("expense-saved")).toContainText("125.50");

  expect(createBodies).toHaveLength(1);
  expect(createBodies[0]).toMatchObject({
    branch_id: "b1",
    expense_category_id: "cat-1",
    amount: "125.50",
    payment_method_id: "pm-cash",
    from_drawer: true,
    note: "Evening tea",
  });

  // Recorded drawer expense appears in this shift's list and updates total
  await expect(page.getByTestId("shift-expenses-list")).toContainText("Tea & Snacks");
  await expect(page.getByTestId("shift-expenses-list")).toContainText("Evening tea");
  await expect(page.getByTestId("shift-expenses-total")).toContainText("125.50");
});

test("PG-68 drawer expense prompts to open a shift when none is open", async ({ page }) => {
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
          bin_number: "",
          terms_accepted: true,
        },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        role: { id: "role1", name: "Cashier", max_discount_percent: "5.00", is_owner: false },
        permissions: ["sale.create", "expense.manage"],
        open_shift_id: null,
      },
    }),
  );

  await stub(page, "expense-categories*", 200, paged([]));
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

  await page.goto("/pos/expenses");
  const alert = page.getByTestId("expense-no-shift");
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("link", { name: "Open shift" })).toHaveAttribute(
    "href",
    "/pos/shift/open",
  );
  await expect(page.getByTestId("save-expense-btn")).toBeDisabled();
});
