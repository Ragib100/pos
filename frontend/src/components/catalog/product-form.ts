import { z } from "zod";

import type { AttributeValues } from "@/components/shared/attribute-fields";
import {
  buildAttributesSchema,
  type AttributeDefinition,
} from "@/components/shared/attribute-fields";
import type { ModuleKey } from "@/lib/modules";
import { decimalString, type DecimalMessages } from "@/lib/schemas";
import type { components } from "@contracts/schema";

import type { Product, ProductType, Variant } from "./catalog-api";

type ProductCreate = components["schemas"]["ProductCreate"];
type ProductPatch = components["schemas"]["PatchedProductUpdate"];
type VariantIn = components["schemas"]["VariantIn"];
type VariantPatch = components["schemas"]["PatchedVariantUpdate"];

export type VariantRow = {
  /** Server id; null for a row not saved yet. (Not `id`: useFieldArray uses that key.) */
  variant_id: string | null;
  sku: string;
  name: string;
  /** Option value per option name, for variable products. */
  options: Record<string, string>;
  cost_price: string | null;
  sale_price: string | null;
  scale_plu: string;
  /** New rows only: barcodes to create with the variant, separated by spaces, commas or lines. */
  barcodes: string;
  status: "active" | "inactive";
};

export type ProductFormValues = {
  name: string;
  name_bn: string;
  description: string;
  category_id: string;
  brand_id: string;
  base_unit_id: string;
  tax_rate_id: string;
  product_type: ProductType;
  status: "active" | "inactive";
  is_weighted: boolean;
  track_stock: boolean;
  track_batches: boolean;
  has_expiry: boolean;
  allow_negative_stock: boolean;
  attributes: AttributeValues;
  /** Variable products: option names such as "Size, Colour". */
  option_names: string;
  variants: VariantRow[];
};

export type ProductFormMessages = DecimalMessages & {
  invalidOption: string;
  duplicateSku: string;
  oneVariant: string;
  scalePlu: string;
  barcode: string;
  optionNames: string;
};

/** Product types a shop may create: variants and combos are modules (PAGES.md section 18). */
export function allowedProductTypes(modules: ModuleKey[]): ProductType[] {
  const types: ProductType[] = ["simple"];
  if (modules.includes("variants")) types.push("variable");
  if (modules.includes("combos")) types.push("combo");
  types.push("service");
  return types;
}

/** Splits "Size, Colour" into option names, without blanks or repeats (case-insensitive). */
export function parseOptionNames(text: string): string[] {
  const seen = new Map<string, string>();
  for (const part of text.split(",")) {
    const name = part.trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()];
}

/** Splits comma- or newline-separated option values (e.g. "S, M, L") without repeats. */
export function parseOptionValuesList(text: string): string[] {
  const seen = new Map<string, string>();
  for (const part of text.split(/[,\n]/)) {
    const val = part.trim();
    if (val && !seen.has(val.toLowerCase())) seen.set(val.toLowerCase(), val);
  }
  return [...seen.values()];
}

/** Uppercase alphanumeric SKU token from an option value or product prefix. */
export function skuToken(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 12);
}

function optionSignature(optionNames: readonly string[], options: Record<string, string>): string {
  return optionNames.map((name) => (options[name] ?? "").trim().toLowerCase()).join("|");
}

function isBlankVariantRow(row: VariantRow): boolean {
  const hasOptions = Object.values(row.options ?? {}).some((v) => Boolean(v?.trim()));
  return (
    row.variant_id === null &&
    !row.sku.trim() &&
    !row.name.trim() &&
    !row.sale_price &&
    !row.cost_price &&
    !hasOptions
  );
}

/**
 * Generates a Cartesian-product variant matrix (e.g. Size × Colour for clothing, or any custom
 * option dimensions — D-007, PG-23). Preserves existing saved or filled rows and appends only
 * combinations not yet present.
 */
export function generateVariantMatrix(input: {
  optionNames: readonly string[];
  valuesByOption: Record<string, readonly string[]>;
  skuPrefix?: string;
  costPrice?: string | null;
  salePrice?: string | null;
  existingRows: readonly VariantRow[];
}): VariantRow[] {
  const names = input.optionNames.filter((n) => n.trim().length > 0);
  if (names.length === 0) return [...input.existingRows];

  const lists = names.map((name) =>
    (input.valuesByOption[name] ?? []).map((v) => v.trim()).filter(Boolean),
  );
  if (lists.some((list) => list.length === 0)) return [...input.existingRows];

  let combos: string[][] = [[]];
  for (const list of lists) {
    const next: string[][] = [];
    for (const acc of combos) {
      for (const value of list) {
        next.push([...acc, value]);
      }
    }
    combos = next;
  }

  const baseRows =
    input.existingRows.length === 1 && isBlankVariantRow(input.existingRows[0])
      ? []
      : [...input.existingRows];
  const seenSignatures = new Set(baseRows.map((row) => optionSignature(names, row.options)));
  const seenSkus = new Set(baseRows.map((row) => row.sku.trim().toLowerCase()).filter(Boolean));
  const prefix = skuToken(input.skuPrefix ?? "");

  const appended: VariantRow[] = [];
  for (const values of combos) {
    const options: Record<string, string> = {};
    names.forEach((name, index) => {
      options[name] = values[index];
    });
    const sig = optionSignature(names, options);
    if (seenSignatures.has(sig)) continue;
    seenSignatures.add(sig);

    const tokens = values.map(skuToken).filter(Boolean);
    const rawSku = [prefix, ...tokens].filter(Boolean).join("-");
    let sku = rawSku;
    let suffix = 2;
    while (sku && seenSkus.has(sku.toLowerCase())) {
      sku = `${rawSku}-${suffix++}`;
    }
    if (sku) seenSkus.add(sku.toLowerCase());

    appended.push({
      ...emptyVariantRow(),
      sku,
      name: values.join(" / "),
      options,
      cost_price: input.costPrice ?? null,
      sale_price: input.salePrice ?? null,
    });
  }

  return [...baseRows, ...appended];
}

