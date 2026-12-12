"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { StoreIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import {
  initialChoice,
  readRememberedChoice,
  registersOf,
  rememberChoice,
  type Membership,
} from "@/lib/session/context-choice";
import { meQueryKey } from "@/lib/session/me";
import { landingPath, safeReturnPath } from "@/lib/session/routing";
import { cn } from "@/lib/utils";

/**
 * PG-02: choose the shop, branch and (for terminal roles) register for this session.
 * auth.context rotates the session and returns auth.me with the new context.
 */
export function ContextPicker() {
  const t = useTranslations("terminal");
  const memberships = useQuery({
    queryKey: ["auth", "memberships"],
    queryFn: () => call(api.GET("/api/v1/auth/memberships")),
  });

  return (
    <Card className="w-full max-w-xl rounded-2xl">
      <CardContent className="space-y-6 p-6 sm:p-8">
        <div className="space-y-1">
          <h1 className="text-xl font-bold">{t("chooseTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("chooseSubtitle")}</p>
        </div>
        {memberships.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : memberships.isError ? (
          <ErrorAlert error={memberships.error} onRetry={() => memberships.refetch()} />
        ) : memberships.data.length === 0 ? (
          <Alert variant="warning">{t("noMemberships")}</Alert>
        ) : (
          <ContextForm memberships={memberships.data} />
        )}
      </CardContent>
    </Card>
  );
}

function ContextForm({ memberships }: { memberships: Membership[] }) {
  const t = useTranslations("terminal");
  const router = useRouter();
  const queryClient = useQueryClient();
  const next = safeReturnPath(useSearchParams().get("next"));
  const [choice, setChoice] = useState(() => initialChoice(memberships, readRememberedChoice()));

  const membership = memberships.find((m) => m.membership_id === choice.membership_id);
  const registers = registersOf(membership, choice.branch_id);

  const submit = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/auth/context", {
          body: {
            membership_id: choice.membership_id!,
            branch_id: choice.branch_id!,
            register_id: choice.register_id,
          },
        }),
      ),
    onSuccess: (me) => {
      rememberChoice({
        membership_id: choice.membership_id!,
        branch_id: choice.branch_id!,
        register_id: choice.register_id,
      });
      queryClient.setQueryData(meQueryKey, me);
      router.replace(next ?? landingPath(me));
    },
  });

  const pickShop = (m: Membership) =>
    setChoice({
      membership_id: m.membership_id,
      branch_id: m.branches.length === 1 ? m.branches[0].id : null,
      register_id: null,
    });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice.membership_id && choice.branch_id) submit.mutate();
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-semibold text-foreground/80">{t("chooseShop")}</legend>
        {memberships.map((m) => {
          const active = m.membership_id === choice.membership_id;
          return (
            <label
              key={m.membership_id}
              className={cn(
                "flex min-h-touch cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 transition-colors",
                active ? "border-primary bg-primary-soft" : "border-border hover:bg-secondary",
              )}
            >
              <input
                type="radio"
                name="shop"
                className="sr-only"
                checked={active}
                onChange={() => pickShop(m)}
              />
              <StoreIcon className="size-5 text-muted-foreground" />
              <span className="flex-1 font-semibold">{m.shop.name}</span>
              <span className="text-xs text-muted-foreground">{m.role.name}</span>
            </label>
          );
        })}
      </fieldset>

      {membership ? (
        <Field label={t("chooseBranch")} required>
          {(props) => (
            <NativeSelect
              {...props}
              touch
              value={choice.branch_id ?? ""}
              onChange={(event) =>
                setChoice({ ...choice, branch_id: event.target.value || null, register_id: null })
              }
            >
              <option value="" disabled>
                —
              </option>
              {membership.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      ) : null}

      {registers.length > 0 ? (
        <Field label={t("chooseRegister")}>
          {(props) => (
            <NativeSelect
              {...props}
              touch
              value={choice.register_id ?? ""}
              onChange={(event) =>
                setChoice({ ...choice, register_id: event.target.value || null })
              }
            >
              <option value="">{t("noRegister")}</option>
              {registers.map((register) => (
                <option key={register.id} value={register.id}>
                  {register.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      ) : null}

      {submit.error ? <ErrorAlert error={submit.error} /> : null}

      <Button
        type="submit"
        size="touch"
        className="w-full"
        disabled={!choice.membership_id || !choice.branch_id || submit.isPending}
      >
        {t("continue")}
      </Button>
    </form>
  );
}
