"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, HourglassIcon, LogOutIcon, RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { termsSections, TERMS_VERSION } from "@/content/terms";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { meQueryKey, useMe } from "@/lib/session/me";
import { landingPath, LOGIN_PATH } from "@/lib/session/routing";

/**
 * PG-76 Terms and privacy (D-067). Owners read and accept the bundled terms (shop.accept_terms
 * with TERMS_VERSION); other members wait for the owner. Accepted shops go on to their landing page.
 */
export function TermsPage() {
  const t = useTranslations("auth");
  const shell = useTranslations("shell");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const [agreed, setAgreed] = useState(false);

  const accepted = me.data?.context?.shop.terms_accepted;
  useEffect(() => {
    if (me.data && accepted) router.replace(landingPath(me.data));
  }, [accepted, me.data, router]);

  const accept = useMutation({
    mutationFn: () =>
      call(api.POST("/api/v1/shop/terms-acceptance", { body: { terms_version: TERMS_VERSION } })),
    onSuccess: async () => {
      const fresh = await queryClient.fetchQuery({
        queryKey: meQueryKey,
        queryFn: () => call(api.GET("/api/v1/auth/me")),
        staleTime: 0,
      });
      router.replace(landingPath(fresh));
    },
  });
  const logout = useMutation({
    mutationFn: () => call(api.POST("/api/v1/auth/logout")),
    meta: { skipGlobalErrors: true },
    onSettled: () => {
      queryClient.clear();
      router.replace(LOGIN_PATH);
    },
  });

  const context = me.data?.context;
  if (!context || accepted) return null;

  if (!context.role.is_owner) {
    return (
      <Card className="w-full max-w-lg rounded-2xl">
        <CardContent className="space-y-4 p-8 text-center">
          <HourglassIcon className="mx-auto size-10 text-muted-foreground" />
          <h1 className="text-xl font-bold">{t("termsWaitingTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("termsWaitingText")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => me.refetch()} disabled={me.isFetching}>
              <RefreshCwIcon />
              {t("checkAgain")}
            </Button>
            <Button variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>
              <LogOutIcon />
              {shell("logOut")}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl rounded-2xl">
      <CardHeader>
        <CardTitle className="text-xl">{t("termsTitle")}</CardTitle>
        <p className="tabular text-xs text-muted-foreground">
          {t("termsVersion", { version: TERMS_VERSION })}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <article className="max-h-[50vh] space-y-4 overflow-y-auto rounded-lg border border-border p-4 text-sm">
          {termsSections[locale === "bn" ? "bn" : "en"].map((section) => (
            <section key={section.heading} className="space-y-1">
              <h2 className="font-bold">{section.heading}</h2>
              <p>{section.body}</p>
            </section>
          ))}
        </article>

        {isApiError(accept.error, "VALIDATION_ERROR") ? (
          <Alert variant="destructive">{t("termsOutdated")}</Alert>
        ) : accept.error ? (
          <ErrorAlert error={accept.error} />
        ) : null}

        <label className="flex items-start gap-3 text-sm">
          <Checkbox checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} />
          <span>{t("termsAccept")}</span>
        </label>
        <Button size="lg" disabled={!agreed || accept.isPending} onClick={() => accept.mutate()}>
          <CheckIcon />
          {t("termsContinue")}
        </Button>
      </CardContent>
    </Card>
  );
}
