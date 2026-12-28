import { expect, test } from "@playwright/test";

import { makeMe } from "../src/test/fixtures";
import { paged, stub } from "./helpers/api";

// F2-14: PG-75 per-shop data export (/admin/settings/data-export), Bangla QA across
// counter & back-office screens, 30-minute cashier quick-start guide, and accessibility landmarks.

function ownerMe() {
  return makeMe({
    context: {
      shop: {
        id: "s1",
        name: "Bismillah Store",
        name_bn: "বিসমিল্লাহ স্টোর",
        type: "grocery",
        currency_code: "BDT",
        timezone: "Asia/Dhaka",
        default_language: "bn",
        enabled_modules: { weighted: true, combos: true, loyalty: true },
        bin_number: "001234567-0101",
        terms_accepted: true,
      },
      branch: { id: "b1", name: "Mirpur" },
      register: { id: "r1", name: "Counter 1" },
      role: { id: "role-owner", name: "Owner", max_discount_percent: "100.00", is_owner: true },
      permissions: [
        "sale.create",
        "shop.settings.update",
        "data.export",
        "notification.view",
        "report.vat",
        "report.export",
      ],
      open_shift_id: "sh1",
    },
  });
}

test("PG-75 export shop data: pick scopes, poll jobs.get progress, and download signed archive", async ({
  context,
  baseURL,
  page,
}) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }]);
  await stub(page, "auth/me", 200, ownerMe());

  const exportBodies: unknown[] = [];
  await page.route("**/api/v1/shop/export", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    exportBodies.push(route.request().postDataJSON());
    return route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ job_id: "job-exp-1" }),
    });
  });

  let polls = 0;
  await page.route("**/api/v1/jobs/job-exp-1", (route) => {
    polls += 1;
    const done = polls >= 2;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "job-exp-1",
        type: "shop_export",
        status: done ? "done" : "running",
        progress: done ? 100 : 50,
        result_url: done ? "https://files.example.com/exports/shop-s1.zip?sig=abc" : null,
        errors: null,
        created_at: "2026-12-29T00:00:00Z",
        finished_at: done ? "2026-12-29T00:00:04Z" : null,
      }),
    });
  });

  await page.goto("/admin/settings/data-export");
  await expect(page.getByRole("link", { name: "Data export" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Select specific sections and start export
  await page.getByLabel("Products & prices").click();
  await page.getByLabel("Sales & bills").click();
  await page.getByTestId("start-export-btn").click();

  expect(exportBodies).toEqual([{ include: ["products", "sales"] }]);
  await expect(page.getByTestId("export-job-card")).toBeVisible();
  await expect(page.getByRole("progressbar")).toBeVisible();

  // Wait for 2s poll to complete -> download button with signed result_url appears
  const download = page.getByTestId("download-export-link");
  await expect(download).toBeVisible({ timeout: 6000 });
  await expect(download).toHaveAttribute(
    "href",
    "https://files.example.com/exports/shop-s1.zip?sig=abc",
  );
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});

test("Bangla QA, cashier onboarding guide and accessibility landmarks across counter and admin", async ({
  context,
  baseURL,
  page,
}) => {
  await context.clearCookies();
  await context.addCookies([{ name: "NEXT_LOCALE", value: "bn", url: baseURL! }]);
  await stub(page, "auth/me", 200, ownerMe());
  await stub(page, "sales?*", 200, { results: [], next: null });
  await stub(page, "promotions/active*", 200, []);
  await stub(page, "branches*", 200, paged([{ id: "b1", name: "Mirpur" }]));
  await stub(page, "reports/vat?*", 200, {
    month: "2026-12",
    register: "summary",
    vat_regime: "standard",
    summary: {
      bills_count: 5,
      sales_total: "1150.00",
      sales_by_tax_type: [],
      sd_total: "0.00",
      sales_vat_total: "150.00",
      vat_rounding: "0.00",
      returns_count: 0,
      returns_total: "0.00",
      returns_sd: "0.00",
      returns_vat: "0.00",
      receipts_count: 0,
      purchase_value: "0.00",
      purchase_vat_total: "0.00",
      input_credit: "0.00",
      net_vat_payable: "150.00",
      net_sd_payable: "0.00",
      turnover: "1150.00",
      turnover_tax_percent: null,
      turnover_tax: null,
    },
    sales: null,
    purchases: null,
  });

  // 1. Terminal in Bangla: skip link, main landmark, shop Bangla name, and 4-step quick guide
  await page.goto("/pos");
  await expect(page.getByTestId("context-shop")).toHaveText("বিসমিল্লাহ স্টোর");
  await expect(page.getByRole("link", { name: "মূল অংশে যান" })).toHaveAttribute(
    "href",
    "#main-content",
  );
  await expect(page.locator("main#main-content")).toBeVisible();

  await page.keyboard.press("Control+/");
  const helpDialog = page.getByRole("dialog", { name: "কিবোর্ড শর্টকাট" });
  await expect(helpDialog).toBeVisible();
  await expect(helpDialog.getByTestId("cashier-quick-guide")).toContainText(
    "কাউন্টার দ্রুত নির্দেশিকা",
  );
  await page.keyboard.press("Escape");

  // 2. Back-office VAT report (PG-73) and Data export (PG-75) render cleanly in Bangla with main landmark
  await page.goto("/admin/reports/vat");
  await expect(page.getByRole("heading", { name: "ভ্যাট রিপোর্ট" })).toBeVisible();
  await expect(page.getByRole("link", { name: "মূল অংশে যান" })).toHaveAttribute(
    "href",
    "#main-content",
  );
  await expect(page.locator("main#main-content")).toBeVisible();

  await page.goto("/admin/settings/data-export");
  await expect(page.getByRole("heading", { name: "দোকানের ডেটা এক্সপোর্ট" })).toBeVisible();
  await expect(page.getByTestId("start-export-btn")).toContainText("এক্সপোর্ট শুরু করুন");
});
