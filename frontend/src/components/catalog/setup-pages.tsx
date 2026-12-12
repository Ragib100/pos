"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import {
  useController,
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
  type UseFormSetError,
} from "react-hook-form";
import { z } from "zod";

import { StatusBadge } from "@/components/platform/shop-status-badge";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DecimalInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field, FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { decimalString } from "@/lib/schemas";
import { can, useMe } from "@/lib/session/me";

import {
  catalogKeys,
  localName,
  useAttributeDefinitions,
  useBrands,
  useCategories,
  useDecimalMessages,
  useTaxRates,
  useUnits,
  type AttributeDef,
  type Brand,
  type Category,
  type DataType,
  type TaxRate,
  type TaxRateFilters,
  type TaxType,
  type Unit,
} from "./catalog-api";
import { CatalogTabs } from "./catalog-tabs";
import { buildCategoryTree, categoryAndDescendants, type CategoryRow } from "./category-tree";
import { FormDialog, NewButton, RowActions, useDeleteConfirm } from "./resource-kit";

/** Saves through `save`, refreshes the catalog lists and closes; field errors go on the form. */
function useSave<TValues extends FieldValues>(
  save: (values: TValues) => Promise<unknown>,
  setError: UseFormSetError<TValues>,
  onDone: () => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      onDone();
    },
    onError: (error) => applyFieldErrors(error, setError),
  });
}

function CheckboxField<T extends FieldValues>({
  control,
  name,
  label,
}: {
  control: Control<T>;
  name: Path<T>;
  label: string;
}) {
  const { field } = useController({ control, name });
  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox
        checked={field.value === true}
        onCheckedChange={(value) => field.onChange(value === true)}
        onBlur={field.onBlur}
      />
      {label}
    </label>
  );
}

function TextField<T extends FieldValues>({
  control,
  name,
  label,
  required,
  disabled,
  maxLength,
}: {
  control: Control<T>;
  name: Path<T>;
  label: string;
  required?: boolean;
  disabled?: boolean;
  maxLength?: number;
}) {
  return (
    <FormField
      control={control}
      name={name}
      label={label}
      required={required}
      render={({ field, control: props }) => (
        <Input
          {...props}
          {...field}
          value={field.value ?? ""}
          disabled={disabled}
          maxLength={maxLength}
        />
      )}
    />
  );
}

// ---------------------------------------------------------------- PG-17 categories

