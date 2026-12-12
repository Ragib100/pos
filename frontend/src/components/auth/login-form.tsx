"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogInIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AuthErrorAlert } from "@/components/session/auth-error";
import { FormField } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { singleContextChoice } from "@/lib/session/context-choice";
import { meQueryKey } from "@/lib/session/me";
import { landingPath, safeReturnPath, SELECT_CONTEXT_PATH } from "@/lib/session/routing";

/**
 * PG-01 Sign in. Afterwards: platform admins go to /platform/shops; one shop, one branch and at
 * most one register means the context is set straight away; otherwise /select-context. `?next=`
 * brings the user back to the page they were on. The session guard still sends a temporary
 * password (D-063) or unaccepted terms (D-067) to their page.
 */
export function LoginForm() {
  const t = useTranslations("auth");
  const form = useTranslations("form");
  const router = useRouter();
  const queryClient = useQueryClient();
  const next = safeReturnPath(useSearchParams().get("next"));

  const schema = z.object({
    identifier: z.string().trim().min(1, form("required")),
    password: z.string().min(1, form("required")),
  });
  const { control, handleSubmit, setError } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "" },
  });

  const login = useMutation({
    mutationFn: async (values: z.infer<typeof schema>) => {
      const result = await call(
        api.POST("/api/v1/auth/login", {
          body: values,
          params: { header: { "X-Client-Type": "web" } },
        }),
      );
      if (result.user.is_platform_admin) return "/platform/shops";
      const choice = singleContextChoice(result.memberships);
      if (!choice) {
        return next
          ? `${SELECT_CONTEXT_PATH}?next=${encodeURIComponent(next)}`
          : SELECT_CONTEXT_PATH;
      }
      const me = await call(api.POST("/api/v1/auth/context", { body: choice }));
      queryClient.setQueryData(meQueryKey, me);
      return next ?? landingPath(me);
    },
    onMutate: () => queryClient.removeQueries({ queryKey: meQueryKey }),
    onSuccess: (target) => router.replace(target),
    onError: (error) => applyFieldErrors(error, setError, ["identifier", "password"]),
  });

  return (
    <Card className="w-full max-w-md rounded-2xl">
      <CardContent className="space-y-6 p-8">
        <div className="space-y-1">
          <h1 className="text-xl font-bold">{t("loginTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("loginSubtitle")}</p>
        </div>

        {login.error && !isApiError(login.error, "VALIDATION_ERROR") ? (
          <AuthErrorAlert
            error={login.error}
            lockedMessage={(time) => t("lockedUntil", { time })}
          />
        ) : null}

        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit((values) => login.mutate(values))}
        >
          <FormField
            control={control}
            name="identifier"
            label={t("identifier")}
            required
            render={({ field, control: props }) => (
              <Input {...props} {...field} autoComplete="username" autoFocus size="touch" />
            )}
          />
          <FormField
            control={control}
            name="password"
            label={t("password")}
            required
            render={({ field, control: props }) => (
              <Input
                {...props}
                {...field}
                type="password"
                autoComplete="current-password"
                size="touch"
              />
            )}
          />
          <Button type="submit" size="touch" className="w-full" disabled={login.isPending}>
            <LogInIcon />
            {login.isPending ? t("signingIn") : t("signIn")}
          </Button>
        </form>

        <p className="text-xs text-muted-foreground">{t("forgot")}</p>
      </CardContent>
    </Card>
  );
}
