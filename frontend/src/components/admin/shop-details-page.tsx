"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { ShopFields } from "@/components/platform/shop-fields";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { meQueryKey } from "@/lib/session/me";
import type { components } from "@contracts/schema";

import { ShopAdminTabs } from "./shop-admin-tabs";

type Shop = components["schemas"]["ShopOut"];

/** PG-11 Shop details (FR-ST-01): name, Bangla name, BIN, phone, email. */
export function ShopDetailsPage() {
  const t = useTranslations("admin");
  const shop = useQuery({ queryKey: ["shop"], queryFn: () => call(api.GET("/api/v1/shop")) });
  return (
    <div>
      <ShopAdminTabs />
      <PageHeader title={t("shopTitle")} description={t("shopSubtitle")} />
      {shop.isPending ? (
        <Skeleton className="h-64 w-full max-w-2xl" />
      ) : shop.isError ? (
        <ErrorAlert error={shop.error} onRetry={() => shop.refetch()} />
      ) : (
        <ShopForm shop={shop.data} />
      )}
    </div>
  );
}

function ShopForm({ shop }: { shop: Shop }) {
  const common = useTranslations("common");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const schema = z.object({
    name: z.string().trim().min(1, form("required")),
    name_bn: z.string().trim(),
    bin_number: z.string().trim(),
    phone: z.string().trim(),
    email: z.string().trim(),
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
    },
  });
  const save = useMutation({
    mutationFn: (values: Values) =>
      call(api.PATCH("/api/v1/shop", { body: { ...values, email: values.email || undefined } })),
    onSuccess: (updated) => {
      queryClient.setQueryData(["shop"], updated);
      // The toolbar shows the shop name from auth.me.
      void queryClient.invalidateQueries({ queryKey: meQueryKey });
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  return (
    <Card className="max-w-2xl">
      <CardContent className="pt-5">
        <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
          {save.isSuccess && !formState.isDirty ? (
            <Alert variant="success">{common("saved")}</Alert>
          ) : null}
          {save.error && !isApiError(save.error, "VALIDATION_ERROR") ? (
            <ErrorAlert error={save.error} />
          ) : null}
          <ShopFields
            control={control}
            fields={["name", "name_bn", "bin_number", "phone", "email"]}
          />
          <Button type="submit" disabled={save.isPending}>
            {common("save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