/** PG-17 Categories (FR-PR-01): a tree, edited in a dialog; deleting deactivates. */
export function CategoriesPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const locale = useLocale();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const categories = useCategories();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const rows = buildCategoryTree(categories.data ?? []);
  const remove = useDeleteConfirm<CategoryRow>({
    hint: t("deleteInUse"),
    nameOf: (c) => c.name,
    remove: (c) =>
      call(api.DELETE("/api/v1/categories/{obj_id}", { params: { path: { obj_id: c.id } } })),
  });

  const columns: DataTableColumn<CategoryRow>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (c) => (
        <span style={{ paddingInlineStart: `${c.depth * 1.25}rem` }} className="font-medium">
          {c.depth > 0 ? <span className="text-muted-foreground">└ </span> : null}
          {localName(c, locale)}
        </span>
      ),
    },
    { id: "order", header: t("sortOrder"), align: "right", cell: (c) => c.sort_order },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (c) =>
        manage ? (
          <RowActions label={c.name} onEdit={() => setEditing(c)} onDelete={() => remove.ask(c)} />
        ) : null,
    },
  ];

  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("categoriesTitle")}
        description={t("categoriesSubtitle")}
        actions={
          manage ? <NewButton label={t("newCategory")} onClick={() => setEditing("new")} /> : null
        }
      />
      {categories.isError ? (
        <ErrorAlert error={categories.error} onRetry={() => categories.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          getRowId={(c) => c.id}
          isLoading={categories.isPending}
          emptyText={t("noCategories")}
          caption={t("categoriesTitle")}
        />
      )}
      {editing ? (
        <CategoryDialog
          category={editing === "new" ? null : editing}
          all={categories.data ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {remove.dialog}
    </div>
  );
}

function CategoryDialog({
  category,
  all,
  onClose,
}: {
  category: Category | null;
  all: Category[];
  onClose: () => void;
}) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const schema = z.object({
    parent_id: z.string(),
    name: z.string().trim().min(1, form("required")).max(200),
    name_bn: z.string().trim().max(200),
    sort_order: z.string().regex(/^\d{1,6}$/, form("invalidNumber")),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      parent_id: category?.parent_id ?? "",
      name: category?.name ?? "",
      name_bn: category?.name_bn ?? "",
      sort_order: String(category?.sort_order ?? 0),
    },
  });
  const blocked = category ? categoryAndDescendants(all, category.id) : new Set<string>();
  const parents = buildCategoryTree(all).filter((c) => !blocked.has(c.id));
  const save = useSave<Values>(
    (v) => {
      const body = {
        parent_id: v.parent_id || null,
        name: v.name,
        name_bn: v.name_bn,
        sort_order: Number(v.sort_order),
      };
      return category
        ? call(
            api.PATCH("/api/v1/categories/{obj_id}", {
              params: { path: { obj_id: category.id } },
              body,
            }),
          )
        : call(api.POST("/api/v1/categories", { body }));
    },
    setError,
    onClose,
  );

  return (
    <FormDialog
      title={category ? t("editCategory") : t("newCategory")}
      onClose={onClose}
      onSubmit={handleSubmit((v) => save.mutate(v))}
      pending={save.isPending}
      error={save.error}
    >
      <FormField
        control={control}
        name="parent_id"
        label={t("parent")}
        render={({ field, control: props }) => (
          <NativeSelect {...props} {...field}>
            <option value="">{t("topLevel")}</option>
            {parents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.path.join(" › ")}
              </option>
            ))}
          </NativeSelect>
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField control={control} name="name" label={common("name")} required maxLength={200} />
        <TextField control={control} name="name_bn" label={common("nameBn")} maxLength={200} />
      </div>
      <TextField control={control} name="sort_order" label={t("sortOrder")} />
    </FormDialog>
  );
}

// ---------------------------------------------------------------- PG-18 brands

