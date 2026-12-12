"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { isApiError } from "@/lib/api/errors";
import { useMe } from "@/lib/session/me";
import { loginPath, requiredRedirect } from "@/lib/session/routing";

/**
 * Wraps every signed-in area. Loads auth.me, sends the session where it belongs (sign-in, password
 * change, context choice, terms, its own area) and renders the page only when it may stay.
 */
export function SessionGuard({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  const router = useRouter();

  const sessionEnded = isApiError(me.error, "AUTH_SESSION_ENDED");
  const redirect = me.data
    ? requiredRedirect(me.data, pathname)
    : sessionEnded
      ? loginPath(pathname)
      : null;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (redirect) return <SessionStatus messageKey="redirecting" />;
  if (me.data) return children;
  if (me.isError) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorAlert error={me.error} onRetry={() => me.refetch()} />
      </div>
    );
  }
  return <SessionStatus messageKey="checking" />;
}

export function SessionStatus({ messageKey }: { messageKey: "checking" | "redirecting" }) {
  const t = useTranslations("session");
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6" role="status">
      <p className="text-sm font-medium text-muted-foreground">{t(messageKey)}</p>
    </div>
  );
}
