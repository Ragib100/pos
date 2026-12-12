"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PauseCircleIcon, PlayCircleIcon, UserPlusIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import type { components } from "@contracts/schema";

import { OwnerFields, ownerBody } from "./new-shop-page";
import { ShopFields } from "./shop-fields";
import { StatusBadge } from "./shop-status-badge";
import { platformShopsKey } from "./shops-page";

type Shop = components["schemas"]["ShopDetail"];

/** PG-09 Shop detail: edit, owners, suspend and reactivate. */
export function ShopDetailPage({ shopId }: { shopId: string }) {
  const shop = useQuery({
    queryKey: [...platformShopsKey, shopId],
    queryFn: () =>
      call(api.GET("/api/v1/platform/shops/{shop_id}", { params: { path: { shop_id: shopId } } })),
  });

  if (shop.isPending) return <Skeleton className="h-64 w-full" />;
  if (shop.isError) return <ErrorAlert error={shop.error} onRetry={() => shop.refetch()} />;
  return <ShopDetail shop={shop.data} />;
}

function ShopDetail({ shop }: { shop: Shop }) {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [statusDialog, setStatusDialog] = useState(false);
  const suspended = shop.status === "suspended";

  const setStatus = useMutation({
    mutationFn: (reason: string) =>
      suspended
        ? call(
            api.POST("/api/v1/platform/shops/{shop_id}/reactivate", {
              params: { path: { shop_id: shop.id } },
            }),
          )
        : call(
            api.POST("/api/v1/platform/shops/{shop_id}/suspend", {
              params: { path: { shop_id: shop.id } },
              body: { reason },
            }),
          ),
    onSuccess: (updated) => {
      queryClient.setQueryData([...platformShopsKey, shop.id], updated);
      void queryClient.invalidateQueries({ queryKey: platformShopsKey, exact: false });
      setStatusDialog(false);
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={shop.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{shop.type.name}</span>
            <StatusBadge status={shop.status} />
            {shop.is_demo ? <Badge variant="warning">{t("demo")}</Badge> : null}
            <span>
              {t("owners")}: {format.number(shop.owners_count)} · {t("branches")}:{" "}
              {format.number(shop.branches_count)}
            </span>
          </span>
        }
        actions={
          <Button
            variant={suspended ? "outline" : "destructive-soft"}
            onClick={() => setStatusDialog(true)}
          >
            {suspended ? <PlayCircleIcon /> : <PauseCircleIcon />}
            {suspended ? t("reactivate") : t("suspend")}
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <ShopSummaryForm shop={shop} />
        <OwnersPanel shop={shop} />
      </div>
      <ConfirmDialog
        open={statusDialog}
        onOpenChange={(open) => {
          setStatusDialog(open);
          if (!open) setStatus.reset();
        }}
        title={
          suspended
            ? t("reactivateTitle", { name: shop.name })
            : t("suspendTitle", { name: shop.name })
        }
        description={suspended ? t("reactivateText") : t("suspendText")}
        confirmLabel={suspended ? t("reactivate") : t("suspend")}
        destructive={!suspended}
        reasonLabel={suspended ? undefined : common("reason")}
        pending={setStatus.isPending}
        error={setStatus.error}
        onConfirm={(reason) => setStatus.mutate(reason)}
      />
    </div>
  );
}

function ShopSummaryForm({ shop }: { shop: Shop }) {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const schema = z.object({
    name: z.string().trim().min(1, form("required")),
    name_bn: z.string().trim(),
    bin_number: z.string().trim(),
    phone: z.string().trim(),
    email: z.string().trim(),
    timezone: z.string(),
    default_language: z.enum(["bn", "en"]),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: shop.name,
      name_bn: shop.name_bn ?? "",
      bin_number: shop.bin_number ?? "",
      phone: shop.phone ?? "",
      email: shop.email ?? "",
      timezone: shop.timezone,
      default_language: shop.default_language === "en" ? "en" : "bn",
    },
  });
  const save = useMutation({
    mutationFn: (values: Values) =>
      call(
        api.PATCH("/api/v1/platform/shops/{shop_id}", {
          params: { path: { shop_id: shop.id } },
          body: { ...values, email: values.email || undefined },
        }),
      ),
    onSuccess: (updated) => queryClient.setQueryData([...platformShopsKey, shop.id], updated),
    onError: (error) => applyFieldErrors(error, setError),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("summary")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
          {save.isSuccess && !formState.isDirty ? (
            <Alert variant="success">{common("saved")}</Alert>
          ) : null}
          {save.error && !isApiError(save.error, "VALIDATION_ERROR") ? (
            <ErrorAlert error={save.error} />
          ) : null}
          <ShopFields
            control={control}
            fields={[
              "name",
              "name_bn",
              "bin_number",
              "phone",
              "email",
              "timezone",
              "default_language",
            ]}
          />
          <Button type="submit" disabled={save.isPending}>
            {common("save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function OwnersPanel({ shop }: { shop: Shop }) {
  const t = useTranslations("platform");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const schema = z.object({
    full_name: z.string().trim().min(1, form("required")),
    phone: z.string().trim().min(1, form("required")),
    email: z.string().trim(),
    password: z.string(),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError, reset } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { full_name: "", phone: "", email: "", password: "" },
  });
  const add = useMutation({
    mutationFn: (values: Values) =>
      call(
        api.POST("/api/v1/platform/shops/{shop_id}/owners", {
          params: { path: { shop_id: shop.id } },
          body: ownerBody(values),
        }),
      ),
    onSuccess: () => {
      reset();
      return queryClient.invalidateQueries({ queryKey: [...platformShopsKey, shop.id] });
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("owners")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <ul className="divide-y divide-border text-sm" data-testid="owners">
          {shop.owners.map((owner) => (
            <li key={owner.user_id} className="flex justify-between gap-3 py-2">
              <span className="font-semibold">{owner.full_name}</span>
              <span className="tabular text-muted-foreground">{owner.phone}</span>
            </li>
          ))}
        </ul>
        <form noValidate className="space-y-3" onSubmit={handleSubmit((v) => add.mutate(v))}>
          <h3 className="text-sm font-bold">{t("addOwner")}</h3>
          <p className="text-xs text-muted-foreground">{t("ownerHint")}</p>
          {add.isSuccess ? <Alert variant="success">{t("ownerAdded")}</Alert> : null}
          {add.error && !isApiError(add.error, "VALIDATION_ERROR") ? (
            <ErrorAlert error={add.error} />
          ) : null}
          <OwnerFields control={control} />
          <Button type="submit" variant="outline" disabled={add.isPending}>
            <UserPlusIcon />
            {t("addOwner")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
