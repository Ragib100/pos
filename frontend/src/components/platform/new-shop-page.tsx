"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { StoreIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { ErrorAlert } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { enabledModules } from "@/lib/modules";
import type { components } from "@contracts/schema";

import { ShopFields, withoutEmpty } from "./shop-fields";
import { platformShopsKey, useShopTypes } from "./shops-page";

/** PG-08 New shop: details, preset (shop type) and first owner (FR-T-03, FR-CFG-01, D-079). */
export function NewShopPage() {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const modules = useTranslations("modules");
  const router = useRouter();
  const queryClient = useQueryClient();
  const types = useShopTypes();

  const schema = z.object({
    name: z.string().trim().min(1, form("required")),
    name_bn: z.string().trim(),
    shop_type_id: z.string().min(1, form("required")),
    bin_number: z.string().trim(),
    phone: z.string().trim(),
    email: z.string().trim(),
    timezone: z.string(),
    default_language: z.enum(["bn", "en"]),
    owner: z.object({
      full_name: z.string().trim().min(1, form("required")),
      phone: z.string().trim().min(1, form("required")),
      email: z.string().trim(),
      password: z.string(),
    }),
  });
  type Values = z.infer<typeof schema>;

  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      name_bn: "",
      shop_type_id: "",
      bin_number: "",
      phone: "",
      email: "",
      timezone: "Asia/Dhaka",
      // D-079: new shops default to Bangla.
      default_language: "bn",
      owner: { full_name: "", phone: "", email: "", password: "" },
    },
  });
  const typeId = useWatch({ control, name: "shop_type_id" });
  const preset = types.data?.find((type) => type.id === typeId);

  const create = useMutation({
    mutationFn: ({ owner, ...shop }: Values) =>
      call(
        api.POST("/api/v1/platform/shops", {
          body: {
            ...withoutEmpty(shop),
            name: shop.name,
            shop_type_id: shop.shop_type_id,
            currency_code: "BDT",
            // The password is sent only for a new account (D-081): an existing user keeps theirs.
            first_owner: ownerBody(owner),
          },
        }),
      ),
    onSuccess: (shop) => {
      void queryClient.invalidateQueries({ queryKey: platformShopsKey });
      router.push(`/platform/shops/${shop.id}`);
    },
    onError: (error) => {
      applyFieldErrors(error, setError);
      if (isApiError(error, "VALIDATION_ERROR")) {
        const owner = (error.details as { first_owner?: Record<string, unknown> }).first_owner;
        for (const [key, message] of Object.entries(owner ?? {})) {
          setError(`owner.${key}` as "owner.phone", {
            type: "server",
            message: Array.isArray(message) ? message.join(" ") : String(message),
          });
        }
      }
    },
  });

  const presetFields = (preset?.default_attributes ?? []) as { label?: string; key?: string }[];

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t("newShopTitle")} />
      <form noValidate className="space-y-6" onSubmit={handleSubmit((v) => create.mutate(v))}>
        <Card>
          <CardHeader>
            <CardTitle>{t("shopDetails")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              control={control}
              name="shop_type_id"
              label={t("shopType")}
              required
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field}>
                  <option value="">{t("chooseType")}</option>
                  {types.data?.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            {preset ? (
              <div
                className="space-y-2 rounded-lg border border-border bg-secondary/50 p-3 text-sm"
                data-testid="preset-summary"
              >
                <p className="font-semibold">{t("presetSummary")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {enabledModules(preset.default_modules).length ? (
                    enabledModules(preset.default_modules).map((key) => (
                      <Badge key={key} variant="success">
                        {modules(key)}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted-foreground">{t("noModules")}</span>
                  )}
                </div>
                {presetFields.length ? (
                  <p className="text-xs text-muted-foreground">
                    {t("customFields")}:{" "}
                    {presetFields
                      .map((f) => f.label ?? f.key)
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                ) : null}
              </div>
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
          </CardContent>
        </Card>

        <Card data-testid="first-owner">
          <CardHeader>
            <CardTitle>{t("firstOwner")}</CardTitle>
            <p className="text-xs text-muted-foreground">{t("ownerHint")}</p>
          </CardHeader>
          <CardContent>
            <OwnerFields control={control} prefix="owner." />
          </CardContent>
        </Card>

        {create.error && !isApiError(create.error, "VALIDATION_ERROR") ? (
          <ErrorAlert error={create.error} />
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" size="lg" disabled={create.isPending}>
            <StoreIcon />
            {t("createShop")}
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={() => router.back()}>
            {common("cancel")}
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Owner request: empty optional fields are left out (the schema marks some as required). */
export function ownerBody(owner: {
  full_name: string;
  phone: string;
  email: string;
  password: string;
}) {
  return withoutEmpty(owner) as components["schemas"]["OwnerRequest"];
}

/** Owner fields: full name, phone, email, password (PG-08 first owner, PG-09 add owner). */
export function OwnerFields({
  control,
  prefix = "",
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- shared by two form shapes
  control: any;
  prefix?: string;
}) {
  const common = useTranslations("common");
  const auth = useTranslations("auth");
  const fields = [
    { name: "full_name", label: auth("name"), required: true, type: "text", auto: "name" },
    { name: "phone", label: common("phone"), required: true, type: "tel", auto: "tel" },
    { name: "email", label: common("email"), required: false, type: "email", auto: "email" },
    {
      name: "password",
      label: common("password"),
      required: false,
      type: "password",
      auto: "new-password",
    },
  ] as const;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => (
        <FormField
          key={f.name}
          control={control}
          name={`${prefix}${f.name}`}
          label={f.label}
          required={f.required}
          render={({ field, control: props }) => (
            <Input
              {...props}
              {...field}
              value={field.value ?? ""}
              type={f.type}
              autoComplete={f.auto}
            />
          )}
        />
      ))}
    </div>
  );
}
