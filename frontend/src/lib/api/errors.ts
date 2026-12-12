/**
 * The API's error envelope (CONTRACTS.md section 2) as a JavaScript error, so TanStack Query and
 * forms can treat every failed call the same way.
 */
export type ApiErrorCode =
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_LOCKED"
  | "AUTH_SESSION_ENDED"
  | "AUTH_PASSWORD_CHANGE_REQUIRED"
  | "TERMS_NOT_ACCEPTED"
  | "AUTH_CONTEXT_REQUIRED"
  | "PERMISSION_DENIED"
  | "APPROVAL_REQUIRED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "THROTTLED"
  // Frontend-only codes: the request never got an answer in the envelope format.
  | "NETWORK_ERROR"
  | "UNEXPECTED_RESPONSE"
  // Any other code from the schema (SHIFT_REQUIRED, OUT_OF_STOCK, ...).
  | (string & {});

export type ErrorDetails = Record<string, unknown>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: ErrorDetails;
  readonly requestId?: string;

  constructor(init: {
    status: number;
    code: ApiErrorCode;
    message: string;
    details?: ErrorDetails;
    requestId?: string;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? {};
    this.requestId = init.requestId;
  }

  /** 5xx and network failures: show the request ID so support can find the request. */
  get isServerError() {
    return this.status >= 500 || this.status === 0;
  }
}

export function isApiError(error: unknown, code?: ApiErrorCode): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** Builds an ApiError from a failed response and its parsed body (if any). */
export function toApiError(status: number, body: unknown, headers?: Headers): ApiError {
  const envelope =
    body && typeof body === "object" && "error" in body
      ? (body as { error: Record<string, unknown> }).error
      : null;
  if (envelope && typeof envelope.code === "string") {
    return new ApiError({
      status,
      code: envelope.code,
      message: typeof envelope.message === "string" ? envelope.message : envelope.code,
      details: (envelope.details as ErrorDetails | undefined) ?? {},
      requestId:
        (typeof envelope.request_id === "string" ? envelope.request_id : undefined) ??
        headers?.get("x-request-id") ??
        undefined,
    });
  }
  // No envelope: a proxy, gateway or crash page answered. 401 still means the session is gone.
  return new ApiError({
    status,
    code:
      status === 401 ? "AUTH_SESSION_ENDED" : status === 429 ? "THROTTLED" : "UNEXPECTED_RESPONSE",
    message: `Request failed with status ${status}`,
    requestId: headers?.get("x-request-id") ?? undefined,
  });
}

/**
 * Field messages from a VALIDATION_ERROR, keyed by field path ("email", "lines.0.quantity").
 * `details` maps a field to a message or a list of messages; nested objects and lists are walked.
 */
export function fieldErrors(error: ApiError): Record<string, string> {
  const result: Record<string, string> = {};
  const walk = (value: unknown, path: string) => {
    if (typeof value === "string") {
      if (path) result[path] = value;
    } else if (Array.isArray(value)) {
      if (value.every((item) => typeof item === "string")) {
        if (path && value.length) result[path] = value.join(" ");
      } else {
        value.forEach((item, index) => walk(item, path ? `${path}.${index}` : String(index)));
      }
    } else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) walk(child, path ? `${path}.${key}` : key);
    }
  };
  if (error.code === "VALIDATION_ERROR") walk(error.details, "");
  return result;
}
