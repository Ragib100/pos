"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";
import { enabledModules, MODULE_KEYS, type Modules } from "@/lib/modules";
import type { components } from "@contracts/schema";

import { useShopTypes } from "./shops-page";

type ShopType = components["schemas"]["ShopTypeOut"];

/** PG-10 Shop type presets: what a new shop of each type starts with (FR-CFG-01, D-082). */
export function ShopTypesPage() {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const modules = useTranslations("modules");
  const types = useShopTypes();
  const [editing, setEditing] = useState<ShopType | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader title={t("shopTypesTitle")} description={t("shopTypesSubtitle")} />
      {types.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : types.isError ? (
        <ErrorAlert error={types.error} onRetry={() => types.refetch()} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {types.data.map((type) => (
            <Card key={type.id} data-testid={`preset-${type.code}`}>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>{type.name}</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setEditing(type)}>
                  <PencilIcon />
                  {common("edit")}
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {enabledModules(type.default_modules).length ? (
                    enabledModules(type.default_modules).map((key) => (
                      <Badge key={key} variant="success">
                        {modules(key)}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">{t("noModules")}</span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("customFields")}: {type.default_attributes.length}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {editing ? (
        <PresetDialog key={editing.id} type={editing} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

/** Parses the JSON text areas; returns an error message key or the value. */
export function parseJsonField(
  text: string,
  kind: "list" | "object",
): { ok: true; value: unknown } | { ok: false; error: "invalidJson" | "jsonList" | "jsonObject" } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "invalidJson" };
  }
  if (kind === "list" && !Array.isArray(value)) return { ok: false, error: "jsonList" };
  if (kind === "object" && (value === null || typeof value !== "object" || Array.isArray(value))) {
    return { ok: false, error: "jsonObject" };
  }
  return { ok: true, value };
}

function PresetDialog({ type, onClose }: { type: ShopType; onClose: () => void }) {
  const t = useTranslations("platform");
  const common = useTranslations("common");
  const modules = useTranslations("modules");
  const queryClient = useQueryClient();
  const [name, setName] = useState(type.name);
  const [switches, setSwitches] = useState<Modules>(() =>
    Object.fromEntries(
      MODULE_KEYS.map((key) => [key, enabledModules(type.default_modules).includes(key)]),
    ),
  );
  const [fields, setFields] = useState(JSON.stringify(type.default_attributes, null, 2));
  const [settings, setSettings] = useState(JSON.stringify(type.default_settings, null, 2));

  const parsedFields = parseJsonField(fields, "list");
  const parsedSettings = parseJsonField(settings, "object");

  const save = useMutation({
    mutationFn: () =>
      call(
        api.PATCH("/api/v1/platform/shop-types/{shop_type_id}", {
          params: { path: { shop_type_id: type.id } },
          body: {
            name: name.trim(),
            default_modules: switches,
            default_attributes: (parsedFields.ok ? parsedFields.value : []) as Record<
              string,
              unknown
            >[],
            default_settings: (parsedSettings.ok ? parsedSettings.value : {}) as Record<
              string,
              unknown
            >,
          },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["platform", "shop-types"] });
      onClose();
    },
  });

  const valid = Boolean(name.trim()) && parsedFields.ok && parsedSettings.ok;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("editPreset")}</DialogTitle>
        </DialogHeader>
        <Field label={common("name")} required>
          {(props) => <Input {...props} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <fieldset className="grid grid-cols-2 gap-2">
          {MODULE_KEYS.map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={switches[key] === true}
                onCheckedChange={(checked) => setSwitches({ ...switches, [key]: checked === true })}
              />
              {modules(key)}
            </label>
          ))}
        </fieldset>
        <Field
          label={t("defaultFields")}
          error={parsedFields.ok ? undefined : t(parsedFields.error)}
        >
          {(props) => (
            <Textarea
              {...props}
              className="min-h-32 tabular text-xs"
              value={fields}
              onChange={(e) => setFields(e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t("defaultSettings")}
          error={parsedSettings.ok ? undefined : t(parsedSettings.error)}
        >
          {(props) => (
            <Textarea
              {...props}
              className="min-h-32 tabular text-xs"
              value={settings}
              onChange={(e) => setSettings(e.target.value)}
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
