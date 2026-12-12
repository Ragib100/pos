"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRoundIcon, LockOpenIcon, PencilIcon, PlusIcon, UserMinusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { StatusBadge } from "@/components/platform/shop-status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field, FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { SecretOnceDialog } from "@/components/shared/secret-once-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { can, useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";
import type { components } from "@contracts/schema";

import { useBranches } from "./branches-page";
import { useRoles } from "./roles-page";
import { ShopAdminTabs } from "./shop-admin-tabs";

type Member = components["schemas"]["MemberOut"];

const FILTERS = ["q", "role_id", "branch_id", "status"] as const;
export const membersKey = ["members"] as const;

/** True while the member's PIN is locked after wrong tries (D-043). */
export function pinIsLocked(member: Pick<Member, "pin_locked_until">, now = Date.now()) {
  return member.pin_locked_until !== null && new Date(member.pin_locked_until).getTime() > now;
}

/**
 * PG-15 Members (FR-T-01, 02, 09). Owners manage everything; a manager with only
 * member.unlock_pin sees just the Unlock PIN action.
 */
export function MembersPage() {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const manage = can(me, "member.manage");
  const unlockAllowed = can(me, "member.unlock_pin");
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const [dialog, setDialog] = useState<
    { kind: "add" } | { kind: "edit" | "pin" | "reset" | "remove"; member: Member } | null
  >(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const roles = useRoles();
  const branches = useBranches();
  const members = useQuery({
    queryKey: [...membersKey, filters],
    queryFn: () =>
      call(
        api.GET("/api/v1/members", {
          params: {
            query: {
              q: filters.q || undefined,
              role_id: filters.role_id || undefined,
              branch_id: filters.branch_id || undefined,
              status:
                filters.status === "active" || filters.status === "suspended"
                  ? filters.status
                  : undefined,
            },
          },
        }),
      ).then(results),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: membersKey });

  const unlock = useMutation({
    mutationFn: (member: Member) =>
      call(
        api.POST("/api/v1/members/{member_id}/unlock-pin", {
          params: { path: { member_id: member.id } },
        }),
      ),
    onSuccess: () => {
      setNotice(t("pinUnlocked"));
      return refresh();
    },
  });
  const reset = useMutation({
    mutationFn: (member: Member) =>
      call(
        api.POST("/api/v1/members/{member_id}/reset-password", {
          params: { path: { member_id: member.id } },
        }),
      ),
    onSuccess: (result) => {
      setDialog(null);
      setSecret(result.temporary_password);
    },
  });
  const remove = useMutation({
    mutationFn: (member: Member) =>
      call(
        api.DELETE("/api/v1/members/{member_id}", { params: { path: { member_id: member.id } } }),
      ),
    onSuccess: () => {
      setDialog(null);
      return refresh();
    },
  });

  const columns: DataTableColumn<Member>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (m) => (
        <div>
          <p className="font-semibold">{m.user.full_name}</p>
          <p className="tabular text-xs text-muted-foreground">{m.user.phone}</p>
        </div>
      ),
    },
    { id: "role", header: t("tabRoles"), cell: (m) => m.role.name },
    {
      id: "branches",
      header: t("branchesLabel"),
      cell: (m) => (m.all_branches ? t("allBranches") : m.branches.map((b) => b.name).join(", ")),
    },
    { id: "status", header: common("status"), cell: (m) => <StatusBadge status={m.status} /> },
    {
      id: "pin",
      header: t("pinState"),
      cell: (m) =>
        pinIsLocked(m) ? (
          <Badge variant="destructive">{t("pinLocked")}</Badge>
        ) : m.has_pin ? (
          <Badge variant="success">{t("pinSet")}</Badge>
        ) : (
          <Badge>{t("noPin")}</Badge>
        ),
    },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (m) => (
        <div className="flex flex-wrap justify-end gap-1">
          {unlockAllowed && pinIsLocked(m) ? (
            <Button
              size="sm"
              variant="outline"
              disabled={unlock.isPending}
              onClick={() => unlock.mutate(m)}
            >
              <LockOpenIcon />
              {t("unlockPin")}
            </Button>
          ) : null}
          {manage ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${common("edit")} ${m.user.full_name}`}
                onClick={() => setDialog({ kind: "edit", member: m })}
              >
                <PencilIcon />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDialog({ kind: "pin", member: m })}
              >
                {t("setPin")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${t("resetPassword")} ${m.user.full_name}`}
                onClick={() => setDialog({ kind: "reset", member: m })}
              >
                <KeyRoundIcon />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${t("removeMember")} ${m.user.full_name}`}
                onClick={() => setDialog({ kind: "remove", member: m })}
              >
                <UserMinusIcon />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const current = dialog && dialog.kind !== "add" ? dialog.member : null;

  return (
    <div className="space-y-4">
      <div>
        <ShopAdminTabs />
        <PageHeader
          title={t("membersTitle")}
          description={t("membersSubtitle")}
          actions={
            manage ? (
              <Button onClick={() => setDialog({ kind: "add" })}>
                <PlusIcon />
                {t("addMember")}
              </Button>
            ) : null
          }
        />
      </div>
      <div className="flex flex-wrap gap-2" role="search">
        <Input
          aria-label={common("search")}
          placeholder={common("search")}
          className="max-w-xs"
          defaultValue={filters.q}
          onKeyDown={(e) => e.key === "Enter" && setFilters({ q: e.currentTarget.value.trim() })}
          onBlur={(e) =>
            e.currentTarget.value.trim() !== filters.q &&
            setFilters({ q: e.currentTarget.value.trim() })
          }
        />
        <NativeSelect
          aria-label={t("tabRoles")}
          className="w-auto"
          value={filters.role_id}
          onChange={(e) => setFilters({ role_id: e.target.value })}
        >
          <option value="">{t("anyRole")}</option>
          {roles.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={t("branchesLabel")}
          className="w-auto"
          value={filters.branch_id}
          onChange={(e) => setFilters({ branch_id: e.target.value })}
        >
          <option value="">{t("anyBranch")}</option>
          {branches.data?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={common("status")}
          className="w-auto"
          value={filters.status}
          onChange={(e) => setFilters({ status: e.target.value })}
        >
          <option value="">{common("all")}</option>
          <option value="active">{status("active")}</option>
          <option value="suspended">{status("suspended")}</option>
        </NativeSelect>
      </div>
      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {unlock.error ? <ErrorAlert error={unlock.error} /> : null}
      {members.isError ? (
        <ErrorAlert error={members.error} onRetry={() => members.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={members.data ?? []}
          getRowId={(m) => m.id}
          isLoading={members.isPending}
          caption={t("membersTitle")}
        />
      )}

      {dialog?.kind === "add" || dialog?.kind === "edit" ? (
        <MemberDialog
          member={dialog.kind === "edit" ? dialog.member : null}
          onClose={() => setDialog(null)}
          onSaved={refresh}
        />
      ) : null}
      {dialog?.kind === "pin" ? (
        <SetPinDialog
          member={dialog.member}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setNotice(t("pinSaved"));
            void refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={dialog?.kind === "reset"}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            reset.reset();
          }
        }}
        title={t("resetTitle", { name: current?.user.full_name ?? "" })}
        description={t("resetText")}
        confirmLabel={t("resetPassword")}
        destructive
        pending={reset.isPending}
        error={isApiError(reset.error, "CONFLICT") ? undefined : reset.error}
        onConfirm={() => current && reset.mutate(current)}
      >
        {isApiError(reset.error, "CONFLICT") ? (
          <Alert variant="warning">{t("resetConflict")}</Alert>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === "remove"}
        onOpenChange={(open) => {
          if (!open) {
            setDialog(null);
            remove.reset();
          }
        }}
        title={t("removeTitle", { name: current?.user.full_name ?? "" })}
        description={t("removeText")}
        confirmLabel={t("removeMember")}
        destructive
        pending={remove.isPending}
        error={isApiError(remove.error, "LAST_OWNER") ? undefined : remove.error}
        onConfirm={() => current && remove.mutate(current)}
      >
        {isApiError(remove.error, "LAST_OWNER") ? (
          <Alert variant="destructive">{t("lastOwner")}</Alert>
        ) : null}
      </ConfirmDialog>
      <SecretOnceDialog
        title={t("resetPassword")}
        secret={secret}
        onClose={() => setSecret(null)}
      />
    </div>
  );
}

function MemberDialog({
  member,
  onClose,
  onSaved,
}: {
  member: Member | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const form = useTranslations("form");
  const auth = useTranslations("auth");
  const roles = useRoles();
  const branches = useBranches();
  const creating = member === null;

  const schema = z
    .object({
      full_name: z.string().trim(),
      phone: z.string().trim(),
      email: z.string().trim(),
      password: z.string(),
      role_id: z.string().min(1, form("required")),
      all_branches: z.boolean(),
      branch_ids: z.array(z.string()),
      pin: z.string().refine((v) => v === "" || /^\d{4,6}$/.test(v), auth("pinInvalid")),
      status: z.enum(["active", "suspended"]),
    })
    .superRefine((v, ctx) => {
      if (creating && !v.full_name)
        ctx.addIssue({ code: "custom", path: ["full_name"], message: form("required") });
      if (creating && !v.phone)
        ctx.addIssue({ code: "custom", path: ["phone"], message: form("required") });
      if (!v.all_branches && v.branch_ids.length === 0) {
        ctx.addIssue({ code: "custom", path: ["branch_ids"], message: form("required") });
      }
    });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      full_name: member?.user.full_name ?? "",
      phone: member?.user.phone ?? "",
      email: member?.user.email ?? "",
      password: "",
      role_id: member?.role.id ?? "",
      all_branches: member?.all_branches ?? false,
      branch_ids: member?.branches.map((b) => b.id) ?? [],
      pin: "",
      status: member?.status === "suspended" ? "suspended" : "active",
    },
  });
  const allBranches = useWatch({ control, name: "all_branches" });

  const save = useMutation({
    mutationFn: (v: Values) =>
      member
        ? call(
            api.PATCH("/api/v1/members/{member_id}", {
              params: { path: { member_id: member.id } },
              body: {
                role_id: v.role_id,
                all_branches: v.all_branches,
                branch_ids: v.all_branches ? [] : v.branch_ids,
                status: v.status,
              },
            }),
          )
        : call(
            api.POST("/api/v1/members", {
              body: {
                full_name: v.full_name,
                phone: v.phone,
                email: v.email || null,
                // Sent only for a new account; an existing user keeps theirs (D-081).
                ...(v.password ? { password: v.password } : {}),
                role_id: v.role_id,
                all_branches: v.all_branches,
                branch_ids: v.all_branches ? [] : v.branch_ids,
                ...(v.pin ? { pin: v.pin } : {}),
              } as components["schemas"]["MemberCreate"],
            }),
          ),
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  const text = (
    name: "full_name" | "phone" | "email" | "password" | "pin",
    label: string,
    type = "text",
  ) => (
    <FormField
      control={control}
      name={name}
      label={label}
      required={name === "full_name" || name === "phone"}
      render={({ field, control: props }) => (
        <Input
          {...props}
          {...field}
          type={type}
          autoComplete={type === "password" ? "new-password" : "off"}
        />
      )}
    />
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {creating ? t("addMember") : `${t("editMember")}: ${member.user.full_name}`}
          </DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
          {creating ? (
            <>
              <p className="text-xs text-muted-foreground">{t("memberHint")}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {text("full_name", auth("name"))}
                {text("phone", common("phone"), "tel")}
                {text("email", common("email"), "email")}
                {text("password", common("password"), "password")}
              </div>
            </>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={control}
              name="role_id"
              label={t("tabRoles")}
              required
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field}>
                  <option value="">{form("choose")}</option>
                  {roles.data?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            {creating ? (
              text("pin", t("pinOptional"), "password")
            ) : (
              <FormField
                control={control}
                name="status"
                label={common("status")}
                render={({ field, control: props }) => (
                  <NativeSelect {...props} {...field}>
                    <option value="active">{status("active")}</option>
                    <option value="suspended">{status("suspended")}</option>
                  </NativeSelect>
                )}
              />
            )}
          </div>
          <FormField
            control={control}
            name="all_branches"
            label={t("branchesLabel")}
            render={({ field }) => (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(c) => field.onChange(c === true)}
                />
                {t("allBranches")}
              </label>
            )}
          />
          {!allBranches ? (
            <FormField
              control={control}
              name="branch_ids"
              label={t("branchesLabel")}
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {branches.data?.map((b) => (
                    <label key={b.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={field.value.includes(b.id)}
                        onCheckedChange={(c) =>
                          field.onChange(
                            c === true
                              ? [...field.value, b.id]
                              : field.value.filter((id) => id !== b.id),
                          )
                        }
                      />
                      {b.name}
                    </label>
                  ))}
                </div>
              )}
            />
          ) : null}
          {save.error && !isApiError(save.error, "VALIDATION_ERROR") ? (
            <ErrorAlert error={save.error} />
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SetPinDialog({
  member,
  onClose,
  onSaved,
}: {
  member: Member;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin");
  const auth = useTranslations("auth");
  const common = useTranslations("common");
  const [pin, setPin] = useState("");
  const valid = /^\d{4,6}$/.test(pin);
  const save = useMutation({
    mutationFn: () =>
      call(
        api.PUT("/api/v1/members/{member_id}/pin", {
          params: { path: { member_id: member.id } },
          body: { pin },
        }),
      ),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{`${t("setPin")}: ${member.user.full_name}`}</DialogTitle>
        </DialogHeader>
        <Field label={auth("pin")} required error={pin && !valid ? auth("pinInvalid") : undefined}>
          {(props) => (
            <Input
              {...props}
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="off"
              className="tabular"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
          )}
        </Field>
        {save.error ? <ErrorAlert error={save.error} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {common("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
