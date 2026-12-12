"use client";

import { useQuery } from "@tanstack/react-query";

import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { components } from "@contracts/schema";

export type Me = components["schemas"]["MeResponse"];
export type MeContext = NonNullable<Me["context"]>;

export const meQueryKey = ["auth", "me"] as const;

export function fetchMe() {
  return call(api.GET("/api/v1/auth/me"));
}

/**
 * The signed-in user, their context and permissions (`auth.me`). Loaded once and kept in memory;
 * refetched when the window regains focus (PAGES.md section 2). A 401 is not retried.
 */
export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: fetchMe,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: (failures, error) => !isApiError(error, "AUTH_SESSION_ENDED") && failures < 1,
  });
}

/** True when the user holds the permission. Hides menu items and buttons only; the server decides. */
export function can(me: Me | undefined, permission: string | undefined): boolean {
  if (!permission) return true;
  return me?.context?.permissions.includes(permission) ?? false;
}
