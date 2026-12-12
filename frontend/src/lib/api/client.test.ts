import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, call } from "./client";
import { ApiError } from "./errors";

function clearCookies() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; max-age=0; path=/`;
  }
}

describe("api client", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    clearCookies();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("sends Accept-Language from the language cookie", async () => {
    document.cookie = "NEXT_LOCALE=en; path=/";
    fetchMock.mockResolvedValue(json(200, { status: "ok" }));
    await expect(call(api.GET("/api/v1/health/live"))).resolves.toEqual({ status: "ok" });
    const request = fetchMock.mock.calls[0]![0] as Request;
    expect(request.url).toMatch(/\/api\/v1\/health\/live$/);
    expect(request.headers.get("Accept-Language")).toBe("en");
    expect(request.headers.get("X-CSRFToken")).toBeNull();
  });

  it("defaults to Bangla and adds the CSRF token on unsafe methods", async () => {
    document.cookie = "csrftoken=tok123; path=/";
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await call(api.POST("/api/v1/auth/logout"));
    const request = fetchMock.mock.calls[0]![0] as Request;
    expect(request.method).toBe("POST");
    expect(request.headers.get("Accept-Language")).toBe("bn");
    expect(request.headers.get("X-CSRFToken")).toBe("tok123");
  });

  it("throws an ApiError carrying the envelope", async () => {
    fetchMock.mockResolvedValue(
      json(401, { error: { code: "AUTH_SESSION_ENDED", message: "Signed out.", details: {} } }),
    );
    const promise = call(api.GET("/api/v1/auth/me"));
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ code: "AUTH_SESSION_ENDED", status: 401 });
  });

  it("turns a network failure into NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(call(api.GET("/api/v1/auth/me"))).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
      isServerError: true,
    });
  });
});