/** PG-18 Brands: search, add, rename, delete. */
export function BrandsPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const [q, setQ] = useState("");
  const brands = useBrands(q.trim());
  const [editing, setEditing] = useState<Brand | "new" | null>(null);
  const remove = useDeleteConfirm<Brand>({
    hint: t("deleteInUse"),
    nameOf: (b) => b.name,
    remove: (b) =>
      call(api.DELETE("/api/v1/brands/{obj_id}", { params: { path: { obj_id: b.id } } })),
  });
  const columns: DataTableColumn<Brand>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (b) => <span className="font-medium">{b.name}</span>,
    },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (b) =>
        manage ? (
          <RowActions label={b.name} onEdit={() => setEditing(b)} onDelete={() => remove.ask(b)} />
        ) : null,
    },
  ];
  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("brandsTitle")}
        description={t("brandsSubtitle")}
        actions={
          manage ? <NewButton label={t("newBrand")} onClick={() => setEditing("new")} /> : null
        }
      />
      <div className="mb-4 max-w-sm">
        <Field label={common("search")}>
          {(props) => (
            <Input {...props} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
        </Field>
      </div>
      {brands.isError ? (
        <ErrorAlert error={brands.error} onRetry={() => brands.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={brands.data ?? []}
          getRowId={(b) => b.id}
          isLoading={brands.isPending}
          emptyText={t("noBrands")}
          caption={t("brandsTitle")}
        />
      )}
      {editing ? (
        <BrandDialog brand={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
      {remove.dialog}
    </div>
  );
}

function BrandDialog({ brand, onClose }: { brand: Brand | null; onClose: () => void }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const schema = z.object({ name: z.string().trim().min(1, form("required")).max(200) });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: brand?.name ?? "" },
  });
  const save = useSave<Values>(
    (body) =>
      brand
        ? call(
            api.PATCH("/api/v1/brands/{obj_id}", { params: { path: { obj_id: brand.id } }, body }),
          )
        : call(api.POST("/api/v1/brands", { body })),
    setError,
    onClose,
  );
  return (
    <FormDialog
      title={brand ? t("editBrand") : t("newBrand")}
      onClose={onClose}
      onSubmit={handleSubmit((v) => save.mutate(v))}
      pending={save.isPending}
      error={save.error}
    >
      <TextField control={control} name="name" label={common("name")} required maxLength={200} />
    </FormDialog>
  );
}

// ---------------------------------------------------------------- PG-19 units

/** PG-19 Units (FR-PR-05): code, names and whether quantities may have decimals. */
export function UnitsPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const locale = useLocale();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const units = useUnits();
  const [editing, setEditing] = useState<Unit | "new" | null>(null);
  const remove = useDeleteConfirm<Unit>({
    hint: t("deleteInUse"),
    nameOf: (u) => u.code,
    remove: (u) =>
      call(api.DELETE("/api/v1/units/{obj_id}", { params: { path: { obj_id: u.id } } })),
  });
  const columns: DataTableColumn<Unit>[] = [
    {
      id: "code",
      header: common("code"),
      cell: (u) => <span className="font-mono font-semibold">{u.code}</span>,
    },
    { id: "name", header: common("name"), cell: (u) => localName(u, locale) },
    {
      id: "decimal",
      header: t("allowsDecimal"),
      cell: (u) => (u.allows_decimal ? common("yes") : common("no")),
    },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (u) =>
        manage ? (
          <RowActions label={u.code} onEdit={() => setEditing(u)} onDelete={() => remove.ask(u)} />
        ) : null,
    },
  ];
  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("unitsTitle")}
        description={t("unitsSubtitle")}
        actions={
          manage ? <NewButton label={t("newUnit")} onClick={() => setEditing("new")} /> : null
        }
      />
      {units.isError ? (
        <ErrorAlert error={units.error} onRetry={() => units.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={units.data ?? []}
          getRowId={(u) => u.id}
          isLoading={units.isPending}
          emptyText={t("noUnits")}
          caption={t("unitsTitle")}
        />
      )}
      {editing ? (
        <UnitDialog unit={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
      {remove.dialog}
    </div>
  );
}

function UnitDialog({ unit, onClose }: { unit: Unit | null; onClose: () => void }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const schema = z.object({
    code: z.string().trim().min(1, form("required")).max(20),
    name: z.string().trim().min(1, form("required")).max(100),
    name_bn: z.string().trim().max(100),
    allows_decimal: z.boolean(),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: unit?.code ?? "",
      name: unit?.name ?? "",
      name_bn: unit?.name_bn ?? "",
      allows_decimal: unit?.allows_decimal ?? false,
    },
  });
  const save = useSave<Values>(
    (body) =>
      unit
        ? call(api.PATCH("/api/v1/units/{obj_id}", { params: { path: { obj_id: unit.id } }, body }))
        : call(api.POST("/api/v1/units", { body })),
    setError,
    onClose,
  );
  return (
    <FormDialog
      title={unit ? t("editUnit") : t("newUnit")}
      onClose={onClose}
      onSubmit={handleSubmit((v) => save.mutate(v))}
      pending={save.isPending}
      error={save.error}
    >
      <TextField control={control} name="code" label={common("code")} required maxLength={20} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField control={control} name="name" label={common("name")} required maxLength={100} />
        <TextField control={control} name="name_bn" label={common("nameBn")} maxLength={100} />
      </div>
      <CheckboxField control={control} name="allows_decimal" label={t("allowsDecimalHint")} />
    </FormDialog>
  );
}

// ---------------------------------------------------------------- PG-20 tax rates

export const TAX_TYPES: TaxType[] = ["standard", "reduced", "zero", "exempt"];

/** Zero-rated and exempt rates always have 0% VAT (the server checks this too). */
export function taxTypeForcesZero(type: TaxType) {
  return type === "zero" || type === "exempt";
}

/** PG-20 Tax rates (FR-ST-02, D-060): VAT rate, supplementary duty and "price includes tax". */
export function TaxRatesPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const [filters, setFilters] = useState<Required<TaxRateFilters>>({ status: "", tax_type: "" });
  const rates = useTaxRates(filters);
  const [editing, setEditing] = useState<TaxRate | "new" | null>(null);
  const remove = useDeleteConfirm<TaxRate>({
    hint: t("deleteTaxHint"),
    nameOf: (r) => r.name,
    remove: (r) =>
      call(api.DELETE("/api/v1/tax-rates/{obj_id}", { params: { path: { obj_id: r.id } } })),
  });
  const percent = (value: string) => `${Number(value).toString()}%`;
  const columns: DataTableColumn<TaxRate>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (r) => <span className="font-medium">{r.name}</span>,
    },
    { id: "type", header: t("taxType"), cell: (r) => t(`taxType_${r.tax_type as TaxType}`) },
    { id: "vat", header: t("vatRate"), align: "right", cell: (r) => percent(r.rate_percent) },
    { id: "sd", header: t("sdRate"), align: "right", cell: (r) => percent(r.sd_percent) },
    {
      id: "inclusive",
      header: t("inclusive"),
      cell: (r) => (r.is_inclusive ? common("yes") : common("no")),
    },
    { id: "status", header: common("status"), cell: (r) => <StatusBadge status={r.status} /> },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (r) =>
        manage ? (
          <RowActions label={r.name} onEdit={() => setEditing(r)} onDelete={() => remove.ask(r)} />
        ) : null,
    },
  ];
  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("taxRatesTitle")}
        description={t("taxRatesSubtitle")}
        actions={
          manage ? <NewButton label={t("newTaxRate")} onClick={() => setEditing("new")} /> : null
        }
      />
      <div className="mb-4 grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  status: e.target.value as Required<TaxRateFilters>["status"],
                }))
              }
            >
              <option value="">{common("all")}</option>
              <option value="active">{status("active")}</option>
              <option value="inactive">{status("inactive")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("taxType")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.tax_type}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  tax_type: e.target.value as Required<TaxRateFilters>["tax_type"],
                }))
              }
            >
              <option value="">{common("all")}</option>
              {TAX_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`taxType_${type}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      {rates.isError ? (
        <ErrorAlert error={rates.error} onRetry={() => rates.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rates.data ?? []}
          getRowId={(r) => r.id}
          isLoading={rates.isPending}
          emptyText={t("noTaxRates")}
          caption={t("taxRatesTitle")}
        />
      )}
      {editing ? (
        <TaxRateDialog rate={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
      {remove.dialog}
    </div>
  );
}

function TaxRateDialog({ rate, onClose }: { rate: TaxRate | null; onClose: () => void }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const form = useTranslations("form");
  const messages = useDecimalMessages();
  const percentField = (required: boolean) =>
    decimalString(messages, { places: 2, required }).refine(
      (value) => value === null || Number(value) <= 100,
      t("percentMax"),
    );
  const schema = z.object({
    name: z.string().trim().min(1, form("required")).max(100),
    tax_type: z.enum(["standard", "reduced", "zero", "exempt"]),
    rate_percent: percentField(true),
    sd_percent: percentField(false),
    is_inclusive: z.boolean(),
    status: z.enum(["active", "inactive"]),
  });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError, setValue } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: rate?.name ?? "",
      tax_type: (rate?.tax_type as TaxType) ?? "standard",
      rate_percent: rate?.rate_percent ?? null,
      sd_percent: rate?.sd_percent ?? "0.00",
      is_inclusive: rate?.is_inclusive ?? false,
      status: rate?.status === "inactive" ? "inactive" : "active",
    },
  });
  const type = useWatch({ control, name: "tax_type" });
  const zero = taxTypeForcesZero(type);
  const save = useSave<Values>(
    (v) => {
      const body = {
        ...v,
        rate_percent: zero ? "0.00" : (v.rate_percent ?? "0"),
        sd_percent: v.sd_percent ?? "0.00",
      };
      return rate
        ? call(
            api.PATCH("/api/v1/tax-rates/{obj_id}", {
              params: { path: { obj_id: rate.id } },
              body,
            }),
          )
        : call(api.POST("/api/v1/tax-rates", { body }));
    },
    setError,
    onClose,
  );
  return (
    <FormDialog
      title={rate ? t("editTaxRate") : t("newTaxRate")}
      onClose={onClose}
      onSubmit={handleSubmit((v) => save.mutate(v))}
      pending={save.isPending}
      error={save.error}
    >
      <TextField control={control} name="name" label={common("name")} required maxLength={100} />
      <FormField
        control={control}
        name="tax_type"
        label={t("taxType")}
        required
        render={({ field, control: props }) => (
          <NativeSelect
            {...props}
            {...field}
            onChange={(event) => {
              field.onChange(event);
              if (taxTypeForcesZero(event.target.value as TaxType))
                setValue("rate_percent", "0.00");
            }}
          >
            {TAX_TYPES.map((value) => (
              <option key={value} value={value}>
                {t(`taxType_${value}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          control={control}
          name="rate_percent"
          label={t("vatRate")}
          required
          description={zero ? t("zeroRateHint") : undefined}
          render={({ field, control: props }) => (
            <DecimalInput
              {...props}
              places={2}
              value={zero ? "0.00" : field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              disabled={zero}
              padOnBlur
            />
          )}
        />
        <FormField
          control={control}
          name="sd_percent"
          label={t("sdRate")}
          description={t("sdHint")}
          render={({ field, control: props }) => (
            <DecimalInput
              {...props}
              places={2}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              padOnBlur
            />
          )}
        />
      </div>
      <CheckboxField control={control} name="is_inclusive" label={t("inclusiveHint")} />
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
    </FormDialog>
  );
}

