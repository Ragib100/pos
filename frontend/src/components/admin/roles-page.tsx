"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, ShieldCheckIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DecimalInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call, results } from "@/lib/api/client";
import { parseDecimalInput } from "@/lib/decimal";
import { cn } from "@/lib/utils";
import type { components } from "@contracts/schema";

import { groupByArea, normalizeGrants, setApproval, toggleGrant, type Grant } from "./role-grants";
import { ShopAdminTabs } from "./shop-admin-tabs";

type Role = components["schemas"]["RoleOut"];

export const rolesKey = ["roles"] as const;

export function useRoles() {
  return useQuery({
    queryKey: rolesKey,
    queryFn: () => call(api.GET("/api/v1/roles")).then(results),
  });
}

/** PG-14 Roles: permission matrix, approval flags, maximum discount (requirements 3.3). */
export function RolesPage() {
  const t = useTranslations("admin");
  const roles = useRoles();
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => call(api.GET("/api/v1/permissions")).then(results),
    staleTime: Infinity,
  });
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const role = roles.data?.find((r) => r.id === selected) ?? null;

  return (
    <div>
      <ShopAdminTabs />
      <PageHeader
        title={t("rolesTitle")}
        description={t("rolesSubtitle")}
        actions={
          <Button onClick={() => setSelected("new")}>
            <PlusIcon />
            {t("newRole")}
          </Button>
        }
      />
      {roles.isError ? (
        <ErrorAlert error={roles.error} onRetry={() => roles.refetch()} />
      ) : permissions.isError ? (
        <ErrorAlert error={permissions.error} onRetry={() => permissions.refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <Card>
            <CardContent className="p-2">
              {roles.isPending ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <ul className="space-y-1" aria-label={t("rolesTitle")}>
                  {roles.data.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        aria-current={r.id === selected ? "true" : undefined}
                        onClick={() => setSelected(r.id)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold",
                          r.id === selected
                            ? "bg-inverse text-inverse-foreground"
                            : "hover:bg-secondary",
                        )}
                      >
                        <span>{r.name}</span>
                        <span className="flex gap-1">
                          {r.is_owner ? <Badge variant="success">{t("ownerRole")}</Badge> : null}
                          {r.is_system ? <Badge>{t("system")}</Badge> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          {selected && permissions.data ? (
            <RoleEditor
              key={selected}
              role={selected === "new" ? null : role}
              permissions={permissions.data}
              onSaved={(saved) => setSelected(saved.id)}
              onDeleted={() => setSelected(null)}
            />
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                {t("chooseRole")}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function RoleEditor({
  role,
  permissions,
  onSaved,
  onDeleted,
}: {
  role: Role | null;
  permissions: components["schemas"]["PermissionOut"][];
  onSaved: (role: Role) => void;
  onDeleted: () => void;
}) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const [name, setName] = useState(role?.name ?? "");
  const [discount, setDiscount] = useState<string | null>(role?.max_discount_percent ?? "0.00");
  const [grants, setGrants] = useState<Grant[]>(normalizeGrants(role?.permissions ?? []));
  const [deleting, setDeleting] = useState(false);
  const readOnly = role?.is_owner === true;

  const discountParsed = parseDecimalInput(discount ?? "", { places: 2 });
  const discountError = !discountParsed.ok
    ? form("invalidNumber")
    : discountParsed.value !== null && Number(discountParsed.value) > 100
      ? form("invalidNumber")
      : undefined;

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        max_discount_percent:
          discountParsed.ok && discountParsed.value ? discountParsed.value : "0",
        permissions: normalizeGrants(grants),
      };
      return role
        ? call(
            api.PATCH("/api/v1/roles/{role_id}", { params: { path: { role_id: role.id } }, body }),
          )
        : call(api.POST("/api/v1/roles", { body }));
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: rolesKey });
      onSaved(saved);
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      call(api.DELETE("/api/v1/roles/{role_id}", { params: { path: { role_id: role!.id } } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: rolesKey });
      setDeleting(false);
      onDeleted();
    },
  });

  const granted = (code: string) => readOnly || grants.some((g) => g.code === code);
  const approval = (code: string) =>
    grants.find((g) => g.code === code)?.requires_approval === true;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <ShieldCheckIcon className="size-5" />
          {role ? role.name : t("newRole")}
        </CardTitle>
        {role && !role.is_system && !role.is_owner ? (
          <Button size="sm" variant="destructive-soft" onClick={() => setDeleting(true)}>
            <Trash2Icon />
            {t("deleteRole")}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {readOnly ? <Alert>{t("ownerReadOnly")}</Alert> : null}
        {save.isSuccess ? <Alert variant="success">{common("saved")}</Alert> : null}
        {save.error ? <ErrorAlert error={save.error} /> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={common("name")}
            required
            error={!name.trim() ? form("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                value={name}
                maxLength={100}
                disabled={readOnly}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("maxDiscount")} error={discountError}>
            {(props) => (
              <DecimalInput
                {...props}
                places={2}
                padOnBlur
                value={discount}
                onValueChange={setDiscount}
                disabled={readOnly}
              />
            )}
          </Field>
        </div>

        <div className="space-y-4" data-testid="permission-matrix">
          {groupByArea(permissions).map(([area, list]) => (
            <fieldset key={area} className="rounded-lg border border-border">
              <legend className="ml-3 px-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {area}
              </legend>
              <ul className="divide-y divide-border">
                {list.map((permission) => (
                  <li
                    key={permission.code}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                  >
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={granted(permission.code)}
                        disabled={readOnly}
                        onCheckedChange={(checked) =>
                          setGrants(toggleGrant(grants, permission.code, checked === true))
                        }
                      />
                      <span>
                        <span className="font-semibold">{permission.description}</span>{" "}
                        <code className="text-xs text-muted-foreground">{permission.code}</code>
                      </span>
                    </label>
                    {!readOnly && granted(permission.code) ? (
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Checkbox
                          checked={approval(permission.code)}
                          aria-label={`${t("needsApproval")}: ${permission.code}`}
                          onCheckedChange={(checked) =>
                            setGrants(setApproval(grants, permission.code, checked === true))
                          }
                        />
                        {t("needsApproval")}
                      </label>
                    ) : null}
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>

        {!readOnly ? (
          <Button
            disabled={!name.trim() || Boolean(discountError) || save.isPending}
            onClick={() => save.mutate()}
          >
            {common("save")}
          </Button>
        ) : null}
      </CardContent>
      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          setDeleting(open);
          if (!open) remove.reset();
        }}
        title={t("deleteRoleTitle", { name: role?.name ?? "" })}
        description={t("deleteRoleText")}
        confirmLabel={common("delete")}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}
