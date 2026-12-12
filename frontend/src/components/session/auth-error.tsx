"use client";

import { useFormatter } from "next-intl";

import { ErrorAlert } from "@/components/shared/error-state";
import { Alert } from "@/components/ui/alert";
import { isApiError } from "@/lib/api/errors";

/**
 * Sign-in and PIN errors (D-043): a wrong password or PIN shows the server's message (or
 * `wrongMessage`), a lockout shows until when, anything else goes to ErrorAlert.
 */
export function AuthErrorAlert({
  error,
  wrongMessage,
  lockedMessage,
}: {
  error: unknown;
  wrongMessage?: string;
  lockedMessage: (time: string) => string;
}) {
  const format = useFormatter();
  if (!error) return null;
  if (isApiError(error, "AUTH_LOCKED")) {
    const until =
      typeof error.details.locked_until === "string" ? new Date(error.details.locked_until) : null;
    const time =
      until && !Number.isNaN(until.getTime())
        ? format.dateTime(until, { hour: "numeric", minute: "2-digit" })
        : "";
    return <Alert variant="destructive">{time ? lockedMessage(time) : error.message}</Alert>;
  }
  if (isApiError(error, "AUTH_INVALID_CREDENTIALS")) {
    return <Alert variant="destructive">{wrongMessage ?? error.message}</Alert>;
  }
  return <ErrorAlert error={error} />;
}