/** Option names used by existing variants, in first-seen order. */
export function optionNamesOf(variants: Pick<Variant, "option_values">[]): string[] {
  const names: string[] = [];
  for (const variant of variants) {
    for (const key of Object.keys(variant.option_values ?? {})) {
      if (!names.includes(key)) names.push(key);
    }
  }
  return names;
}

/** Barcodes typed into one box: split on spaces, commas and new lines; repeats dropped. */
export function parseBarcodes(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}

export function emptyVariantRow(): VariantRow {
  return {
    variant_id: null,
    sku: "",
    name: "",
    options: {},
    cost_price: null,
    sale_price: null,
    scale_plu: "",
    barcodes: "",
    status: "active",
  };
}

export function variantToRow(variant: Variant): VariantRow {
  return {
    variant_id: variant.id,
    sku: variant.sku,
    name: variant.name,
    options: { ...(variant.option_values as Record<string, string>) },
    cost_price: variant.cost_price,
    sale_price: variant.sale_price,
    scale_plu: variant.scale_plu ?? "",
    barcodes: "",
    status: variant.status === "inactive" ? "inactive" : "active",
  };
}

/** Form values for a new product (defaults) or an existing one. */
export function toFormValues(
  product: Product | null,
  definitions: AttributeDefinition[],
  defaults: { base_unit_id?: string; tax_rate_id?: string } = {},
): ProductFormValues {
  const attributes: AttributeValues = {};
  for (const definition of definitions) {
    const value = product?.attributes?.[definition.key];
    if (definition.data_type === "bool") attributes[definition.key] = value === true;
    else attributes[definition.key] = value === undefined || value === null ? null : String(value);
  }
  return {
    name: product?.name ?? "",
    name_bn: product?.name_bn ?? "",
    description: product?.description ?? "",
    category_id: product?.category_id ?? "",
    brand_id: product?.brand_id ?? "",
    base_unit_id: product?.base_unit.id ?? defaults.base_unit_id ?? "",
    tax_rate_id: product?.tax_rate_id ?? defaults.tax_rate_id ?? "",
    product_type: (product?.product_type as ProductType) ?? "simple",
    status: product?.status === "inactive" ? "inactive" : "active",
    is_weighted: product?.is_weighted ?? false,
    track_stock: product?.track_stock ?? true,
    track_batches: product?.track_batches ?? false,
    has_expiry: product?.has_expiry ?? false,
    allow_negative_stock: product?.allow_negative_stock ?? false,
    attributes,
    option_names: optionNamesOf(product?.variants ?? []).join(", "),
    variants: product?.variants.length ? product.variants.map(variantToRow) : [emptyVariantRow()],
  };
}

/** zod schema for the product form; checks match the server's (D-085, D-046). */
export function buildProductSchema(
  messages: ProductFormMessages,
  definitions: AttributeDefinition[],
) {
  const money = (required: boolean) => decimalString(messages, { places: 2, required });
  const variant = z.object({
    variant_id: z.string().nullable(),
    sku: z.string().trim().min(1, messages.required).max(64),
    name: z.string().trim().max(255),
    options: z.record(z.string(), z.string()),
    cost_price: money(false),
    sale_price: money(true),
    scale_plu: z
      .string()
      .trim()
      .refine((value) => value === "" || /^\d{1,7}$/.test(value), messages.scalePlu),
    barcodes: z
      .string()
      .refine((value) => parseBarcodes(value).every((code) => code.length <= 64), messages.barcode),
    status: z.enum(["active", "inactive"]),
  });
  return z
    .object({
      name: z.string().trim().min(1, messages.required).max(255),
      name_bn: z.string().trim().max(255),
      description: z.string(),
      category_id: z.string(),
      brand_id: z.string(),
      base_unit_id: z.string().min(1, messages.required),
      tax_rate_id: z.string(),
      product_type: z.enum(["simple", "variable", "combo", "service"]),
      status: z.enum(["active", "inactive"]),
      is_weighted: z.boolean(),
      track_stock: z.boolean(),
      track_batches: z.boolean(),
      has_expiry: z.boolean(),
      allow_negative_stock: z.boolean(),
      attributes: buildAttributesSchema(definitions, messages),
      option_names: z.string(),
      variants: z.array(variant).min(1, messages.oneVariant),
    })
    .superRefine((values, ctx) => {
      if (values.product_type !== "variable" && values.variants.length !== 1) {
        ctx.addIssue({ code: "custom", path: ["variants"], message: messages.oneVariant });
      }
      if (
        values.product_type === "variable" &&
        parseOptionNames(values.option_names).length === 0
      ) {
        ctx.addIssue({ code: "custom", path: ["option_names"], message: messages.optionNames });
      }
      const seen = new Map<string, number>();
      values.variants.forEach((row, index) => {
        const sku = row.sku.trim().toLowerCase();
        if (!sku) return;
        if (seen.has(sku)) {
          ctx.addIssue({
            code: "custom",
            path: ["variants", index, "sku"],
            message: messages.duplicateSku,
          });
        }
        seen.set(sku, index);
      });
    });
}

