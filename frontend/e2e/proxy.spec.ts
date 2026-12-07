import { expect, test } from "@playwright/test";

// /api/* goes through the Next.js proxy to the API, here the Prism mock (D-045, D-056).
// API paths have no trailing slash (API.md).
test("API calls reach the backend through the proxy", async ({ request }) => {
  const response = await request.get("/api/v1/health/live");
  expect(response.status()).toBe(200);
  // The contract types `status` as a string; Prism may answer any string.
  expect(typeof (await response.json()).status).toBe("string");
});
