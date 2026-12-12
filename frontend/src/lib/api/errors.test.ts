import { describe, expect, it } from "vitest";

import { ApiError, fieldErrors, isApiError, toApiError } from "./errors";

describe("toApiError", () => {
  it("reads the error envelope", () => {
    const error = toApiError(422, {
      error: {
        code: "SHIFT_REQUIRED",
        message: "Open a shift before selling.",
        details: {},
        request_id: "req-1",
      },
    });
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "SHIFT_REQUIRED",
      message: "Open a shift before selling.",
      requestId: "req-1",
    });
    expect(error.isServerError).toBe(false);
  });

  it("treats a bare 401 as an ended session and a bare 500 as unexpected", () => {
    expect(toApiError(401, "Unauthorized").code).toBe("AUTH_SESSION_ENDED");
    const crash = toApiError(502, undefined, new Headers({ "x-request-id": "gw-9" }));
    expect(crash.code).toBe("UNEXPECTED_RESPONSE");
    expect(crash.requestId).toBe("gw-9");
    expect(crash.isServerError).toBe(true);
  });
});

describe("isApiError", () => {
  it("checks the class and optionally the code", () => {
    const error = toApiError(401, {
      error: { code: "AUTH_SESSION_ENDED", message: "x", details: {} },
    });
    expect(isApiError(error)).toBe(true);
    expect(isApiError(error, "AUTH_SESSION_ENDED")).toBe(true);
    expect(isApiError(error, "THROTTLED")).toBe(false);
    expect(isApiError(new Error("x"))).toBe(false);
  });
});

describe("fieldErrors", () => {
  it("flattens VALIDATION_ERROR details into field paths", () => {
    const error = toApiError(400, {
      error: {
        code: "VALIDATION_ERROR",
        message: "Check the form.",
        details: {
          phone: ["Enter a valid phone number."],
          lines: [{ quantity: ["Must be more than 0."] }, {}],
          note: "Too long.",
        },
      },
    });
    expect(fieldErrors(error)).toEqual({
      phone: "Enter a valid phone number.",
      "lines.0.quantity": "Must be more than 0.",
      note: "Too long.",
    });
  });

  it("returns nothing for other errors", () => {
    expect(
      fieldErrors(
        toApiError(409, { error: { code: "CONFLICT", message: "x", details: { a: "b" } } }),
      ),
    ).toEqual({});
  });
});