/** Custom field values as the server keeps them (D-085): empty values left out. */
export function attributesBody(values: AttributeValues, definitions: AttributeDefinition[]) {
  const body: Record<string, string | boolean> = {};
  for (const definition of definitions) {
    const value = values[definition.key];
    if (definition.data_type === "bool") body[definition.key] = value === true;
    else if (typeof value === "string" && value.trim() !== "") body[definition.key] = value.trim();
  }
  return body;
}

function optionValuesBody(row: VariantRow, optionNames: string[]) {
  const values: Record<string, string> = {};
  for (const name of optionNames) {
    const value = row.options[name]?.trim();
    if (value) values[name] = value;
  }
  return values;
}

/** "M / Red" from the row's options, used as the variant name when none is typed. */
export function defaultVariantName(row: VariantRow, optionNames: string[]) {
  return Object.values(optionValuesBody(row, optionNames)).join(" / ");
}

export function variantBody(
  row: VariantRow,
  values: Pick<ProductFormValues, "product_type" | "is_weighted" | "option_names">,
  canSeeCost: boolean,
): VariantIn {
  const optionNames =
    values.product_type === "variable" ? parseOptionNames(values.option_names) : [];
  const body: VariantIn = {
    sku: row.sku.trim(),
    name: row.name.trim() || defaultVariantName(row, optionNames),
    option_values: optionValuesBody(row, optionNames),
    sale_price: row.sale_price ?? "0",
    scale_plu: values.is_weighted && row.scale_plu.trim() ? row.scale_plu.trim() : null,
    barcodes: parseBarcodes(row.barcodes),
  };
  if (canSeeCost && row.cost_price !== null) body.cost_price = row.cost_price;
  return body;
}

function basics(values: ProductFormValues, definitions: AttributeDefinition[]) {
  const modules = {
    is_weighted: values.is_weighted,
    track_stock: values.track_stock,
    track_batches: values.track_batches,
    has_expiry: values.has_expiry,
    allow_negative_stock: values.allow_negative_stock,
  };
  return {
    name: values.name.trim(),
    name_bn: values.name_bn.trim(),
    description: values.description,
    category_id: values.category_id || null,
    brand_id: values.brand_id || null,
    tax_rate_id: values.tax_rate_id || null,
    base_unit_id: values.base_unit_id,
    status: values.status,
    ...modules,
    attributes: attributesBody(values.attributes, definitions),
  };
}

export function toCreateBody(
  values: ProductFormValues,
  definitions: AttributeDefinition[],
  canSeeCost: boolean,
): ProductCreate {
  return {
    ...basics(values, definitions),
    product_type: values.product_type,
    variants: values.variants.map((row) => variantBody(row, values, canSeeCost)),
  };
}

/** The product's own fields for `products.update`; its type never changes (D-085). */
export function toProductPatch(
  values: ProductFormValues,
  definitions: AttributeDefinition[],
): ProductPatch {
  return basics(values, definitions);
}

/** Changed fields of a saved variant, or null when nothing changed. */
export function variantPatch(
  original: Variant,
  row: VariantRow,
  values: Pick<ProductFormValues, "product_type" | "is_weighted" | "option_names">,
  canSeeCost: boolean,
): VariantPatch | null {
  const next = variantBody(row, values, canSeeCost);
  const patch: VariantPatch = {};
  if (next.sku !== original.sku) patch.sku = next.sku;
  if ((next.name ?? "") !== original.name) patch.name = next.name;
  if (JSON.stringify(next.option_values) !== JSON.stringify(original.option_values ?? {})) {
    patch.option_values = next.option_values;
  }
  if (Number(next.sale_price) !== Number(original.sale_price)) patch.sale_price = next.sale_price;
  if (
    canSeeCost &&
    next.cost_price !== undefined &&
    Number(next.cost_price) !== Number(original.cost_price ?? NaN)
  ) {
    patch.cost_price = next.cost_price;
  }
  if ((next.scale_plu ?? null) !== (original.scale_plu ?? null)) patch.scale_plu = next.scale_plu;
  if (row.status !== original.status) patch.status = row.status;
  return Object.keys(patch).length ? patch : null;
}
