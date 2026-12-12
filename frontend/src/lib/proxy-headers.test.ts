import { describe, expect, it } from "vitest";

import { backendRequestHeaders, clientIp } from "./proxy-headers";

describe("clientIp", () => {
  it("prefers x-real-ip", () => {
    expect(
      clientIp(new Headers({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "1.1.1.1" })),
    ).toBe("203.0.113.7");
  });

  it("falls back to the first x-forwarded-for address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" }))).toBe(
      "198.51.100.2",
    );
  });

  it("returns null without either header", () => {
    expect(clientIp(new Headers())).toBeNull();
  });
});

describe("backendRequestHeaders", () => {
  it("replaces a proxy secret sent by the browser", () => {
    const headers = backendRequestHeaders(new Headers({ "x-proxy-secret": "forged" }), "real");
    expect(headers.get("x-proxy-secret")).toBe("real");
  });

  it("forwards exactly one client address", () => {
    const headers = backendRequestHeaders(
      new Headers({ "x-forwarded-for": "198.51.100.2, 6.6.6.6", cookie: "a=b" }),
      "s",
    );
    expect(headers.get("x-forwarded-for")).toBe("198.51.100.2");
    expect(headers.get("cookie")).toBe("a=b");
  });

  it("adds the stored device code only when the request has none", () => {
    expect(backendRequestHeaders(new Headers(), "s", "dev-code-1").get("x-device-id")).toBe(
      "dev-code-1",
    );
    expect(
      backendRequestHeaders(new Headers({ "x-device-id": "" }), "s", "dev-code-1").get(
        "x-device-id",
      ),
    ).toBe("dev-code-1");
    expect(
      backendRequestHeaders(new Headers({ "x-device-id": "typed-code" }), "s", "dev-code-1").get(
        "x-device-id",
      ),
    ).toBe("typed-code");
    expect(backendRequestHeaders(new Headers({ "x-device-id": "" }), "s").has("x-device-id")).toBe(
      false,
    );
  });
});
