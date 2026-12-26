import { useQuery } from "@tanstack/react-query";

import { api, call } from "@/lib/api/client";
import type { components } from "@contracts/schema";

export type NotificationOut = components["schemas"]["NotificationOut"];
export type NotificationOutCursorPage = components["schemas"]["NotificationOutCursorPage"];
export type UnreadCountOut = components["schemas"]["UnreadCountOut"];
export type ReadOut = components["schemas"]["ReadOut"];

export type NotificationType =
  "low_stock" | "expiry" | "due_overdue" | "shift_difference" | "system";

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  "low_stock",
  "expiry",
  "due_overdue",
  "shift_difference",
  "system",
] as const;

export type NotificationTypeKey =
  "type_low_stock" | "type_expiry" | "type_due_overdue" | "type_shift_difference" | "type_system";

export type NotificationListFilters = {
  is_read?: boolean;
  notification_type?: NotificationType;
};

export const notificationKeys = {
  all: ["notifications"] as const,
  unreadCount: ["notifications", "unread-count"] as const,
  list: (filters: NotificationListFilters) => ["notifications", "list", filters] as const,
};

/** Maps a notification type string to a strict `notifications` translation key. */
export function notificationTypeKey(type: string): NotificationTypeKey {
  switch (type) {
    case "low_stock":
      return "type_low_stock";
    case "expiry":
      return "type_expiry";
    case "due_overdue":
      return "type_due_overdue";
    case "shift_difference":
      return "type_shift_difference";
    default:
      return "type_system";
  }
}

/**
 * Target route for an alert (PG-66):
 * - `low_stock` -> PG-26 (`/admin/stock?view=low`, scoped to `branch_id` if present)
 * - `expiry` -> PG-32 (`/admin/stock?view=expiring`, scoped to `branch_id` if present)
 * - `due_overdue` -> PG-53 (`/admin/customers/dues`)
 * - `shift_difference` -> PG-38 (`/admin/shifts/{entity_id}` or `/admin/shifts`)
 * - `system` / unknown -> `null` (mark read in place without leaving the page)
 */
export function notificationHref(
  notification: Pick<
    NotificationOut,
    "notification_type" | "entity_type" | "entity_id" | "branch_id"
  >,
): string | null {
  const branchParam = notification.branch_id
    ? `&branch_id=${encodeURIComponent(notification.branch_id)}`
    : "";
  switch (notification.notification_type) {
    case "low_stock":
      return `/admin/stock?view=low${branchParam}`;
    case "expiry":
      return `/admin/stock?view=expiring${branchParam}`;
    case "due_overdue":
      return "/admin/customers/dues";
    case "shift_difference":
      return notification.entity_id
        ? `/admin/shifts/${encodeURIComponent(notification.entity_id)}`
        : "/admin/shifts";
    default:
      return null;
  }
}

/** Formats the unread count for the bell badge, capping large counts at "99+". */
export function formatUnreadBadge(count: number, formatNumber: (n: number) => string): string {
  if (count <= 0) return "";
  if (count > 99) return `${formatNumber(99)}+`;
  return formatNumber(count);
}

/**
 * Polls `notifications.unread_count` on load and every 60 seconds (PG-66).
 * Degrades gracefully to `{ count: 0 }` on non-blocking failures so background polling
 * never interrupts active work or session state.
 */
export function useUnreadNotificationCount(enabled: boolean) {
  return useQuery<UnreadCountOut>({
    queryKey: notificationKeys.unreadCount,
    queryFn: async () => {
      try {
        return await call(api.GET("/api/v1/notifications/unread-count"));
      } catch {
        return { count: 0 };
      }
    },
    enabled,
    staleTime: 30_000,
    refetchInterval: enabled ? 60_000 : false,
    retry: false,
  });
}
