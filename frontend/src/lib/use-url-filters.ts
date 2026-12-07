"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

/**
 * List filters live in the URL query string so a filtered list can be bookmarked and shared
 * (PAGES.md section 2). Empty values are removed. Under Cache Components the component that calls
 * this must sit inside <Suspense>, because search params are request data.
 */
export function useUrlFilters<TKey extends string>(keys: readonly TKey[]) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo(
    () =>
      Object.fromEntries(keys.map((key) => [key, searchParams.get(key) ?? ""])) as Record<
        TKey,
        string
      >,
    [keys, searchParams],
  );

  const setFilters = useCallback(
    (changes: Partial<Record<TKey, string | null>>) => {
      router.replace(`${pathname}${mergeQuery(searchParams.toString(), changes)}`, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  return [filters, setFilters] as const;
}

/** Applies changes to a query string; empty or null values are dropped. Returns "" or "?a=b". */
export function mergeQuery(current: string, changes: Record<string, string | null | undefined>) {
  const params = new URLSearchParams(current);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === "") params.delete(key);
    else params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}
