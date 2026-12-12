"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, call } from "@/lib/api/client";
import { ApiError, toApiError } from "@/lib/api/errors";
import { DEVICE_ROUTE, STORED_DEVICE } from "@/lib/device";

export const deviceQueryKey = ["terminal", "device"] as const;

async function deviceRoute(method: "GET" | "POST" | "DELETE", body?: unknown) {
  let response: Response;
  try {
    response = await fetch(DEVICE_ROUTE, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
    });
  } catch (cause) {
    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message: cause instanceof Error ? cause.message : "Network error",
    });
  }
  if (!response.ok) throw toApiError(response.status, await response.json().catch(() => null));
  return response;
}

/** Whether this browser holds a device code (the code itself stays in an httpOnly cookie). */
export function useDeviceRegistered() {
  return useQuery({
    queryKey: [...deviceQueryKey, "registered"],
    queryFn: async () =>
      ((await (await deviceRoute("GET")).json()) as { registered: boolean }).registered,
    staleTime: Infinity,
  });
}

/** The register this device is linked to (auth.device_check with the stored code). */
export function useStoredDevice(enabled = true) {
  return useQuery({
    queryKey: [...deviceQueryKey, "check"],
    queryFn: () =>
      call(
        api.POST("/api/v1/auth/device/check", {
          params: { header: { "X-Device-Id": STORED_DEVICE } },
        }),
      ),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/** Checks a typed code without storing it (PG-03, step 1). */
export function checkDeviceCode(code: string) {
  return call(
    api.POST("/api/v1/auth/device/check", { params: { header: { "X-Device-Id": code } } }),
  );
}

export function useStoreDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => deviceRoute("POST", { code }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deviceQueryKey }),
  });
}

export function useRemoveDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deviceRoute("DELETE"),
    onSuccess: () => queryClient.removeQueries({ queryKey: deviceQueryKey }),
  });
}
