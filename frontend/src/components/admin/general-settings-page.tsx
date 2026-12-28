"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { useForm, useWatch, type Control } from "react-hook-form";

import { DecimalInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { MODULE_KEYS, type Modules } from "@/lib/modules";
import { meQueryKey } from "@/lib/session/me";

import {
  settingsSchema,
  toForm,
  toPatch,
  type SettingsForm,
  type ShopSettings,
} from "./settings-schema";
import { ShopAdminTabs } from "./shop-admin-tabs";

/** PG-12 General settings and module switches (FR-ST-02 to 04, FR-CFG-02, D-046, D-060). */
export function GeneralSettingsPage() {
  const t = useTranslations("admin");
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => call(api.GET("/api/v1/settings")),
  });
  const shop = useQuery({ queryKey: ["shop"], queryFn: () => call(api.GET("/api/v1/shop")) });
  return (
    <div className="space-y-6">
      <div>
        <ShopAdminTabs />
        <PageHeader
          title={t("generalTitle")}
          description={t("generalSubtitle")}
          actions={
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/catalog/tax-rates">{t("taxRatesLink")}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/settings/payment-methods">{t("paymentMethodsLink")}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/settings/receipt">{t("receiptFormatLink")}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/catalog/attributes">{t("customFieldsLink")}</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/catalog/units">{t("unitsLink")}</Link>
              </Button>
            </>
          }
        />
      </div>
      {settings.isPending ? (
        <Skeleton className="h-96 w-full max-w-3xl" />
      ) : settings.isError ? (
        <ErrorAlert error={settings.error} onRetry={() => settings.refetch()} />
      ) : (
        <SettingsFormCard
          settings={settings.data}
          enabledModules={shop.data?.enabled_modules as Modules | undefined}
        />
      )}
      {shop.data ? <ModulesCard modules={shop.data.enabled_modules as Modules} /> : null}
    </div>
  );
}

