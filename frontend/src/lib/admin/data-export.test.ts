import { describe, expect, it } from "vitest";

import {
  clampProgress,
  EXPORT_SCOPES,
  exportScopeKey,
  isJobRunning,
  jobStatusKey,
  toShopExportBody,
} from "./data-export";

describe("data export helpers (PG-75)", () => {
  it("normalizes include scope list (empty or all sends include: [])", () => {
    expect(toShopExportBody([])).toEqual({ include: [] });
    expect(toShopExportBody([...EXPORT_SCOPES])).toEqual({ include: [] });
    expect(toShopExportBody(["sales", "products"])).toEqual({ include: ["products", "sales"] });
  });

  it("maps job statuses, polling state and clamped progress safely", () => {
    expect(isJobRunning("queued")).toBe(true);
    expect(isJobRunning("running")).toBe(true);
    expect(isJobRunning("done")).toBe(false);
    expect(isJobRunning("failed")).toBe(false);

    expect(jobStatusKey("queued")).toBe("status_queued");
    expect(jobStatusKey("running")).toBe("status_running");
    expect(jobStatusKey("done")).toBe("status_done");
    expect(jobStatusKey("failed")).toBe("status_failed");

    expect(clampProgress(45.6, "running")).toBe(46);
    expect(clampProgress(0, "done")).toBe(100);
    expect(clampProgress(-5, "queued")).toBe(0);
    expect(clampProgress(150, "running")).toBe(100);

    expect(exportScopeKey("products")).toBe("scope_products");
    expect(exportScopeKey("expenses")).toBe("scope_expenses");
  });
});
