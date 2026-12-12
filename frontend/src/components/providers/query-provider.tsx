"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { isApiError } from "@/lib/api/errors";
import { routeForGlobalError } from "@/lib/api/global-errors";

/**
 * TanStack Query (D-062), one client per browser tab. Session-level errors from any query or
 * mutation are handled here once (lib/api/global-errors.ts); everything else is left to the screen.
 * A mutation that handles them itself (log out) sets `meta: { skipGlobalErrors: true }`.
 */
export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Retry once for network and server errors; never for answers such as 401, 403 or 404.
        retry: (failures, error) => failures < 1 && (!isApiError(error) || error.isServerError),
      },
      // A money or stock write is never retried automatically; the caller retries with the same
      // client_request_id instead (D-032).
      mutations: { retry: false },
    },
  });
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(makeQueryClient);
  const router = useRouter();

  useEffect(() => {
    const handle = (error: unknown) => {
      const target = routeForGlobalError(error, window.location.pathname + window.location.search);
      if (target) router.replace(target);
    };
    const stopQueries = client.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") handle(event.action.error);
    });
    const stopMutations = client.getMutationCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "error" &&
        !event.mutation.meta?.skipGlobalErrors
      ) {
        handle(event.action.error);
      }
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [client, router]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
