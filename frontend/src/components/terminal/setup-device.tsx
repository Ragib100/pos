"use client";

import { useMutation } from "@tanstack/react-query";
import { CheckCircle2Icon, MonitorSmartphoneIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Field } from "@/components/shared/field";
import { ErrorAlert } from "@/components/shared/error-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/lib/api/errors";
import { normalizeDeviceCode } from "@/lib/device";
import { PIN_PATH } from "@/lib/session/routing";
import {
  checkDeviceCode,
  useDeviceRegistered,
  useRemoveDevice,
  useStoreDevice,
  useStoredDevice,
} from "@/lib/terminal/device-client";

type DeviceInfo = Awaited<ReturnType<typeof checkDeviceCode>>;

/**
 * PG-03: links this computer to a register with the device code shown once when the register was
 * created (D-033). The code is checked first (auth.device_check), then stored by the Next.js
 * server in an httpOnly cookie; page scripts never keep it.
 */
export function SetupDevice() {
  const t = useTranslations("terminal");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [checked, setChecked] = useState<{ code: string; device: DeviceInfo } | null>(null);
  const [removed, setRemoved] = useState(false);

  const registered = useDeviceRegistered();
  const current = useStoredDevice(registered.data === true);
  const store = useStoreDevice();
  const remove = useRemoveDevice();
  const check = useMutation({
    mutationFn: (value: string) => checkDeviceCode(value),
    onSuccess: (device, value) => setChecked({ code: value, device }),
  });

  const validCode = normalizeDeviceCode(code);

  return (
    <div className="w-full max-w-lg space-y-4">
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <MonitorSmartphoneIcon className="size-5" />
            {t("setupTitle")}
          </CardTitle>
          <p className="text-sm text-muted-foreground">{t("setupSubtitle")}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {checked ? (
            <div className="space-y-4">
              <p className="text-sm font-semibold">{t("confirmTitle")}</p>
              <DeviceSummary device={checked.device} />
              {store.error ? <ErrorAlert error={store.error} /> : null}
              <div className="flex flex-wrap gap-2">
                <Button
                  size="touch"
                  disabled={store.isPending}
                  onClick={() =>
                    store.mutate(checked.code, { onSuccess: () => router.push(PIN_PATH) })
                  }
                >
                  <CheckCircle2Icon />
                  {t("confirm")}
                </Button>
                <Button size="touch" variant="outline" onClick={() => setChecked(null)}>
                  {t("back")}
                </Button>
              </div>
            </div>
          ) : (
            <form
              noValidate
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (validCode) check.mutate(validCode);
              }}
            >
              <Field label={t("deviceCode")} required>
                {(props) => (
                  <Input
                    {...props}
                    size="touch"
                    value={code}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="tabular"
                    onChange={(event) => setCode(event.target.value)}
                  />
                )}
              </Field>
              {isApiError(check.error, "NOT_FOUND") ? (
                <Alert variant="destructive">{t("codeNotFound")}</Alert>
              ) : check.error ? (
                <ErrorAlert error={check.error} />
              ) : null}
              <Button type="submit" size="touch" disabled={!validCode || check.isPending}>
                {check.isPending ? t("checking") : t("check")}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("currentDevice")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {removed ? <Alert variant="success">{t("removed")}</Alert> : null}
          {registered.data && current.data ? (
            <DeviceSummary device={current.data} />
          ) : registered.data && current.error ? (
            <Alert variant="warning">{t("codeNotFound")}</Alert>
          ) : registered.data === false ? (
            <p className="text-sm text-muted-foreground">{t("notSetUp")}</p>
          ) : null}
          {registered.data ? (
            <Button
              variant="destructive-soft"
              size="touch"
              disabled={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: () => setRemoved(true) })}
            >
              <Trash2Icon />
              {t("removeDevice")}
            </Button>
          ) : (
            <Button asChild variant="link" className="px-0">
              <Link href={PIN_PATH}>{t("signIn")}</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DeviceSummary({ device }: { device: DeviceInfo }) {
  const t = useTranslations("terminal");
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm" data-testid="device-summary">
      <dt className="text-muted-foreground">{t("shop")}</dt>
      <dd className="font-semibold">{device.shop.name}</dd>
      <dt className="text-muted-foreground">{t("branch")}</dt>
      <dd className="font-semibold">{device.branch.name}</dd>
      <dt className="text-muted-foreground">{t("register")}</dt>
      <dd className="font-semibold">{device.register.name}</dd>
    </dl>
  );
}
