"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, KeyRoundIcon, MonitorSmartphoneIcon, UserRoundIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthErrorAlert } from "@/components/session/auth-error";
import { ErrorAlert } from "@/components/shared/error-state";
import { clearScreenLock } from "@/components/terminal/screen-lock";
import { PinKeypad } from "@/components/shared/pin-keypad";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { STORED_DEVICE } from "@/lib/device";
import { meQueryKey } from "@/lib/session/me";
import { LOGIN_PATH, SETUP_DEVICE_PATH } from "@/lib/session/routing";
import { useStoredDevice } from "@/lib/terminal/device-client";

const deviceHeaders = { "X-Device-Id": STORED_DEVICE } as const;

/**
 * PG-04: staff of this register's branch tap their name and enter their PIN. The session gets the
 * device's register as its context (auth.pin_login). Shift check (shifts.current) comes with F1-04.
 */
export function PinSignIn() {
  const t = useTranslations("terminal");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<{ user_id: string; full_name: string } | null>(null);
  const [pin, setPin] = useState("");

  const device = useStoredDevice();
  const staff = useQuery({
    queryKey: ["terminal", "staff"],
    queryFn: () =>
      call(api.GET("/api/v1/auth/terminal/staff", { params: { header: deviceHeaders } })),
    retry: false,
  });

  const login = useMutation({
    mutationFn: (value: { user_id: string; pin: string }) =>
      call(
        api.POST("/api/v1/auth/pin-login", {
          body: value,
          params: { header: { ...deviceHeaders, "X-Client-Type": "web" } },
        }),
      ),
    onMutate: () => queryClient.removeQueries({ queryKey: meQueryKey }),
    onSuccess: (me) => {
      clearScreenLock();
      queryClient.setQueryData(meQueryKey, me);
      router.replace("/pos");
    },
    onError: () => setPin(""),
  });

  const deviceMissing =
    isApiError(staff.error, "NOT_FOUND") ||
    isApiError(staff.error, "VALIDATION_ERROR") ||
    (staff.error !== null && isApiError(staff.error) && staff.error.status === 400);

  if (deviceMissing) {
    return (
      <Card className="w-full max-w-md rounded-2xl">
        <CardContent className="space-y-4 p-8 text-center">
          <MonitorSmartphoneIcon className="mx-auto size-10 text-muted-foreground" />
          <p className="font-semibold">{t("deviceMissing")}</p>
          <div className="flex flex-col gap-2">
            <Button asChild size="touch">
              <Link href={SETUP_DEVICE_PATH}>{t("setUpDevice")}</Link>
            </Button>
            <Button asChild size="touch" variant="outline">
              <Link href={LOGIN_PATH}>{t("usePassword")}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-3xl rounded-2xl">
      <CardContent className="space-y-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-xl font-bold">
              {selected ? t("enterPin", { name: selected.full_name }) : t("pinTitle")}
            </h1>
            {!selected ? <p className="text-sm text-muted-foreground">{t("pinSubtitle")}</p> : null}
          </div>
          {device.data ? (
            <p className="text-sm text-muted-foreground" data-testid="pin-device">
              {device.data.shop.name} · {device.data.branch.name} · {device.data.register.name}
            </p>
          ) : null}
        </div>

        {selected ? (
          <div className="flex flex-col items-center gap-4">
            <AuthErrorAlert
              error={login.error}
              wrongMessage={t("wrongPin")}
              lockedMessage={(time) => t("pinLocked", { time })}
            />
            <PinKeypad
              value={pin}
              onChange={setPin}
              disabled={login.isPending}
              submitLabel={t("signIn")}
              autoFocus
              onSubmit={(value) => login.mutate({ user_id: selected.user_id, pin: value })}
            />
            <Button
              variant="ghost"
              size="touch"
              onClick={() => {
                setSelected(null);
                setPin("");
                login.reset();
              }}
            >
              <ArrowLeftIcon />
              {t("back")}
            </Button>
          </div>
        ) : staff.isError ? (
          <ErrorAlert error={staff.error} onRetry={() => staff.refetch()} />
        ) : staff.data?.length === 0 ? (
          <Alert variant="warning">{t("noStaff")}</Alert>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy={staff.isPending}>
            {(staff.data ?? []).map((person) => (
              <li key={person.user_id}>
                <Button
                  variant="outline"
                  className="h-24 w-full flex-col gap-2 text-base whitespace-normal"
                  onClick={() => setSelected(person)}
                >
                  <UserRoundIcon className="size-6" />
                  {person.full_name}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-center border-t border-border pt-4">
          <Button asChild variant="link">
            <Link href={LOGIN_PATH}>
              <KeyRoundIcon />
              {t("usePassword")}
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
