"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { meQueryKey, useMe } from "@/lib/session/me";
import { shiftKeys, shiftPlace, useCurrentShift } from "@/lib/terminal/shift";

/** PG-34 Open shift (FR-SH-01, FR-T-07): opening cash, once per user and register. */
export function OpenShiftPage() {
  const t = useTranslations("shift");
  const dates = useFormatter();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const current = useCurrentShift();
  const [openingCash, setOpeningCash] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  /** One key per attempt, kept for a retry so a lost answer cannot open two shifts (D-032). */
  const [requestId] = useState(() => crypto.randomUUID());
  const place = shiftPlace(current.data, me?.context?.register?.id);

  // Already open on this register: straight to the sales screen.
  useEffect(() => {
    if (place === "here") router.replace("/pos");
  }, [place, router]);

  const open = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/shifts", {
          body: { client_request_id: requestId, opening_cash: openingCash ?? "0" },
        }),
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: meQueryKey }),
        queryClient.invalidateQueries({ queryKey: shiftKeys.current }),
      ]);
      router.replace("/pos");
    },
  });

  if (current.isPending || place === "here") {
    return <p className="text-sm text-muted-foreground">{t("checking")}</p>;
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>{t("openTitle")}</CardTitle>
          <CardDescription>
            {t("openSubtitle", {
              register: me?.context?.register?.name ?? "",
              branch: me?.context?.branch?.name ?? "",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {current.isError ? (
            <ErrorAlert error={current.error} onRetry={() => current.refetch()} />
          ) : null}
          {place === "elsewhere" && current.data ? (
            <Alert variant="destructive" data-testid="shift-elsewhere">
              {t("openElsewhere", {
                register: current.data.register.name,
                branch: current.data.branch.name,
                time: dates.dateTime(new Date(current.data.opened_at), {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })}
            </Alert>
          ) : (
            <form
              noValidate
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (openingCash === null) {
                  setMissing(true);
                  return;
                }
                open.mutate();
              }}
            >
              <Field
                label={t("openingCash")}
                required
                description={t("openingCashHint")}
                error={missing ? t("openingCashRequired") : undefined}
              >
                {(props) => (
                  <MoneyInput
                    {...props}
                    autoFocus
                    className="h-14 text-2xl"
                    value={openingCash}
                    onValueChange={(value) => {
                      setMissing(false);
                      setOpeningCash(value);
                    }}
                  />
                )}
              </Field>
              {open.isError ? (
                isApiError(open.error, "SHIFT_ALREADY_OPEN") ? (
                  <Alert variant="destructive">{t("alreadyOpen")}</Alert>
                ) : (
                  <ErrorAlert error={open.error} />
                )
              ) : null}
              <Button type="submit" size="touch" className="w-full" disabled={open.isPending}>
                {t("openButton")}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
