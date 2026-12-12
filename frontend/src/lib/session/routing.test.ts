import { describe, expect, it } from "vitest";

import { toApiError } from "@/lib/api/errors";
import { routeForGlobalError } from "@/lib/api/global-errors";
import { makeMe } from "@/test/fixtures";

import { landingPath, loginPath, requiredRedirect, safeReturnPath } from "./routing";

const error = (code: string, status = 400) =>
  toApiError(status, { error: { code, message: code, details: {} } });

describe("landingPath", () => {
  it("sends platform admins, terminal roles and back-office roles to their area", () => {
    expect(landingPath(makeMe({ user: { is_platform_admin: true } }))).toBe("/platform/shops");
    expect(landingPath(makeMe({ permissions: ["sale.create", "report.sales"] }))).toBe("/pos");
    expect(landingPath(makeMe({ permissions: ["report.sales"] }))).toBe("/admin/dashboard");
  });
});

describe("requiredRedirect", () => {
  it("lets a normal session stay", () => {
    expect(requiredRedirect(makeMe(), "/pos")).toBeNull();
    expect(requiredRedirect(makeMe(), "/admin/catalog/products")).toBeNull();
  });

  it("forces the password change before anything else (D-063)", () => {
    const me = makeMe({ context: null, user: { must_change_password: true } });
    expect(requiredRedirect(me, "/pos")).toBe("/account");
    expect(requiredRedirect(me, "/account")).toBeNull();
  });

  it("asks for a context first", () => {
    const me = makeMe({ context: null });
    expect(requiredRedirect(me, "/admin/dashboard")).toBe("/select-context");
    expect(requiredRedirect(me, "/select-context")).toBeNull();
    expect(requiredRedirect(me, "/account")).toBeNull();
  });

  it("holds every page at the terms until they are accepted (D-067)", () => {
    const me = makeMe();
    me.context!.shop.terms_accepted = false;
    expect(requiredRedirect(me, "/pos")).toBe("/terms");
    expect(requiredRedirect(me, "/terms")).toBeNull();
  });

  it("keeps platform admins in /platform and others out of it", () => {
    const admin = makeMe({ context: null, user: { is_platform_admin: true } });
    expect(requiredRedirect(admin, "/pos")).toBe("/platform/shops");
    expect(requiredRedirect(admin, "/platform/shops/1")).toBeNull();
    expect(requiredRedirect(makeMe(), "/platform/shops")).toBe("/pos");
  });

  it("does not confuse prefixes", () => {
    expect(requiredRedirect(makeMe({ context: null }), "/accounting")).toBe("/select-context");
  });
});

describe("loginPath and safeReturnPath", () => {
  it("adds the page to come back to", () => {
    expect(loginPath("/admin/stock?q=rice")).toBe("/login?next=%2Fadmin%2Fstock%3Fq%3Drice");
    expect(loginPath("/")).toBe("/login");
    expect(loginPath("/login?next=x")).toBe("/login");
  });

  it("sends the terminal back to PIN sign-in on this device", () => {
    expect(loginPath("/pos")).toBe("/pos/pin");
    expect(loginPath("/pos/returns")).toBe("/pos/pin");
    expect(loginPath("/possible")).toBe("/login?next=%2Fpossible");
  });

  it("accepts only same-site paths", () => {
    expect(safeReturnPath("/pos")).toBe("/pos");
    expect(safeReturnPath("https://evil.example")).toBeNull();
    expect(safeReturnPath("//evil.example")).toBeNull();
    expect(safeReturnPath("/\\evil.example")).toBeNull();
    expect(safeReturnPath(null)).toBeNull();
  });
});

describe("routeForGlobalError", () => {
  it("handles session-level errors app-wide", () => {
    expect(routeForGlobalError(error("AUTH_SESSION_ENDED", 401), "/admin/sales")).toBe(
      "/login?next=%2Fadmin%2Fsales",
    );
    expect(routeForGlobalError(error("AUTH_SESSION_ENDED", 401), "/pos")).toBe("/pos/pin");
    expect(routeForGlobalError(error("AUTH_SESSION_ENDED", 401), "/pos/pin")).toBeNull();
    expect(routeForGlobalError(error("AUTH_PASSWORD_CHANGE_REQUIRED", 403), "/pos")).toBe(
      "/account",
    );
    expect(routeForGlobalError(error("TERMS_NOT_ACCEPTED", 403), "/admin/sales")).toBe("/terms");
  });

  it("does not loop on the target page and leaves other errors to the screen", () => {
    expect(routeForGlobalError(error("AUTH_SESSION_ENDED", 401), "/login?next=%2Fpos")).toBeNull();
    expect(routeForGlobalError(error("AUTH_PASSWORD_CHANGE_REQUIRED", 403), "/account")).toBeNull();
    expect(routeForGlobalError(error("OUT_OF_STOCK", 422), "/pos")).toBeNull();
    expect(routeForGlobalError(new Error("boom"), "/pos")).toBeNull();
  });
});
