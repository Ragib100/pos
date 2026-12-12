"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRoundIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { StatusBadge } from "@/components/platform/shop-status-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { SecretOnceDialog } from "@/components/shared/secret-once-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { can, useMe } from "@/lib/session/me";
import type { components } from "@contracts/schema";

import { ShopAdminTabs } from "./shop-admin-tabs";

type Branch = components["schemas"]["BranchOut"];
type Register = components["schemas"]["RegisterOut"];

export const branchesKey = ["branches"] as const;

export function useBranches() {
  return useQuery({
    queryKey: branchesKey,
    queryFn: () => call(api.GET("/api/v1/branches")).then(results),
  });
}

/** PG-13 Branches and registers (FR-B-01, FR-T-06). Device codes are shown once (D-033). */
export function BranchesPage() {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const branches = useBranches();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Branch | "new" | null>(null);
  const selected = branches.data?.find((b) => b.id === selectedId) ?? null;
  const canBranches = can(me, "branch.manage");

  const columns: DataTableColumn<Branch>[] = [
    {
      id: "code",
      header: common("code"),
      cell: (b) => <span className="tabular font-semibold">{b.code}</span>,
    },
    { id: "name", header: common("name"), cell: (b) => b.name },
    { id: "status", header: common("status"), cell: (b) => <StatusBadge status={b.status} /> },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (b) =>
        canBranches ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${common("edit")} ${b.name}`}
            onClick={(event) => {
              event.stopPropagation();
              setEditing(b);
            }}
          >
            <PencilIcon />
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <ShopAdminTabs />
      <PageHeader
        title={t("branchesTitle")}
        description={t("branchesSubtitle")}
        actions={
          canBranches ? (
            <Button onClick={() => setEditing("new")}>
              <PlusIcon />
              {t("newBranch")}
            </Button>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {branches.isError ? (
          <ErrorAlert error={branches.error} onRetry={() => branches.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            rows={branches.data ?? []}
            getRowId={(b) => b.id}
            isLoading={branches.isPending}
            onRowClick={(b) => setSelectedId(b.id)}
            caption={t("branchesTitle")}
          />
        )}
        {selected ? (
          <RegistersPanel branch={selected} />
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {t("selectBranch")}
            </CardContent>
          </Card>
        )}
      </div>
      {editing ? (
        <BranchDialog
          key={editing === "new" ? "new" : editing.id}
          branch={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function BranchDialog({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const form = useTranslations("form");
  const queryClient = useQueryClient();
  const schema = z.object({
    code: z.string().trim().min(1, form("required")).max(10),
    name: z.string().trim().min(1, form("required")),
    address: z.string().trim(),
    phone: z.string().trim(),
    bin_number: z.string().trim(),
    status: z.enum(["active", "inactive"]),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: branch?.code ?? "",
      name: branch?.name ?? "",
      address: branch?.address ?? "",
      phone: branch?.phone ?? "",
      bin_number: branch?.bin_number ?? "",
      status: branch?.status === "inactive" ? "inactive" : "active",
    },
  });
  const save = useMutation({
    mutationFn: (values: Values) =>
      branch
        ? call(
            api.PATCH("/api/v1/branches/{branch_id}", {
              params: { path: { branch_id: branch.id } },
              body: values,
            }),
          )
        : call(api.POST("/api/v1/branches", { body: values })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: branchesKey });
      onClose();
    },
    onError: (error) => applyFieldErrors(error, setError),
  });
  const fields: [keyof Values, string][] = [
    ["code", common("code")],
    ["name", common("name")],
    ["phone", common("phone")],
    ["bin_number", common("bin")],
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{branch ? t("editBranch") : t("newBranch")}</DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(([name, label]) => (
              <FormField
                key={name}
                control={control}
                name={name}
                label={label}
                required={name === "code" || name === "name"}
                render={({ field, control: props }) => (
                  <Input {...props} {...field} maxLength={name === "code" ? 10 : undefined} />
                )}
              />
            ))}
          </div>
          <FormField
            control={control}
            name="address"
            label={common("address")}
            render={({ field, control: props }) => <Textarea {...props} {...field} />}
          />
          <FormField
            control={control}
            name="status"
            label={common("status")}
            render={({ field, control: props }) => (
              <NativeSelect {...props} {...field}>
                <option value="active">{status("active")}</option>
                <option value="inactive">{status("inactive")}</option>
              </NativeSelect>
            )}
          />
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

function RegistersPanel({ branch }: { branch: Branch }) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const canManage = can(me, "register.manage");
  const [editing, setEditing] = useState<Register | "new" | null>(null);
  const [rotating, setRotating] = useState<Register | null>(null);
  const [secret, setSecret] = useState<{ register: string; code: string } | null>(null);
  const key = ["registers", branch.id];

  const registers = useQuery({
    queryKey: key,
    queryFn: () =>
      call(api.GET("/api/v1/registers", { params: { query: { branch_id: branch.id } } })).then(
        results,
      ),
  });
  const rotate = useMutation({
    mutationFn: (register: Register) =>
      call(
        api.POST("/api/v1/registers/{register_id}/rotate-device", {
          params: { path: { register_id: register.id } },
        }),
      ),
    onSuccess: (result, register) => {
      setRotating(null);
      setSecret({ register: register.name, code: result.device_code });
    },
  });

  const columns: DataTableColumn<Register>[] = [
    {
      id: "code",
      header: common("code"),
      cell: (r) => <span className="tabular font-semibold">{r.code}</span>,
    },
    { id: "name", header: common("name"), cell: (r) => r.name },
    { id: "status", header: common("status"), cell: (r) => <StatusBadge status={r.status} /> },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (r) =>
        canManage ? (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              aria-label={`${common("edit")} ${r.name}`}
              onClick={() => setEditing(r)}
            >
              <PencilIcon />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`${t("rotate")} ${r.name}`}
              onClick={() => setRotating(r)}
            >
              <KeyRoundIcon />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{t("registersOf", { branch: branch.name })}</CardTitle>
        {canManage ? (
          <Button size="sm" onClick={() => setEditing("new")}>
            <PlusIcon />
            {t("newRegister")}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {registers.isError ? (
          <ErrorAlert error={registers.error} onRetry={() => registers.refetch()} />
        ) : (
          <DataTable
            columns={columns}
            rows={registers.data ?? []}
            getRowId={(r) => r.id}
            isLoading={registers.isPending}
            emptyText={t("noRegisters")}
            caption={t("registers")}
          />
        )}
      </CardContent>
      {editing ? (
        <RegisterDialog
          branch={branch}
          register={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onCreated={(name, code) => setSecret({ register: name, code })}
          onSaved={() => queryClient.invalidateQueries({ queryKey: key })}
        />
      ) : null}
      <ConfirmDialog
        open={rotating !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRotating(null);
            rotate.reset();
          }
        }}
        title={t("rotateTitle", { register: rotating?.name ?? "" })}
        description={t("rotateText")}
        confirmLabel={t("rotate")}
        destructive
        pending={rotate.isPending}
        error={rotate.error}
        onConfirm={() => rotating && rotate.mutate(rotating)}
      />
      <SecretOnceDialog
        title={t("deviceCodeTitle", { register: secret?.register ?? "" })}
        secret={secret?.code ?? null}
        onClose={() => setSecret(null)}
      />
    </Card>
  );
}

function RegisterDialog({
  branch,
  register,
  onClose,
  onCreated,
  onSaved,
}: {
  branch: Branch;
  register: Register | null;
  onClose: () => void;
  onCreated: (name: string, deviceCode: string) => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const form = useTranslations("form");
  const schema = z.object({
    code: z.string().trim().min(1, form("required")).max(10),
    name: z.string().trim().min(1, form("required")).max(100),
    status: z.enum(["active", "inactive"]),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: register?.code ?? "",
      name: register?.name ?? "",
      status: register?.status === "inactive" ? "inactive" : "active",
    },
  });
  const save = useMutation({
    mutationFn: async (values: Values) => {
      if (register) {
        await call(
          api.PATCH("/api/v1/registers/{register_id}", {
            params: { path: { register_id: register.id } },
            body: { name: values.name, status: values.status },
          }),
        );
        return null;
      }
      return call(
        api.POST("/api/v1/registers", {
          body: { branch_id: branch.id, code: values.code, name: values.name },
        }),
      );
    },
    onSuccess: (created) => {
      onSaved();
      onClose();
      if (created) onCreated(created.name, created.device_code);
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")}>
        <DialogHeader>
          <DialogTitle>{register ? t("editRegister") : t("newRegister")}</DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
          <FormField
            control={control}
            name="code"
            label={common("code")}
            description={t("registerCodeHelp")}
            required
            render={({ field, control: props }) => (
              <Input {...props} {...field} maxLength={10} disabled={register !== null} />
            )}
          />
          <FormField
            control={control}
            name="name"
            label={common("name")}
            required
            render={({ field, control: props }) => <Input {...props} {...field} maxLength={100} />}
          />
          {register ? (
            <FormField
              control={control}
              name="status"
              label={common("status")}
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field}>
                  <option value="active">{status("active")}</option>
                  <option value="inactive">{status("inactive")}</option>
                </NativeSelect>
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
