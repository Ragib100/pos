"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRoundIcon, LogOutIcon, RepeatIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthErrorAlert } from "@/components/session/auth-error";
import { FormField } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { meQueryKey, useMe } from "@/lib/session/me";
import { landingPath, LOGIN_PATH, SELECT_CONTEXT_PATH } from "@/lib/session/routing";

/**
 * PG-06 My account. With a temporary password (D-063) only the change-password form is shown,
 * and saving it takes the user on to their landing page.
 */
export function AccountPage() {
  const t = useTranslations("auth");
  const { data: me } = useMe();
  if (!me) return null;
  const mustChange = me.user.must_change_password;

  return (
    <div className="w-full max-w-2xl space-y-4 py-6">
      <h1 className="text-2xl font-bold">
        {mustChange ? t("mustChangeTitle") : t("accountTitle")}
      </h1>
      {mustChange ? (
        <>
          <Alert variant="warning">{t("mustChangeText")}</Alert>
          <ChangePasswordCard mustChange />
          <SessionCard />
        </>
      ) : (
        <>
          <ProfileCard />
          <ChangePasswordCard />
          {me.context ? <SetPinCard /> : null}
          <SessionCard />
        </>
      )}
    </div>
  );
}

function ProfileCard() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { data: me } = useMe();
  if (!me) return null;
  const shop = me.context?.shop;
  const rows: [string, string | undefined][] = [
    [t("name"), me.user.full_name],
    [t("phone"), me.user.phone],
    [t("shop"), shop ? (locale === "bn" && shop.name_bn ? shop.name_bn : shop.name) : undefined],
    [t("role"), me.context?.role.name],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("profile")}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function ChangePasswordCard({ mustChange = false }: { mustChange?: boolean }) {
  const t = useTranslations("auth");
  const form = useTranslations("form");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [done, setDone] = useState(false);

  const schema = z
    .object({
      current_password: z.string().min(1, form("required")),
      new_password: z.string().min(1, form("required")),
      confirm_password: z.string().min(1, form("required")),
    })
    .refine((v) => v.new_password === v.confirm_password, {
      path: ["confirm_password"],
      message: t("passwordsDiffer"),
    })
    .refine((v) => v.new_password !== v.current_password, {
      path: ["new_password"],
      message: t("samePassword"),
    });
  const { control, handleSubmit, setError, reset } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", new_password: "", confirm_password: "" },
  });

  const change = useMutation({
    mutationFn: (values: z.infer<typeof schema>) =>
      call(
        api.POST("/api/v1/auth/change-password", {
          body: { current_password: values.current_password, new_password: values.new_password },
        }),
      ),
    onSuccess: async () => {
      reset();
      setDone(true);
      if (mustChange) {
        const me = await queryClient.fetchQuery({
          queryKey: meQueryKey,
          queryFn: () => call(api.GET("/api/v1/auth/me")),
          staleTime: 0,
        });
        router.replace(me.context ? landingPath(me) : SELECT_CONTEXT_PATH);
      }
    },
    onError: (error) => {
      if (isApiError(error, "AUTH_INVALID_CREDENTIALS")) {
        setError("current_password", { type: "server", message: error.message });
      } else {
        applyFieldErrors(error, setError, ["current_password", "new_password"]);
      }
    },
  });

  const shownError =
    change.error &&
    !isApiError(change.error, "VALIDATION_ERROR") &&
    !isApiError(change.error, "AUTH_INVALID_CREDENTIALS")
      ? change.error
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("changePassword")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit((values) => {
            setDone(false);
            change.mutate(values);
          })}
        >
          {done ? <Alert variant="success">{t("passwordChanged")}</Alert> : null}
          {shownError ? (
            <AuthErrorAlert
              error={shownError}
              lockedMessage={(time) => t("lockedUntil", { time })}
            />
          ) : null}
          {(["current_password", "new_password", "confirm_password"] as const).map((name) => (
            <FormField
              key={name}
              control={control}
              name={name}
              required
              label={
                name === "current_password"
                  ? t("currentPassword")
                  : name === "new_password"
                    ? t("newPassword")
                    : t("confirmPassword")
              }
              render={({ field, control: props }) => (
                <Input
                  {...props}
                  {...field}
                  type="password"
                  autoComplete={name === "current_password" ? "current-password" : "new-password"}
                />
              )}
            />
          ))}
          <Button type="submit" disabled={change.isPending}>
            <KeyRoundIcon />
            {t("changePassword")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SetPinCard() {
  const t = useTranslations("auth");
  const form = useTranslations("form");
  const [done, setDone] = useState(false);
  const schema = z.object({
    current_password: z.string().min(1, form("required")),
    pin: z.string().regex(/^\d{4,6}$/, t("pinInvalid")),
  });
  const { control, handleSubmit, setError, reset } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { current_password: "", pin: "" },
  });
  const save = useMutation({
    mutationFn: (values: z.infer<typeof schema>) =>
      call(api.PUT("/api/v1/auth/pin", { body: values })),
    onSuccess: () => {
      reset();
      setDone(true);
    },
    onError: (error) => {
      if (isApiError(error, "AUTH_INVALID_CREDENTIALS")) {
        setError("current_password", { type: "server", message: error.message });
      } else {
        applyFieldErrors(error, setError, ["current_password", "pin"]);
      }
    },
  });
  const shownError =
    save.error &&
    !isApiError(save.error, "VALIDATION_ERROR") &&
    !isApiError(save.error, "AUTH_INVALID_CREDENTIALS")
      ? save.error
      : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("setPin")}</CardTitle>
        <p className="text-xs text-muted-foreground">{t("setPinHelp")}</p>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit((values) => {
            setDone(false);
            save.mutate(values);
          })}
        >
          {done ? <Alert variant="success">{t("pinSaved")}</Alert> : null}
          {shownError ? (
            <AuthErrorAlert
              error={shownError}
              lockedMessage={(time) => t("lockedUntil", { time })}
            />
          ) : null}
          <FormField
            control={control}
            name="current_password"
            label={t("currentPassword")}
            required
            render={({ field, control: props }) => (
              <Input {...props} {...field} type="password" autoComplete="current-password" />
            )}
          />
          <FormField
            control={control}
            name="pin"
            label={t("pin")}
            required
            render={({ field, control: props }) => (
              <Input
                {...props}
                {...field}
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                className="tabular"
              />
            )}
          />
          <Button type="submit" disabled={save.isPending}>
            {t("savePin")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SessionCard() {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const end = useMutation({
    mutationFn: (everywhere: boolean) =>
      call(api.POST(everywhere ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout")),
    meta: { skipGlobalErrors: true },
    onSettled: () => {
      queryClient.clear();
      router.replace(LOGIN_PATH);
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("sessions")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={end.isPending} onClick={() => end.mutate(false)}>
          <LogOutIcon />
          {shell("logOut")}
        </Button>
        <Button
          variant="destructive-soft"
          disabled={end.isPending}
          onClick={() => end.mutate(true)}
        >
          <LogOutIcon />
          {t("logOutEverywhere")}
        </Button>
        {me && !me.user.is_platform_admin && !me.user.must_change_password ? (
          <Button asChild variant="ghost">
            <Link href={SELECT_CONTEXT_PATH}>
              <RepeatIcon />
              {t("switchShop")}
            </Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
