"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PauseCircleIcon, PlayCircleIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { useUrlFilters } from "@/lib/use-url-filters";
import type { components } from "@contracts/schema";

import { StatusBadge } from "./shop-status-badge";
import { UserAccountTools } from "./user-account-tools";

type Shop = components["schemas"]["ShopListItem"];

const FILTERS = ["q", "status", "shop_type_id"] as const;

export const platformShopsKey = ["platform", "shops"] as const;

export function useShopTypes() {
  return useQuery({
    queryKey: ["platform", "shop-types"],
    queryFn: () => call(api.GET("/api/v1/platform/shop-types")),
    staleTime: 5 * 60_000,
  });
}

/** PG-07 Shops: list with filters, suspend and reactivate, unlock and reset user accounts. */
export function ShopsPage() {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const format = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const [target, setTarget] = useState<{ shop: Shop; action: "suspend" | "reactivate" } | null>(
    null,
  );

  const types = useShopTypes();
  const shops = useQuery({
    queryKey: [...platformShopsKey, filters],
    queryFn: () =>
      call(
        api.GET("/api/v1/platform/shops", {
          params: {
            query: {
              q: filters.q || undefined,
              status:
                filters.status === "active" || filters.status === "suspended"
                  ? filters.status
                  : undefined,
              shop_type_id: filters.shop_type_id || undefined,
            },
          },
        }),
      ).then(results),
  });

  const change = useMutation({
    mutationFn: ({
      shop,
      action,
      reason,
    }: {
      shop: Shop;
      action: "suspend" | "reactivate";
      reason: string;
    }) =>
      action === "suspend"
        ? call(
            api.POST("/api/v1/platform/shops/{shop_id}/suspend", {
              params: { path: { shop_id: shop.id } },
              body: { reason },
            }),
          )
        : call(
            api.POST("/api/v1/platform/shops/{shop_id}/reactivate", {
              params: { path: { shop_id: shop.id } },
            }),
          ),
    onSuccess: () => {
      setTarget(null);
      return queryClient.invalidateQueries({ queryKey: platformShopsKey });
    },
  });

  const typeName = (code: string) => types.data?.find((type) => type.code === code)?.name ?? code;

  const columns: DataTableColumn<Shop>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (shop) => <span className="font-semibold">{shop.name}</span>,
    },
    { id: "type", header: common("type"), cell: (shop) => typeName(shop.type) },
    {
      id: "status",
      header: common("status"),
      cell: (shop) => <StatusBadge status={shop.status} />,
    },
    {
      id: "owners",
      header: t("owners"),
      align: "right",
      cell: (shop) => format.number(shop.owners_count),
    },
    {
      id: "branches",
      header: t("branches"),
      align: "right",
      cell: (shop) => format.number(shop.branches_count),
    },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (shop) =>
        shop.status === "suspended" ? (
          <Button
            size="sm"
            variant="outline"
            onClick={(event) => {
              event.stopPropagation();
              setTarget({ shop, action: "reactivate" });
            }}
          >
            <PlayCircleIcon />
            {t("reactivate")}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="destructive-soft"
            onClick={(event) => {
              event.stopPropagation();
              setTarget({ shop, action: "suspend" });
            }}
          >
            <PauseCircleIcon />
            {t("suspend")}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("shopsTitle")}
        description={t("shopsSubtitle")}
        actions={
          <Button asChild>
            <Link href="/platform/shops/new">
              <PlusIcon />
              {t("newShop")}
            </Link>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2" role="search">
        <Input
          aria-label={common("search")}
          placeholder={common("search")}
          className="max-w-xs"
          defaultValue={filters.q}
          onKeyDown={(event) => {
            if (event.key === "Enter") setFilters({ q: event.currentTarget.value.trim() });
          }}
          onBlur={(event) => {
            if (event.currentTarget.value.trim() !== filters.q) {
              setFilters({ q: event.currentTarget.value.trim() });
            }
          }}
        />
        <NativeSelect
          aria-label={common("status")}
          className="w-auto"
          value={filters.status}
          onChange={(event) => setFilters({ status: event.target.value })}
        >
          <option value="">{t("anyStatus")}</option>
          <option value="active">{status("active")}</option>
          <option value="suspended">{status("suspended")}</option>
        </NativeSelect>
        <NativeSelect
          aria-label={t("shopType")}
          className="w-auto"
          value={filters.shop_type_id}
          onChange={(event) => setFilters({ shop_type_id: event.target.value })}
        >
          <option value="">{t("anyType")}</option>
          {types.data?.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </NativeSelect>
      </div>

      {shops.isError ? (
        <ErrorAlert error={shops.error} onRetry={() => shops.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={shops.data ?? []}
          getRowId={(shop) => shop.id}
          isLoading={shops.isPending}
          onRowClick={(shop) => router.push(`/platform/shops/${shop.id}`)}
          caption={t("shopsTitle")}
        />
      )}

      <UserAccountTools />

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null);
            change.reset();
          }
        }}
        title={
          target?.action === "suspend"
            ? t("suspendTitle", { name: target.shop.name })
            : t("reactivateTitle", { name: target?.shop.name ?? "" })
        }
        description={target?.action === "suspend" ? t("suspendText") : t("reactivateText")}
        confirmLabel={target?.action === "suspend" ? t("suspend") : t("reactivate")}
        destructive={target?.action === "suspend"}
        reasonLabel={target?.action === "suspend" ? common("reason") : undefined}
        pending={change.isPending}
        error={change.error}
        onConfirm={(reason) => target && change.mutate({ ...target, reason })}
      />
    </div>
  );
}