function Section({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="space-y-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <legend className="mb-3 flex items-center gap-2 text-sm font-bold">
        <span>{title}</span>
        {badge}
      </legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function SettingsFormCard({
  settings,
  enabledModules,
}: {
  settings: ShopSettings;
  enabledModules?: Modules;
}) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const schema = settingsSchema({
    required: form("required"),
    wholeNumber: t("wholeNumber"),
    invalidNumber: form("invalidNumber"),
    tooManyDecimals: form("tooManyDecimals", { places: 2 }),
    negativeNotAllowed: form("negativeNotAllowed"),
    scaleTotal: t("scaleTotal"),
    scalePrefixInvalid: t("scalePrefixInvalid"),
  });
  const { control, handleSubmit, setError, formState, reset } = useForm<SettingsForm>({
    resolver: zodResolver(schema),
    defaultValues: toForm(settings),
  });
  const regime = useWatch({ control, name: "vat_regime" });
  const scaleOn = useWatch({ control, name: "scale_enabled" });

  const save = useMutation({
    mutationFn: (values: SettingsForm) =>
      call(api.PATCH("/api/v1/settings", { body: toPatch(values) })),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
      reset(toForm(updated));
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  const text = (name: keyof SettingsForm, label: string, numeric = true) => (
    <FormField
      control={control}
      name={name}
      label={label}
      required
      render={({ field, control: props }) => (
        <Input
          {...props}
          {...field}
          value={String(field.value ?? "")}
          inputMode={numeric ? "numeric" : undefined}
          className="tabular"
        />
      )}
    />
  );
  const decimal = (name: keyof SettingsForm, label: string) => (
    <FormField
      control={control}
      name={name}
      label={label}
      required
      render={({ field, control: props }) => (
        <DecimalInput
          {...props}
          places={2}
          padOnBlur
          value={(field.value as string | null) ?? null}
          onValueChange={field.onChange}
          onBlur={field.onBlur}
        />
      )}
    />
  );
  const select = (name: keyof SettingsForm, label: string, options: [string, string][]) => (
    <FormField
      control={control}
      name={name}
      label={label}
      required
      render={({ field, control: props }) => (
        <NativeSelect {...props} {...field} value={String(field.value)}>
          {options.map(([value, optionLabel]) => (
            <option key={value} value={value}>
              {optionLabel}
            </option>
          ))}
        </NativeSelect>
      )}
    />
  );

  return (
    <Card className="max-w-3xl">
      <CardContent className="pt-5">
        <form noValidate className="space-y-6" onSubmit={handleSubmit((v) => save.mutate(v))}>
          {save.isSuccess && !formState.isDirty ? (
            <Alert variant="success">{common("saved")}</Alert>
          ) : null}
          {save.error && !isApiError(save.error, "VALIDATION_ERROR") ? (
            <ErrorAlert error={save.error} />
          ) : null}

          <Section title={t("vat")}>
            {select("vat_regime", t("vatRegime"), [
              ["standard", t("vat_standard")],
              ["reduced_no_credit", t("vat_reduced_no_credit")],
              ["turnover_tax", t("vat_turnover_tax")],
              ["exempt", t("vat_exempt")],
            ])}
            {regime === "turnover_tax" ? decimal("turnover_tax_percent", t("turnoverTax")) : null}
            <p className="text-xs text-muted-foreground sm:col-span-2">{t("fixedRules")}</p>
          </Section>

          <Section title={t("sales")}>
            {decimal("service_charge_percent", t("serviceCharge"))}
            {text("return_days", t("returnDays"))}
            {select("stock_policy", t("stockPolicy"), [
              ["block", t("policy_block")],
              ["warn_allow", t("policy_warn_allow")],
              ["allow", t("policy_allow")],
            ])}
            {text("expiry_warning_days", t("expiryWarning"))}
          </Section>

          <Section title={t("terminal")}>
            {text("idle_lock_minutes", t("idleLock"))}
            {text("approval_minutes", t("approvalMinutes"))}
            {select("digits", t("digits"), [
              ["bn", t("digits_bn")],
              ["en", t("digits_en")],
            ])}
          </Section>

          <Section
            title={t("loyalty")}
            badge={
              enabledModules && enabledModules.loyalty === false ? (
                <Badge variant="default">{t("moduleDisabledBadge")}</Badge>
              ) : null
            }
          >
            {decimal("points_per_amount", t("pointsPerAmount"))}
            {decimal("point_value", t("pointValue"))}
          </Section>

          <Section
            title={t("scale")}
            badge={
              enabledModules && enabledModules.weighted === false ? (
                <Badge variant="default">{t("moduleDisabledBadge")}</Badge>
              ) : null
            }
          >
            <ScaleToggle control={control} label={t("scaleEnabled")} />
            {scaleOn ? (
              <>
                {text("scale_prefix", t("scalePrefix"))}
                {text("scale_item_digits", t("scaleItemDigits"))}
                {select("scale_value_type", t("scaleValueType"), [
                  ["weight", t("scaleWeight")],
                  ["price", t("scalePrice")],
                ])}
                {text("scale_value_digits", t("scaleValueDigits"))}
              </>
            ) : null}
          </Section>

          <Button type="submit" disabled={save.isPending}>
            {common("save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ScaleToggle({ control, label }: { control: Control<SettingsForm>; label: string }) {
  return (
    <FormField
      control={control}
      name="scale_enabled"
      label={label}
      className="sm:col-span-2"
      render={({ field, control: props }) => (
        <div className="flex items-center gap-2">
          <Checkbox
            {...props}
            checked={field.value}
            onCheckedChange={(checked) => field.onChange(checked === true)}
          />
        </div>
      )}
    />
  );
}

function ModulesCard({ modules }: { modules: Modules }) {
  const t = useTranslations("admin");
  const labels = useTranslations("modules");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [switches, setSwitches] = useState<Modules>(() =>
    Object.fromEntries(MODULE_KEYS.map((key) => [key, modules[key] === true])),
  );
  const save = useMutation({
    mutationFn: () =>
      call(api.PATCH("/api/v1/settings/modules", { body: { enabled_modules: switches } })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["shop"] }),
        // Menus depend on enabled_modules in auth.me (PAGES.md section 18).
        queryClient.invalidateQueries({ queryKey: meQueryKey }),
      ]),
  });

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t("modulesTitle")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("modulesSubtitle")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {save.isSuccess ? <Alert variant="success">{common("saved")}</Alert> : null}
        {save.error ? <ErrorAlert error={save.error} /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {MODULE_KEYS.map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={switches[key] === true}
                onCheckedChange={(checked) => setSwitches({ ...switches, [key]: checked === true })}
              />
              {labels(key)}
            </label>
          ))}
        </div>
        <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
          {t("saveModules")}
        </Button>
      </CardContent>
    </Card>
  );
}
