import { expect, test, type Page, type Route } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { envelope, paged, stub } from "./helpers/api";

// F2-04: shift history (PG-37), shift detail (PG-38), and the approval dialog's locked PIN (PG-39).

const shift = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  branch: { id: "b1", name: "Mirpur" },
  register: { id: "r1", name: "Counter 1" },
  user: { id: "u2", full_name: "Karim Mia" },
  status: "closed",
  opening_cash: "2000.00",
  expected_cash: "13950.00",
  counted_cash: "13900.00",
  cash_difference: "-50.00",
  close_note: "",
  opened_at: "2026-12-12T03:00:00Z",
  closed_at: "2026-12-12T12:00:00Z",
  ...overrides,
});
const SUMMARY = {
  opening_cash: "2000.00",
  sales_count: 42,
  sales_total: "18450.00",
  by_payment_method: [{ method: "cash", amount: "18450.00" }],
  returns_total: "0.00",
  voids_count: 0,
  voids_total: "0.00",
  cash_in: "500.00",
  cash_out: "1000.00",
  drawer_expenses: "0.00",
  drawer_supplier_payments: "0.00",
  due_collections: "0.00",
  failed_payments: "0.00",
  tax_total: "1650.00",
};

async function list(page: Page, path: string, body: unknown) {
  const queries: URLSearchParams[] = [];
  await page.route(new RegExp(`/api/v1/${path}(\\?.*)?$`), (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    queries.push(new URL(route.request().url()).searchParams);
    const answer = Array.isArray(body) ? paged(body) : body;
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(answer) });
  });
  return queries;
}

test.beforeEach(async ({ context, baseURL, page }) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(
    page,
    "auth/me",
    200,
    makeMe({ permissions: ["shift.view_all", "register.manage", "member.manage"] }),
  );
  await list(page, "branches", [
    {
      id: "b1",
      code: "MIR",
      name: "Mirpur",
      address: "",
      phone: "",
      bin_number: "",
      status: "active",
    },
  ]);
  await list(page, "registers", [
    { id: "r1", branch_id: "b1", code: "C1", name: "Counter 1", status: "active" },
  ]);
  await list(page, "members", [
    {
      id: "m2",
      user: { id: "u2", full_name: "Karim Mia", phone: "", email: null },
      role: { id: "rc", name: "Cashier" },
      all_branches: true,
      branches: [],
      status: "active",
      has_pin: true,
      pin_locked_until: null,
      joined_at: "2026-12-01T00:00:00Z",
    },
  ]);
});

test("shifts: filters go to the list call; short, over and open shifts are shown apart", async ({
  page,
}) => {
  const queries = await list(page, "shifts", [
    shift("s1"),
    shift("s2", { cash_difference: "20.00", counted_cash: "13970.00" }),
    shift("s3", {
      status: "open",
      expected_cash: null,
      counted_cash: null,
      cash_difference: null,
      closed_at: null,
    }),
  ]);
  await page.goto("/admin/dashboard");
  await page
    .getByRole("navigation", { name: "Dashboard" })
    .getByRole("link", { name: "Shifts" })
    .click();
  await expect(page).toHaveURL(/\/admin\/shifts$/);
  await expect(page.getByRole("cell", { name: "Short by ৳50.00" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Over by ৳20.00" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Open" })).toBeVisible();
  await expect(page.getByTestId("total-difference")).toContainText("Short by ৳30.00");

  await page.getByLabel("Cashier").selectOption("u2");
  await expect(page).toHaveURL(/user_id=u2/);
  await page.getByLabel("Status").selectOption("closed");
  await expect.poll(() => queries.at(-1)?.toString()).toBe("user_id=u2&status=closed");

  await stub(page, "shifts/s1", 200, shift("s1"), "GET");
  await page.getByRole("link", { name: "Karim Mia" }).first().click();
  await expect(page).toHaveURL(/\/admin\/shifts\/s1$/);
});

