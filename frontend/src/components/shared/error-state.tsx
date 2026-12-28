"use client";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { isApiError } from "@/lib/api/errors";

/**
 * Shows a failed call the way PAGES.md section 2 asks: the server's message, "try again shortly"
 * for THROTTLED, and the request ID for server errors so support can find the request.
 */
export function ErrorAlert({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useTranslations("errors");
  const app = useTranslations("app");

  let message = t("generic");
  let requestId: string | undefined;
  if (isApiError(error)) {
    if (error.code === "THROTTLED") message = t("throttled");
    else if (error.code === "NETWORK_ERROR") message = t("network");
    else if (error.code === "PERMISSION_DENIED" && error.message === "PERMISSION_DENIED") {
      message = t("permissionDenied");
    } else if (error.code === "NOT_FOUND" && error.message === "NOT_FOUND") {
      message = t("notFound");
    } else if (error.code !== "UNEXPECTED_RESPONSE") message = error.message;
    if (error.isServerError) requestId = error.requestId;
  }

  return (
    <Alert
      variant="destructive"
      aria-live="assertive"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="space-y-1">
        <p>{message}</p>
        {requestId ? (
          <p className="tabular text-xs font-normal">{t("requestId", { id: requestId })}</p>
        ) : null}
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCwIcon />
          {app("retry")}
        </Button>
      ) : null}
    </Alert>
  );
}
