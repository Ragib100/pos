import { expect, test } from "@playwright/test";

// M0 exit criterion (D-072): health.live answers through the Next.js proxy, here from the Prism
// mock of contracts/schema.yml (D-045, D-056).
// API paths have no trailing slash (API.md).
test("API calls reach the backend through the proxy", async ({ request }) => {
  const response = await request.get("/api/v1/health/live");
  expect(response.status()).toBe(200);
  // The contract types `status` as a string; Prism may answer any string.
  expect(typeof (await response.json()).status).toBe("string");
});
