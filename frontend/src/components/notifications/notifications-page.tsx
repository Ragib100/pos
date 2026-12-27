"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCheckIcon, CheckIcon, ExternalLinkIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import {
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
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const FILTERS = ["unread", "type"] as const;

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
 * PG-66 · Notification centre (`/admin/notifications`, F2-12, FR-N-01, FR-I-03):
 * Full alert history with URL-persisted unread & type filters, click-to-read + navigate,
 * inline mark-read, cursor pagination, and "Mark all read".
 */
export function NotificationsPage() {
  const t = useTranslations("notifications");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const canView = can(me, "notification.view");

  const [filters, setFilters] = useUrlFilters(FILTERS);
  const unreadOnly = filters.unread === "true";
  const typeFilter = (
    NOTIFICATION_TYPES.includes(filters.type as NotificationType) ? filters.type : ""
  ) as "" | NotificationType;

  const listFilters: NotificationListFilters = useMemo(
    () => ({
      is_read: unreadOnly ? false : undefined,
      notification_type: typeFilter || undefined,
    }),
    [unreadOnly, typeFilter],
  );

  const unreadQuery = useUnreadNotificationCount(canView);
  const unreadCount = unreadQuery.data?.count ?? 0;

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
              limit: 50,
            },
          },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled: canView,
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

  async function handleOpenAlert(item: NotificationOut) {
    if (!item.is_read) {
      try {
        await markRead.mutateAsync(item.id);
      } catch {
        return;
      }
    }
    const href = notificationHref(item);
    if (href) {
      router.push(href);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("centreTitle")}
        description={t("centreSubtitle")}
        actions={
          <div className="flex items-center gap-2">
            {unreadCount > 0 ? (
              <Badge variant="destructive" data-testid="centre-unread-count">
                {t("unreadCountLabel", { count: format.number(unreadCount, 0) })}
              </Badge>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => markAllRead.mutate()}
              disabled={unreadCount === 0 || markAllRead.isPending}
              data-testid="centre-mark-all-read"
            >
              <CheckCheckIcon className="size-4" />
              {markAllRead.isPending ? t("markingAllRead") : t("markAllRead")}
            </Button>
          </div>
        }
      />

      {/* Filter bar */}
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t("typeFilter")} className="w-56">
          {(control) => (
            <NativeSelect
              {...control}
              value={typeFilter}
              onChange={(event) => setFilters({ type: event.target.value })}
            >
              <option value="">{t("allTypes")}</option>
              {NOTIFICATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(notificationTypeKey(type))}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        <div className="flex h-10 items-center gap-2">
          <Checkbox
            id="centre-unread-only"
            checked={unreadOnly}
            onCheckedChange={(checked) => setFilters({ unread: checked === true ? "true" : "" })}
          />
          <Label htmlFor="centre-unread-only" className="cursor-pointer text-sm">
            {t("unreadOnly")}
          </Label>
        </div>
      </div>

      {listQuery.isError ? <ErrorAlert error={listQuery.error} /> : null}
      {markRead.isError ? <ErrorAlert error={markRead.error} /> : null}
      {markAllRead.isError ? <ErrorAlert error={markAllRead.error} /> : null}

      <Card>
        <CardContent className="p-0">
          {listQuery.isLoading ? (
            <p className="py-12 text-center text-sm text-muted-foreground">{common("loading")}</p>
          ) : items.length === 0 ? (
            <p
              className="py-12 text-center text-sm text-muted-foreground"
              data-testid="centre-notifications-empty"
            >
              {unreadOnly ? t("emptyUnread") : t("empty")}
            </p>
          ) : (
            <ul className="divide-y" data-testid="centre-notifications-list">
              {items.map((item) => {
                const href = notificationHref(item);
                return (
                  <li
                    key={item.id}
                    data-testid="centre-notification-row"
                    data-read={item.is_read ? "true" : "false"}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 p-4 transition-colors",
                      !item.is_read && "bg-primary/5",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenAlert(item)}
                      disabled={markRead.isPending}
                      className="min-w-0 flex-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={typeBadgeVariant(item.notification_type)}>
                          {t(notificationTypeKey(item.notification_type))}
                        </Badge>
                        {!item.is_read ? <Badge variant="inverse">{t("unread")}</Badge> : null}
                        <span className="text-xs text-muted-foreground">
                          {dates.dateTime(new Date(item.created_at), {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <span>{item.title}</span>
                        {href ? (
                          <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        ) : null}
                      </div>
                      {item.message ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">{item.message}</p>
                      ) : null}
                    </button>

                    {!item.is_read ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => markRead.mutate(item.id)}
                        disabled={markRead.isPending}
                      >
                        <CheckIcon className="size-4" />
                        {t("markRead")}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {listQuery.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => void listQuery.fetchNextPage()}
            disabled={listQuery.isFetchingNextPage}
          >
            {listQuery.isFetchingNextPage ? common("loading") : t("loadMore")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
