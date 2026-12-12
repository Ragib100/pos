import { useQuery } from "@tanstack/react-query";
import type { AttributeDefinition } from "@/components/shared/attribute-fields";
import { useTranslations } from "next-intl";

import { api, call, results } from "@/lib/api/client";
import type { DecimalMessages } from "@/lib/schemas";
import type { components } from "@contracts/schema";

export type Category = components["schemas"]["CategoryOut"];
export type Brand = components["schemas"]["BrandOut"];
export type Unit = components["schemas"]["UnitOut"];
export type TaxRate = components["schemas"]["TaxRateOut"];
export type AttributeDef = components["schemas"]["AttributeOut"];
export type Product = components["schemas"]["ProductOut"];
export type Variant = components["schemas"]["VariantOut"];
export type TaxType = components["schemas"]["TaxTypeEnum"];
export type ProductType = components["schemas"]["ProductTypeEnum"];
export type DataType = components["schemas"]["DataTypeEnum"];

/** Query keys of the catalog. `catalogKeys.all` refreshes every catalog list after a change. */
export const catalogKeys = {
  all: ["catalog"] as const,
  categories: ["catalog", "categories"] as const,
  brands: (q = "") => ["catalog", "brands", q] as const,
  units: ["catalog", "units"] as const,
  taxRates: (filters: object = {}) => ["catalog", "tax-rates", filters] as const,
  attributes: ["catalog", "attributes"] as const,
  products: (filters: object = {}) => ["catalog", "products", filters] as const,
  product: (id: string) => ["catalog", "product", id] as const,
  variants: (filters: object = {}) => ["catalog", "variants", filters] as const,
};

/** The whole category list, flat; `buildCategoryTree` nests it. */
export function useCategories() {
  return useQuery({
    queryKey: catalogKeys.categories,
    queryFn: () => call(api.GET("/api/v1/categories")).then(results),
  });
}

export function useBrands(q = "") {
  return useQuery({
    queryKey: catalogKeys.brands(q),
    queryFn: () =>
      call(api.GET("/api/v1/brands", { params: { query: { q: q || undefined } } })).then(results),
  });
}

export function useUnits() {
  return useQuery({
    queryKey: catalogKeys.units,
    queryFn: () => call(api.GET("/api/v1/units")).then(results),
  });
}

export type TaxRateFilters = { status?: "" | "active" | "inactive"; tax_type?: "" | TaxType };

export function useTaxRates(filters: TaxRateFilters = {}) {
  return useQuery({
    queryKey: catalogKeys.taxRates(filters),
    queryFn: () =>
      call(
        api.GET("/api/v1/tax-rates", {
          params: {
            query: { status: filters.status || undefined, tax_type: filters.tax_type || undefined },
          },
        }),
      ).then(results),
  });
}

export function useAttributeDefinitions() {
  return useQuery({
    queryKey: catalogKeys.attributes,
    queryFn: () => call(api.GET("/api/v1/attribute-definitions")).then(results),
  });
}

/** Messages for `decimalString` from the shared form namespace. */
export function useDecimalMessages(): DecimalMessages & { invalidOption: string } {
  const form = useTranslations("form");
  return {
    required: form("required"),
    invalidNumber: form("invalidNumber"),
    tooManyDecimals: form("tooManyDecimals"),
    negativeNotAllowed: form("negativeNotAllowed"),
    invalidOption: form("invalidOption"),
  };
}

/** Name in the interface language, falling back to English. */
export function localName(item: { name: string; name_bn?: string | null }, locale: string) {
  return locale === "bn" && item.name_bn ? item.name_bn : item.name;
}

/** Custom field definitions in the shape the shared form builder takes. */
export function asDefinitions(definitions: AttributeDef[] | undefined): AttributeDefinition[] {
  return (definitions ?? []).map((d) => ({ ...d, data_type: d.data_type as DataType }));
}

export type ProductFilters = {
  q?: string;
  category_id?: string;
  brand_id?: string;
  product_type?: ProductType;
  status?: "active" | "inactive";
  track_batches?: boolean;
  has_expiry?: boolean;
};

export function useProducts(filters: ProductFilters) {
  return useQuery({
    queryKey: catalogKeys.products(filters),
    queryFn: () => call(api.GET("/api/v1/products", { params: { query: filters } })).then(results),
    placeholderData: (previous) => previous,
  });
}

export function useProduct(id: string | null) {
  return useQuery({
    queryKey: catalogKeys.product(id ?? ""),
    queryFn: () =>
      call(api.GET("/api/v1/products/{product_id}", { params: { path: { product_id: id! } } })),
    enabled: Boolean(id),
  });
}
