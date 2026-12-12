"use client";

import { useMutation } from "@tanstack/react-query";
import { KeyRoundIcon, UnlockIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { SecretOnceDialog } from "@/components/shared/secret-once-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";

/** PG-07: unlock an account (D-043) and reset a user's password to a temporary one (D-063). */
export function UserAccountTools() {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const [unlockPhone, setUnlockPhone] = useState("");
  const [resetPhone, setResetPhone] = useState("");
  const [reason, setReason] = useState("");
  const [secret, setSecret] = useState<string | null>(null);

  const unlock = useMutation({
    mutationFn: (phone: string) =>
      call(api.POST("/api/v1/platform/users/unlock", { body: { phone } })),
    onSuccess: () => setUnlockPhone(""),
  });
  const reset = useMutation({
    mutationFn: (body: { phone: string; reason: string }) =>
      call(api.POST("/api/v1/platform/users/reset-password", { body })),
    onSuccess: (result) => {
      setResetPhone("");
      setReason("");
      setSecret(result.temporary_password);
    },
  });

  return (
    <section className="space-y-3">
      <h2 className="text-base font-bold">{t("userTools")}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("unlockTitle")}</CardTitle>
            <p className="text-xs text-muted-foreground">{t("unlockHelp")}</p>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (unlockPhone.trim()) unlock.mutate(unlockPhone.trim());
              }}
            >
              {unlock.isSuccess ? <Alert variant="success">{t("unlocked")}</Alert> : null}
              {unlock.error ? <ErrorAlert error={unlock.error} /> : null}
              <Field label={common("phone")} required>
                {(props) => (
                  <Input
                    {...props}
                    type="tel"
                    value={unlockPhone}
                    onChange={(event) => setUnlockPhone(event.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" disabled={!unlockPhone.trim() || unlock.isPending}>
                <UnlockIcon />
                {t("unlock")}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("resetTitle")}</CardTitle>
            <p className="text-xs text-muted-foreground">{t("resetHelp")}</p>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (resetPhone.trim() && reason.trim()) {
                  reset.mutate({ phone: resetPhone.trim(), reason: reason.trim() });
                }
              }}
            >
              {reset.error ? <ErrorAlert error={reset.error} /> : null}
              <Field label={common("phone")} required>
                {(props) => (
                  <Input
                    {...props}
                    type="tel"
                    value={resetPhone}
                    onChange={(event) => setResetPhone(event.target.value)}
                  />
                )}
              </Field>
              <Field label={common("reason")} required>
                {(props) => (
                  <Textarea
                    {...props}
                    value={reason}
                    maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
              </Field>
              <Button
                type="submit"
                variant="destructive-soft"
                disabled={!resetPhone.trim() || !reason.trim() || reset.isPending}
              >
                <KeyRoundIcon />
                {t("reset")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
      <SecretOnceDialog
        title={t("tempPasswordTitle")}
        secret={secret}
        onClose={() => setSecret(null)}
      />
    </section>
  );
}
