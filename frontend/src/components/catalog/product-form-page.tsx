"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, Grid3x3Icon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import {
  FormProvider,
  useController,
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type Path,
  type Resolver,
} from "react-hook-form";

import { AttributeFields } from "@/components/shared/attribute-fields";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field, FormField } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { enabledModules } from "@/lib/modules";
import { can, useMe } from "@/lib/session/me";

import {
  asDefinitions,
  catalogKeys,
  localName,
  useAttributeDefinitions,
  useBrands,
  useCategories,
  useDecimalMessages,
  useProduct,
  useTaxRates,
  useUnits,
  type Product,
} from "./catalog-api";
import { CatalogTabs } from "./catalog-tabs";
import { buildCategoryTree } from "./category-tree";
import {
  allowedProductTypes,
  buildProductSchema,
  emptyVariantRow,
  generateVariantMatrix,
  parseOptionNames,
  parseOptionValuesList,
  toCreateBody,
  toFormValues,
  toProductPatch,
  variantBody,
  variantPatch,
  type ProductFormValues,
} from "./product-form";
import { BranchTab } from "./branch-tab";
import { ProductImage } from "./product-image";
import { VariantExtras } from "./variant-extras";

/** PG-23 Product form, new (`productId` null) or edit (FR-PR-01 to 07, FR-CFG-03). */
export function ProductFormPage({ productId }: { productId: string | null }) {
  const t = useTranslations("catalog");
  const product = useProduct(productId);
  const definitions = useAttributeDefinitions();
  const units = useUnits();
  const taxRates = useTaxRates({ status: "active" });
  const [saved, setSaved] = useState(false);

  const loading =
    (productId !== null && product.isPending) ||
    definitions.isPending ||
    units.isPending ||
    taxRates.isPending;
  const error = product.error ?? definitions.error ?? units.error ?? taxRates.error;

  return (
    <div>
      <CatalogTabs />
      <Link
        href="/admin/catalog/products"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {t("backToProducts")}
      </Link>
      {error ? (
        <ErrorAlert error={error} />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : (
        <ProductForm
          key={product.data?.id ?? "new"}
          product={product.data ?? null}
          saved={saved}
          setSaved={setSaved}
        />
      )}
    </div>
  );
}

function ProductForm({
  product,
  saved,
  setSaved,
}: {
  product: Product | null;
  saved: boolean;
  setSaved: (saved: boolean) => void;
}) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const canSeeCost = can(me, "product.cost.view");
  const modules = enabledModules(me?.context?.shop.enabled_modules);
  const decimalMessages = useDecimalMessages();

  const definitions = asDefinitions(useAttributeDefinitions().data);
  const units = useUnits().data ?? [];
  const taxRates = useTaxRates({ status: "active" }).data ?? [];
  const categories = buildCategoryTree(useCategories().data ?? []);
  const brands = useBrands().data ?? [];
  const schema = useMemo(
    () =>
      buildProductSchema(
        {
          ...decimalMessages,
          duplicateSku: t("duplicateSku"),
          oneVariant: t("oneVariant"),
          scalePlu: t("scalePluPattern"),
          barcode: t("barcodeTooLong"),
          optionNames: t("optionNamesRequired"),
        },
        definitions,
      ),
    // Messages and definitions are stable for the life of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const methods = useForm<ProductFormValues>({
    // The custom-field part of the schema is built at run time, so its type is loose.
    resolver: zodResolver(schema) as unknown as Resolver<ProductFormValues>,
    defaultValues: toFormValues(product, definitions, {
      base_unit_id: units[0]?.id,
      tax_rate_id: taxRates[0]?.id,
    }),
  });
  const { control, handleSubmit, setError, formState } = methods;
  const variants = useFieldArray({ control, name: "variants" });
  const type = useWatch({ control, name: "product_type" });
  const weighted = useWatch({ control, name: "is_weighted" });
  const optionNames = parseOptionNames(useWatch({ control, name: "option_names" }) ?? "");
  const variable = type === "variable";
  const types = allowedProductTypes(modules);
  if (product && !types.includes(product.product_type as ProductFormValues["product_type"])) {
    types.push(product.product_type as ProductFormValues["product_type"]);
  }

  const save = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      if (!product) {
        return call(
          api.POST("/api/v1/products", { body: toCreateBody(values, definitions, canSeeCost) }),
        );
      }
      await call(
        api.PATCH("/api/v1/products/{product_id}", {
          params: { path: { product_id: product.id } },
          body: toProductPatch(values, definitions),
        }),
      );
      for (const row of values.variants) {
        if (row.variant_id === null) {
          await call(
            api.POST("/api/v1/products/{product_id}/variants", {
              params: { path: { product_id: product.id } },
              body: variantBody(row, values, canSeeCost),
            }),
          );
          continue;
        }
        const original = product.variants.find((v) => v.id === row.variant_id);
        const patch = original ? variantPatch(original, row, values, canSeeCost) : null;
        if (patch) {
          await call(
            api.PATCH("/api/v1/variants/{variant_id}", {
              params: { path: { variant_id: row.variant_id } },
              body: patch,
            }),
          );
        }
      }
      return null;
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      if (created) {
        router.replace(`/admin/catalog/products/${created.id}`);
        return;
      }
      // Show the saved state (new variants now have ids). Barcode and pack-size changes below
      // refresh the product without touching the form, so unsaved edits are kept.
      const fresh = product
        ? queryClient.getQueryData<Product>(catalogKeys.product(product.id))
        : undefined;
      if (fresh) methods.reset(toFormValues(fresh, definitions));
      setSaved(true);
    },
    onError: (error) => applyFieldErrors(error, setError),
  });

  const textField = (name: Path<ProductFormValues>, label: string, required = false) => (
    <FormField
      control={control}
      name={name}
      label={label}
      required={required}
      render={({ field, control: props }) => (
        <Input {...props} {...field} value={(field.value as string) ?? ""} disabled={!manage} />
      )}
    />
  );

  return (
    <FormProvider {...methods}>
      <PageHeader
        title={product ? localName(product, locale) : t("newProduct")}
        description={product ? t("editProductSubtitle") : t("newProductSubtitle")}
      />
      <form
        noValidate
        className="space-y-6"
        onSubmit={handleSubmit((values) => {
          setSaved(false);
          save.mutate(values);
        })}
        onChange={() => setSaved(false)}
      >
        <Card>
          <CardHeader>
            <CardTitle>{t("basics")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {textField("name", common("name"), true)}
            {textField("name_bn", common("nameBn"))}
            <div className="sm:col-span-2">
              <FormField
                control={control}
                name="description"
                label={t("description")}
                render={({ field, control: props }) => (
                  <Textarea {...props} {...field} rows={2} disabled={!manage} />
                )}
              />
            </div>
            <FormField
              control={control}
              name="product_type"
              label={t("productType")}
              required
              description={product ? t("typeFixed") : undefined}
              render={({ field, control: props }) => (
                <NativeSelect
                  {...props}
                  {...field}
                  disabled={Boolean(product) || !manage}
                  onChange={(event) => {
                    field.onChange(event);
                    // Only variable products have more than one variant (D-085).
                    if (event.target.value !== "variable" && variants.fields.length > 1) {
                      variants.replace([methods.getValues("variants.0")]);
                    }
                  }}
                >
                  {types.map((value) => (
                    <option key={value} value={value}>
                      {t(`productType_${value}`)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            <FormField
              control={control}
              name="status"
              label={common("status")}
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field} disabled={!manage}>
                  <option value="active">{status("active")}</option>
                  <option value="inactive">{status("inactive")}</option>
                </NativeSelect>
              )}
            />
            <FormField
              control={control}
              name="category_id"
              label={t("category")}
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field} disabled={!manage}>
                  <option value="">{common("none")}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.path.join(" › ")}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            <FormField
              control={control}
              name="brand_id"
              label={t("brand")}
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field} disabled={!manage}>
                  <option value="">{common("none")}</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            <FormField
              control={control}
              name="base_unit_id"
              label={t("baseUnit")}
              required
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field} disabled={!manage}>
                  <option value="" disabled>
                    {t("chooseUnit")}
                  </option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} · {localName(u, locale)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
            <FormField
              control={control}
              name="tax_rate_id"
              label={t("taxRate")}
              render={({ field, control: props }) => (
                <NativeSelect {...props} {...field} disabled={!manage}>
                  <option value="">{common("none")}</option>
                  {taxRates.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({Number(r.rate_percent)}%)
                    </option>
                  ))}
                </NativeSelect>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("tracking")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {modules.includes("weighted") || product?.is_weighted ? (
              <Switch
                control={control}
                name="is_weighted"
                label={t("isWeighted")}
                disabled={!manage}
              />
            ) : null}
            <Switch
              control={control}
              name="track_stock"
              label={t("trackStock")}
              disabled={!manage}
            />
            {modules.includes("batch_expiry") || product?.track_batches || product?.has_expiry ? (
              <>
                <Switch
                  control={control}
                  name="track_batches"
                  label={t("trackBatches")}
                  disabled={!manage}
                />
                <Switch
                  control={control}
                  name="has_expiry"
                  label={t("hasExpiry")}
                  disabled={!manage}
                />
              </>
            ) : null}
            <Switch
              control={control}
              name="allow_negative_stock"
              label={t("allowNegative")}
              disabled={!manage}
            />
          </CardContent>
        </Card>

        {definitions.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("customFields")}</CardTitle>
            </CardHeader>
            <CardContent>
              <AttributeFields definitions={definitions} name="attributes" />
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>{variable ? t("variants") : t("priceAndCode")}</CardTitle>
            {variable && manage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => variants.append(emptyVariantRow())}
              >
                <PlusIcon />
                {t("addVariant")}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            {variable ? (
              <div className="space-y-4">
                <div className="max-w-md">
                  {textField("option_names", t("optionNames"), true)}
                  <p className="mt-1 text-xs text-muted-foreground">{t("optionNamesHint")}</p>
                </div>
                {manage && optionNames.length > 0 ? (
                  <VariantMatrixBuilder
                    optionNames={optionNames}
                    canSeeCost={canSeeCost}
                    onGenerate={(input) => {
                      const nextRows = generateVariantMatrix({
                        optionNames,
                        valuesByOption: input.valuesByOption,
                        skuPrefix: input.skuPrefix,
                        costPrice: input.costPrice,
                        salePrice: input.salePrice,
                        existingRows: methods.getValues("variants"),
                      });
                      variants.replace(nextRows);
                    }}
                  />
                ) : null}
              </div>
            ) : null}
            {formState.errors.variants?.root?.message || formState.errors.variants?.message ? (
              <Alert variant="destructive">
                {formState.errors.variants?.root?.message ?? formState.errors.variants?.message}
              </Alert>
            ) : null}
            <div className="space-y-4" data-testid="variant-rows">
              {variants.fields.map((row, index) => {
                const saved = row.variant_id !== null;
                return (
                  <div
                    key={row.id}
                    className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-4"
                    data-testid={`variant-${index}`}
                  >
                    {variable
                      ? optionNames.map((name) => (
                          <OptionInput
                            key={name}
                            control={control}
                            index={index}
                            name={name}
                            disabled={!manage}
                          />
                        ))
                      : null}
                    {textField(`variants.${index}.sku`, t("sku"), true)}
                    {variable ? textField(`variants.${index}.name`, t("variantName")) : null}
                    {canSeeCost ? (
                      <FormField
                        control={control}
                        name={`variants.${index}.cost_price`}
                        label={t("costPrice")}
                        render={({ field, control: props }) => (
                          <MoneyInput
                            {...props}
                            value={field.value}
                            onValueChange={field.onChange}
                            onBlur={field.onBlur}
                            disabled={!manage}
                          />
                        )}
                      />
                    ) : null}
                    <FormField
                      control={control}
                      name={`variants.${index}.sale_price`}
                      label={t("salePrice")}
                      required
                      render={({ field, control: props }) => (
                        <MoneyInput
                          {...props}
                          value={field.value}
                          onValueChange={field.onChange}
                          onBlur={field.onBlur}
                          disabled={!manage}
                        />
                      )}
                    />
                    {weighted ? textField(`variants.${index}.scale_plu`, t("scalePlu")) : null}
                    {!saved ? (
                      <div className="sm:col-span-2">
                        {textField(`variants.${index}.barcodes`, t("barcodesNew"))}
                      </div>
                    ) : (
                      <FormField
                        control={control}
                        name={`variants.${index}.status`}
                        label={common("status")}
                        render={({ field, control: props }) => (
                          <NativeSelect {...props} {...field} disabled={!manage}>
                            <option value="active">{status("active")}</option>
                            <option value="inactive">{status("inactive")}</option>
                          </NativeSelect>
                        )}
                      />
                    )}
                    {variable && !saved && variants.fields.length > 1 && manage ? (
                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={t("removeVariant")}
                          onClick={() => variants.remove(index)}
                        >
                          <Trash2Icon />
                          {common("remove")}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {!product ? (
              <p className="text-xs text-muted-foreground">{t("barcodesLater")}</p>
            ) : null}
          </CardContent>
        </Card>

        {save.error &&
        !(isApiError(save.error, "VALIDATION_ERROR") && Object.keys(formState.errors).length) ? (
          <ErrorAlert error={save.error} />
        ) : null}
        {saved ? <Alert>{common("saved")}</Alert> : null}
        {manage ? (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" asChild>
              <Link href="/admin/catalog/products">{common("cancel")}</Link>
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {product ? common("save") : t("createProduct")}
            </Button>
          </div>
        ) : null}
      </form>

      {product ? <ProductImage product={product} /> : null}
      {product ? <VariantExtras product={product} /> : null}
      {product ? <BranchTab product={product} /> : null}
    </FormProvider>
  );
}

function Switch({
  control,
  name,
  label,
  disabled,
}: {
  control: Control<ProductFormValues>;
  name: Path<ProductFormValues>;
  label: string;
  disabled?: boolean;
}) {
  const { field } = useController({ control, name });
  return (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox
        checked={field.value === true}
        onCheckedChange={(value) => field.onChange(value === true)}
        onBlur={field.onBlur}
        disabled={disabled}
      />
      {label}
    </label>
  );
}

function OptionInput({
  control,
  index,
  name,
  disabled,
}: {
  control: Control<ProductFormValues>;
  index: number;
  name: string;
  disabled?: boolean;
}) {
  const { field } = useController({ control, name: `variants.${index}.options` });
  const options = (field.value ?? {}) as Record<string, string>;
  const id = `variant-${index}-option-${name}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {name}
      </label>
      <Input
        id={id}
        value={options[name] ?? ""}
        disabled={disabled}
        onChange={(event) => field.onChange({ ...options, [name]: event.target.value })}
      />
    </div>
  );
}

/**
 * Data-driven variant combination matrix (PG-23, F2-13):
 * Works for any option names (e.g. Size × Colour for clothing) with zero shop-type hardcoding.
 */
function VariantMatrixBuilder({
  optionNames,
  canSeeCost,
  onGenerate,
}: {
  optionNames: string[];
  canSeeCost: boolean;
  onGenerate: (input: {
    valuesByOption: Record<string, string[]>;
    skuPrefix: string;
    costPrice: string | null;
    salePrice: string | null;
  }) => void;
}) {
  const t = useTranslations("catalog");
  const [rawValues, setRawValues] = useState<Record<string, string>>({});
  const [skuPrefix, setSkuPrefix] = useState("");
  const [costPrice, setCostPrice] = useState<string | null>(null);
  const [salePrice, setSalePrice] = useState<string | null>(null);

  const parsed = Object.fromEntries(
    optionNames.map((name) => [name, parseOptionValuesList(rawValues[name] ?? "")]),
  );
  const comboCount = optionNames.reduce((acc, name) => acc * (parsed[name]?.length ?? 0), 1);

  return (
    <div
      className="space-y-3 rounded-lg border border-border bg-secondary/30 p-3"
      data-testid="variant-matrix-builder"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Grid3x3Icon className="size-4" />
          <span>{t("matrixTitle")}</span>
        </div>
        <span className="text-xs text-muted-foreground">
          {comboCount > 0 ? t("matrixCount", { count: comboCount }) : t("matrixHint")}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {optionNames.map((name) => (
          <Field
            key={name}
            label={t("matrixOptionValues", { name })}
            description={t("matrixOptionHint")}
          >
            {(props) => (
              <Input
                {...props}
                value={rawValues[name] ?? ""}
                placeholder="S, M, L"
                onChange={(e) => setRawValues((prev) => ({ ...prev, [name]: e.target.value }))}
              />
            )}
          </Field>
        ))}

        <Field label={t("matrixSkuPrefix")}>
          {(props) => (
            <Input
              {...props}
              value={skuPrefix}
              placeholder="SHIRT"
              onChange={(e) => setSkuPrefix(e.target.value)}
            />
          )}
        </Field>

        {canSeeCost ? (
          <Field label={t("matrixDefaultCost")}>
            {(props) => <MoneyInput {...props} value={costPrice} onValueChange={setCostPrice} />}
          </Field>
        ) : null}

        <Field label={t("matrixDefaultPrice")}>
          {(props) => <MoneyInput {...props} value={salePrice} onValueChange={setSalePrice} />}
        </Field>
      </div>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={comboCount === 0}
          data-testid="generate-matrix-btn"
          onClick={() =>
            onGenerate({
              valuesByOption: parsed,
              skuPrefix,
              costPrice,
              salePrice,
            })
          }
        >
          <Grid3x3Icon className="size-4" />
          {t("matrixGenerate")}
        </Button>
      </div>
    </div>
  );
}