test("shift detail: cash, totals, movements and the frozen Z-report", async ({ page }) => {
  await stub(page, "shifts/s1", 200, shift("s1", { close_note: "Short note was found" }), "GET");
  await stub(page, "shifts/s1/summary", 200, SUMMARY, "GET");
  await stub(page, "shifts/s1/cash-movements", 200, [
    {
      id: "m1",
      direction: "out",
      amount: "1000.00",
      reason: "Bank deposit",
      created_at: "2026-12-12T08:00:00Z",
    },
  ]);
  const reports: number[] = [];
  await page.route("**/api/v1/shifts/s1/z-report", (route) => {
    reports.push(1);
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        shift_id: "s1",
        shop: { id: "s", name: "Demo Grocery" },
        branch: { id: "b1", name: "Mirpur" },
        register: { id: "r1", name: "Counter 1" },
        cashier: { id: "u2", full_name: "Karim Mia" },
        opened_at: "2026-12-12T03:00:00Z",
        closed_at: "2026-12-12T12:00:00Z",
        generated_at: "2026-12-12T12:00:00Z",
        summary: {
          ...SUMMARY,
          expected_cash: "13950.00",
          counted_cash: "13900.00",
          cash_difference: "-50.00",
        },
      }),
    });
  });
  await page.goto("/admin/shifts/s1");
  await expect(page.getByRole("heading", { name: "Karim Mia · Counter 1" })).toBeVisible();
  const cash = page.getByTestId("shift-cash");
  await expect(cash).toContainText("13,950.00");
  await expect(cash).toContainText("Short by ৳50.00");
  await expect(page.getByText("Cashier's note: Short note was found")).toBeVisible();
  await expect(page.getByTestId("z-sales-total")).toContainText("18,450.00");
  await expect(page.getByTestId("cash-moves")).toContainText("Bank deposit");
  expect(reports).toEqual([]);

  await page.getByRole("button", { name: "Show Z-report" }).click();
  await expect(page.getByTestId("z-report")).toContainText("Demo Grocery");
  await expect(page.getByRole("button", { name: "Print Z-report" })).toBeVisible();
  expect(reports).toEqual([1]);
});

test("an open shift has no Z-report yet", async ({ page }) => {
  await stub(
    page,
    "shifts/s3",
    200,
    shift("s3", {
      status: "open",
      expected_cash: null,
      counted_cash: null,
      cash_difference: null,
      closed_at: null,
    }),
    "GET",
  );
  await stub(page, "shifts/s3/summary", 200, SUMMARY, "GET");
  await stub(page, "shifts/s3/cash-movements", 200, []);
  await page.goto("/admin/shifts/s3");
  await expect(page.getByText("The Z-report is made when the shift closes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show Z-report" })).toHaveCount(0);
});

test("approval dialog: a locked manager PIN says until when", async ({ page }) => {
  await page.unroute("**/api/v1/auth/me");
  await stub(page, "auth/me", 200, makeMe({ context: { open_shift_id: "sh1" } }));
  await stub(page, "shifts/sh1/cash-movements", 200, [], "GET");
  await stub(page, "shifts/sh1/cash-movements", 403, envelope("APPROVAL_REQUIRED"), "POST");
  await stub(page, "approvals/managers?action=cash_out", 200, [
    { user_id: "u9", full_name: "Karim Mia" },
  ]);
  await stub(
    page,
    "approvals",
    423,
    envelope("AUTH_LOCKED", "Locked", { locked_until: "2026-12-13T05:10:00Z" }),
    "POST",
  );
  await page.route("**/api/v1/stock/lookup?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ variant_id: "x", quantity_on_hand: "0", batches: [] }),
    }),
  );
  await page.route("**/api/v1/sales?**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ results: [], next: null }),
    }),
  );
  await page.goto("/pos");
  await expect(page.getByRole("combobox", { name: "Search or scan a product" })).toBeFocused();
  await page.keyboard.press("F8");
  const dialog = page.getByRole("dialog", { name: "Cash in and out" });
  await dialog.getByRole("radio", { name: "Cash out" }).click();
  await dialog.getByLabel(/^Amount/).fill("100");
  await dialog.getByLabel(/^Reason/).fill("Tea");
  await dialog.getByRole("button", { name: "Save cash out" }).click();
  const approval = page.getByRole("dialog", { name: "Manager approval" });
  await expect(approval.getByRole("button", { name: "Approve" })).toBeVisible();
  await expect(approval.locator(":focus")).toHaveCount(1);
  await page.keyboard.type("1234");
  await page.keyboard.press("Enter");
  await expect(approval.getByText(/Too many wrong PINs\. Try again at/)).toBeVisible();
});
