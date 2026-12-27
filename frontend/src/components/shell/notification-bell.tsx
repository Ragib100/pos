"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BellIcon, CheckCheckIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import {
  formatUnreadBadge,
  NOTIFICATION_TYPES,
  notificationHref,
  notificationKeys,
  notificationTypeKey,
  useUnreadNotificationCount,
  type NotificationListFilters,
  type NotificationOut,
  type NotificationType,
} from "@/lib/notifications/notifications";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { cn } from "@/lib/utils";

function typeBadgeVariant(type: string): "warning" | "destructive" | "default" {
  switch (type) {
    case "due_overdue":
      return "destructive";
    case "low_stock":
    case "expiry":
    case "shift_difference":
      return "warning";
    default:
      return "default";
  }
}

/**
 * PG-66 · Notifications bell menu (F1-12 / shared across terminal and back-office shells):
 * Polls `notifications.unread_count` every 60s for users with `notification.view`, opens a
 * filterable alert menu, marks an alert read before navigating to its related page, and
 * supports "Mark all read" (`notifications.read_all`).
 */
export function NotificationBell({ size = "sm" }: { size?: ButtonProps["size"] }) {
  const { data: me } = useMe();
  const t = useTranslations("notifications");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();

  const canView = can(me, "notification.view");
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<"" | NotificationType>("");

  const unreadQuery = useUnreadNotificationCount(canView);
  const unreadCount = unreadQuery.data?.count ?? 0;
  const badgeText = formatUnreadBadge(unreadCount, (n) => format.number(n, 0));

  const listFilters: NotificationListFilters = useMemo(
    () => ({
      is_read: unreadOnly ? false : undefined,
      notification_type: typeFilter || undefined,
    }),
    [unreadOnly, typeFilter],
  );

  const listQuery = useInfiniteQuery({
    queryKey: notificationKeys.list(listFilters),
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/notifications", {
          params: {
            query: {
              is_read: listFilters.is_read,
              notification_type: listFilters.notification_type,
              cursor: pageParam || undefined,
              limit: 20,
            },
          },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled: canView && open,
  });

  const items = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.results) ?? [],
    [listQuery.data],
  );

  const markRead = useMutation({
    mutationFn: (notificationId: string) =>
      call(
        api.POST("/api/v1/notifications/{notification_id}/read", {
          params: { path: { notification_id: notificationId } },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });

  const markAllRead = useMutation({
    mutationFn: () => call(api.POST("/api/v1/notifications/read-all")),
    onSuccess: async () => {
      queryClient.setQueryData(notificationKeys.unreadCount, { count: 0 });
      await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });

  if (!canView) return null;

  async function handleOpenAlert(item: NotificationOut) {
    if (!item.is_read) {
      try {
        await markRead.mutateAsync(item.id);
      } catch {
        // Error alert inside dialog displays the failure; do not navigate away if marking failed.
        return;
      }
    }
    const href = notificationHref(item);
    if (href) {
      setOpen(false);
      router.push(href);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        onClick={() => setOpen(true)}
        aria-label={
          unreadCount > 0
            ? t("bellLabelUnread", { count: format.number(unreadCount, 0) })
            : t("bellLabel")
        }
        data-testid="notification-bell"
        className="relative"
      >
        <BellIcon className="size-4" />
        <span className="hidden sm:inline">{t("title")}</span>
        {badgeText ? (
          <Badge
            variant="destructive"
            data-testid="notification-badge"
            className="ml-0.5 px-1.5 py-0 text-[11px] leading-tight"
          >
            {badgeText}
          </Badge>
        ) : null}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={common("close")} className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("menuDescription")}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Filter & Mark all read bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="notifications-unread-only"
                    checked={unreadOnly}
                    onCheckedChange={(checked) => setUnreadOnly(checked === true)}
                  />
                  <Label htmlFor="notifications-unread-only" className="cursor-pointer text-sm">
                    {t("unreadOnly")}
                  </Label>
                </div>

                <NativeSelect
                  aria-label={t("typeFilter")}
                  value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value as "" | NotificationType)}
                  className="h-9 w-auto min-w-36 text-sm"
                >
                  <option value="">{t("allTypes")}</option>
                  {NOTIFICATION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(notificationTypeKey(type))}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => markAllRead.mutate()}
                disabled={unreadCount === 0 || markAllRead.isPending}
                data-testid="mark-all-read-btn"
              >
                <CheckCheckIcon className="size-4" />
                {markAllRead.isPending ? t("markingAllRead") : t("markAllRead")}
              </Button>
            </div>

            {listQuery.isError ? <ErrorAlert error={listQuery.error} /> : null}
            {markRead.isError ? <ErrorAlert error={markRead.error} /> : null}
            {markAllRead.isError ? <ErrorAlert error={markAllRead.error} /> : null}

            {/* Alert list */}
            <div
              className="max-h-[60vh] space-y-2 overflow-y-auto pr-1"
              data-testid="notification-list"
            >
              {listQuery.isLoading ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {common("loading")}
                </p>
              ) : items.length === 0 ? (
                <p
                  className="py-8 text-center text-sm text-muted-foreground"
                  data-testid="notifications-empty"
                >
                  {unreadOnly ? t("emptyUnread") : t("empty")}
                </p>
              ) : (
                items.map((item) => {
                  const href = notificationHref(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleOpenAlert(item)}
                      disabled={markRead.isPending}
                      data-testid="notification-item"
                      data-read={item.is_read ? "true" : "false"}
                      className={cn(
                        "w-full rounded-lg border p-3 text-left transition-colors hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
                        item.is_read ? "border-border bg-card" : "border-primary/40 bg-primary/5",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={typeBadgeVariant(item.notification_type)}>
                            {t(notificationTypeKey(item.notification_type))}
                          </Badge>
                          {!item.is_read ? <Badge variant="inverse">{t("unread")}</Badge> : null}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {dates.dateTime(new Date(item.created_at), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-foreground">{item.title}</div>
                          {item.message ? (
                            <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                          ) : null}
                        </div>
                        {href ? (
                          <ExternalLinkIcon
                            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                        ) : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {listQuery.hasNextPage ? (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void listQuery.fetchNextPage()}
                  disabled={listQuery.isFetchingNextPage}
                >
                  {listQuery.isFetchingNextPage ? common("loading") : t("loadMore")}
                </Button>
              </div>
            ) : null}

            <div className="flex justify-end border-t border-border pt-3">
              <Button asChild variant="ghost" size="sm" onClick={() => setOpen(false)}>
                <Link href="/admin/notifications">{t("viewAllAlerts")}</Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