// ---------------------------------------------------------------- PG-21 custom fields

export const DATA_TYPES: DataType[] = ["text", "number", "date", "bool", "select"];

/** One choice per line; blank lines and repeats are dropped. */
export function parseOptions(text: string): string[] {
  const seen = new Set<string>();
  for (const line of text.split("\n")) {
    const value = line.trim();
    if (value) seen.add(value);
  }
  return [...seen];
}

/** PG-21 Custom product fields (FR-CFG-03): the definitions the product form is built from. */
export function AttributesPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const locale = useLocale();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const definitions = useAttributeDefinitions();
  const [editing, setEditing] = useState<AttributeDef | "new" | null>(null);
  const remove = useDeleteConfirm<AttributeDef>({
    hint: t("deleteAttributeHint"),
    nameOf: (a) => a.label,
    remove: (a) =>
      call(
        api.DELETE("/api/v1/attribute-definitions/{obj_id}", {
          params: { path: { obj_id: a.id } },
        }),
      ),
  });
  const rows = [...(definitions.data ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order || a.key.localeCompare(b.key),
  );
  const columns: DataTableColumn<AttributeDef>[] = [
    {
      id: "label",
      header: t("fieldLabel"),
      cell: (a) => (
        <span className="font-medium">{locale === "bn" && a.label_bn ? a.label_bn : a.label}</span>
      ),
    },
    {
      id: "key",
      header: t("fieldKey"),
      cell: (a) => <span className="font-mono text-xs">{a.key}</span>,
    },
    { id: "type", header: common("type"), cell: (a) => t(`dataType_${a.data_type as DataType}`) },
    {
      id: "required",
      header: t("required"),
      cell: (a) => (a.is_required ? common("yes") : common("no")),
    },
    {
      id: "searchable",
      header: t("searchable"),
      cell: (a) => (a.is_searchable ? common("yes") : common("no")),
    },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (a) =>
        manage ? (
          <RowActions label={a.label} onEdit={() => setEditing(a)} onDelete={() => remove.ask(a)} />
        ) : null,
    },
  ];
  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("attributesTitle")}
        description={t("attributesSubtitle")}
        actions={
          manage ? <NewButton label={t("newAttribute")} onClick={() => setEditing("new")} /> : null
        }
      />
      {definitions.isError ? (
        <ErrorAlert error={definitions.error} onRetry={() => definitions.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          getRowId={(a) => a.id}
          isLoading={definitions.isPending}
          emptyText={t("noAttributes")}
          caption={t("attributesTitle")}
        />
      )}
      {editing ? (
        <AttributeDialog
          definition={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {remove.dialog}
    </div>
  );
}

function AttributeDialog({
  definition,
  onClose,
}: {
  definition: AttributeDef | null;
  onClose: () => void;
}) {
  const t = useTranslations("catalog");
  const form = useTranslations("form");
  const schema = z
    .object({
      key: z
        .string()
        .trim()
        .min(1, form("required"))
        .max(50)
        .regex(/^[-a-zA-Z0-9_]+$/, t("keyPattern")),
      label: z.string().trim().min(1, form("required")).max(100),
      label_bn: z.string().trim().max(100),
      data_type: z.enum(["text", "number", "date", "bool", "select"]),
      is_required: z.boolean(),
      is_searchable: z.boolean(),
      options: z.string(),
      sort_order: z.string().regex(/^\d{1,6}$/, form("invalidNumber")),
    })
    .superRefine((v, ctx) => {
      if (v.data_type === "select" && parseOptions(v.options).length === 0) {
        ctx.addIssue({ code: "custom", path: ["options"], message: t("optionsRequired") });
      }
    });
  type Values = z.infer<typeof schema>;
  const { control, handleSubmit, setError } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      key: definition?.key ?? "",
      label: definition?.label ?? "",
      label_bn: definition?.label_bn ?? "",
      data_type: (definition?.data_type as DataType) ?? "text",
      is_required: definition?.is_required ?? false,
      is_searchable: definition?.is_searchable ?? false,
      options: (definition?.options ?? []).join("\n"),
      sort_order: String(definition?.sort_order ?? 0),
    },
  });
  const type = useWatch({ control, name: "data_type" });
  const save = useSave<Values>(
    (v) => {
      const body = {
        label: v.label,
        label_bn: v.label_bn,
        data_type: v.data_type,
        is_required: v.is_required,
        is_searchable: v.is_searchable,
        options: v.data_type === "select" ? parseOptions(v.options) : null,
        sort_order: Number(v.sort_order),
      };
      return definition
        ? call(
            api.PATCH("/api/v1/attribute-definitions/{obj_id}", {
              params: { path: { obj_id: definition.id } },
              body,
            }),
          )
        : call(api.POST("/api/v1/attribute-definitions", { body: { ...body, key: v.key } }));
    },
    setError,
    onClose,
  );
  return (
    <FormDialog
      title={definition ? t("editAttribute") : t("newAttribute")}
      onClose={onClose}
      onSubmit={handleSubmit((v) => save.mutate(v))}
      pending={save.isPending}
      error={save.error}
    >
      <FormField
        control={control}
        name="key"
        label={t("fieldKey")}
        required
        description={definition ? t("keyFixed") : t("keyHint")}
        render={({ field, control: props }) => (
          <Input
            {...props}
            {...field}
            className="font-mono"
            disabled={Boolean(definition)}
            maxLength={50}
          />
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          control={control}
          name="label"
          label={t("fieldLabel")}
          required
          maxLength={100}
        />
        <TextField control={control} name="label_bn" label={t("fieldLabelBn")} maxLength={100} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          control={control}
          name="data_type"
          label={t("dataType")}
          required
          render={({ field, control: props }) => (
            <NativeSelect {...props} {...field}>
              {DATA_TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`dataType_${value}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        />
        <TextField control={control} name="sort_order" label={t("sortOrder")} />
      </div>
      {type === "select" ? (
        <FormField
          control={control}
          name="options"
          label={t("options")}
          required
          description={t("optionsHint")}
          render={({ field, control: props }) => <Textarea {...props} {...field} rows={4} />}
        />
      ) : null}
      <div className="flex flex-wrap gap-6">
        <CheckboxField control={control} name="is_required" label={t("required")} />
        <CheckboxField control={control} name="is_searchable" label={t("searchableHint")} />
      </div>
    </FormDialog>
  );
}
