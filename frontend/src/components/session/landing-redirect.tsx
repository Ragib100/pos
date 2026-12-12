"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { isApiError } from "@/lib/api/errors";
import { useMe } from "@/lib/session/me";
import { landingPath, LOGIN_PATH, requiredRedirect } from "@/lib/session/routing";

import { SessionStatus } from "./session-guard";

/** "/" sends each session to its landing page, or to sign-in (PAGES.md section 2). */
export function LandingRedirect() {
  const me = useMe();
  const router = useRouter();
  const sessionEnded = isApiError(me.error, "AUTH_SESSION_ENDED");
  const target = me.data
    ? (requiredRedirect(me.data, "/") ?? landingPath(me.data))
    : sessionEnded
      ? LOGIN_PATH
      : null;

  useEffect(() => {
    if (target) router.replace(target);
  }, [router, target]);

  if (me.isError && !sessionEnded) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorAlert error={me.error} onRetry={() => me.refetch()} />
      </div>
    );
  }
  return <SessionStatus messageKey={target ? "redirecting" : "checking"} />;
}
