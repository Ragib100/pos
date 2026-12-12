"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DownloadIcon, PlusIcon, ScanBarcodeIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { StatusBadge } from "@/components/platform/shop-status-badge";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { normalizeInput } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { mergeQuery, useUrlFilters } from "@/lib/use-url-filters";

import {
  catalogKeys,
  localName,
  useBrands,
  useCategories,
  useProducts,
  type Product,
  type ProductFilters,
  type ProductType,
} from "./catalog-api";
import { CatalogTabs } from "./catalog-tabs";
import { buildCategoryTree } from "./category-tree";
import { RowActions, useDeleteConfirm } from "./resource-kit";

const FILTERS = [
  "q",
  "category_id",
  "brand_id",
  "product_type",
  "status",
  "track_batches",
  "has_expiry",
] as const;
const PRODUCT_TYPES: ProductType[] = ["simple", "variable", "combo", "service"];

/** URL filters as `products.list` query parameters (yes/no filters become booleans). */
export function productQuery(filters: Record<(typeof FILTERS)[number], string>): ProductFilters {
  const flag = (value: string) => (value === "yes" ? true : value === "no" ? false : undefined);
  return {
    q: filters.q.trim() || undefined,
    category_id: filters.category_id || undefined,
    brand_id: filters.brand_id || undefined,
    product_type: (filters.product_type || undefined) as ProductType | undefined,
    status: (filters.status || undefined) as ProductFilters["status"],
    track_batches: flag(filters.track_batches),
    has_expiry: flag(filters.has_expiry),
  };
}

/** Price shown in the list: the one price, or "lowest – highest" across variants. */
export function priceRange(product: Product): [string, string] | null {
  const prices = product.variants.filter((v) => v.status !== "inactive").map((v) => v.sale_price);
  if (prices.length === 0) return null;
  const sorted = [...prices].sort((a, b) => Number(a) - Number(b));
  return [sorted[0], sorted[sorted.length - 1]];
}

/** PG-22 Products (FR-PR-01, 02, 04): filters in the URL, scan to open, export, deactivate. */
export function ProductsPage() {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const status = useTranslations("status");
  const locale = useLocale();
  const format = useNumberFormat();
  const router = useRouter();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const [search, setSearch] = useState(filters.q);
  const query = productQuery(filters);
  const products = useProducts(query);
  const categories = useCategories();
  const brands = useBrands();
  const categoryName = new Map((categories.data ?? []).map((c) => [c.id, localName(c, locale)]));

  // Search after a short pause in typing.
  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => setFilters({ q: search }), 300);
    return () => clearTimeout(timer);
  }, [search, filters.q, setFilters]);

  const remove = useDeleteConfirm<Product>({
    hint: t("deactivateHint"),
    nameOf: (p) => p.name,
    remove: (p) =>
      call(api.DELETE("/api/v1/products/{product_id}", { params: { path: { product_id: p.id } } })),
  });

  const columns: DataTableColumn<Product>[] = [
    {
      id: "name",
      header: common("name"),
      cell: (p) => (
        <Link
          href={`/admin/catalog/products/${p.id}`}
          className="font-medium hover:underline"
          onClick={(event) => event.stopPropagation()}
        >
          {localName(p, locale)}
        </Link>
      ),
    },
    {
      id: "sku",
      header: t("sku"),
      cell: (p) =>
        p.variants.length > 1 ? (
          <span className="text-muted-foreground">
            {t("variantCount", { count: p.variants.length })}
          </span>
        ) : (
          <span className="font-mono text-xs">{p.variants[0]?.sku}</span>
        ),
    },
    {
      id: "category",
      header: t("category"),
      cell: (p) => (p.category_id ? (categoryName.get(p.category_id) ?? "") : ""),
    },
    {
      id: "price",
      header: t("price"),
      align: "right",
      cell: (p) => {
        const range = priceRange(p);
        if (!range) return "";
        return range[0] === range[1] || Number(range[0]) === Number(range[1])
          ? format.money(range[0])
          : `${format.money(range[0])} – ${format.money(range[1])}`;
      },
    },
    { id: "status", header: common("status"), cell: (p) => <StatusBadge status={p.status} /> },
    {
      id: "actions",
      header: <span className="sr-only">{common("actions")}</span>,
      align: "right",
      cell: (p) =>
        manage && p.status !== "inactive" ? (
          <RowActions label={p.name} onDelete={() => remove.ask(p)} />
        ) : null,
    },
  ];

  const exportHref = (fileFormat: "csv" | "xlsx") => {
    const params = Object.fromEntries(
      Object.entries(query).map(([key, value]) => [
        key,
        value === undefined ? null : String(value),
      ]),
    );
    return `/api/v1/products/export${mergeQuery("", { format: fileFormat, ...params })}`;
  };

  const yesNo = (key: "track_batches" | "has_expiry", label: string) => (
    <Field label={label}>
      {(props) => (
        <NativeSelect
          {...props}
          value={filters[key]}
          onChange={(e) => setFilters({ [key]: e.target.value })}
        >
          <option value="">{common("all")}</option>
          <option value="yes">{common("yes")}</option>
          <option value="no">{common("no")}</option>
        </NativeSelect>
      )}
    </Field>
  );

  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("productsTitle")}
        description={t("productsSubtitle")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href={exportHref("csv")} download>
                <DownloadIcon />
                {t("exportCsv")}
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href={exportHref("xlsx")} download>
                <DownloadIcon />
                {t("exportExcel")}
              </a>
            </Button>
            {manage ? (
              <>
                <Button variant="outline" asChild>
                  <Link href="/admin/catalog/import">
                    <UploadIcon />
                    {t("import")}
                  </Link>
                </Button>
                <Button asChild>
                  <Link href="/admin/catalog/products/new">
                    <PlusIcon />
                    {t("newProduct")}
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <BarcodeOpen onOpen={(productId) => router.push(`/admin/catalog/products/${productId}`)} />

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={common("search")}>
          {(props) => (
            <Input
              {...props}
              type="search"
              value={search}
              placeholder={t("searchPlaceholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("category")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.category_id}
              onChange={(e) => setFilters({ category_id: e.target.value })}
            >
              <option value="">{common("all")}</option>
              {buildCategoryTree(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {" ".repeat(c.depth * 3)}
                  {localName(c, locale)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t("brand")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.brand_id}
              onChange={(e) => setFilters({ brand_id: e.target.value })}
            >
              <option value="">{common("all")}</option>
              {(brands.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t("productType")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.product_type}
              onChange={(e) => setFilters({ product_type: e.target.value })}
            >
              <option value="">{common("all")}</option>
              {PRODUCT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`productType_${type}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value })}
            >
              <option value="">{common("all")}</option>
              <option value="active">{status("active")}</option>
              <option value="inactive">{status("inactive")}</option>
            </NativeSelect>
          )}
        </Field>
        {yesNo("track_batches", t("trackBatches"))}
        {yesNo("has_expiry", t("hasExpiry"))}
      </div>

      {products.isError ? (
        <ErrorAlert error={products.error} onRetry={() => products.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={products.data ?? []}
          getRowId={(p) => p.id}
          isLoading={products.isPending}
          onRowClick={(p) => router.push(`/admin/catalog/products/${p.id}`)}
          emptyText={t("noProducts")}
          caption={t("productsTitle")}
        />
      )}
      {remove.dialog}
    </div>
  );
}

/** Scan or type a barcode and press Enter to open that product (PG-22, `variants.list` with `barcode`). */
function BarcodeOpen({ onOpen }: { onOpen: (productId: string) => void }) {
  const t = useTranslations("catalog");
  const [code, setCode] = useState("");
  const [missing, setMissing] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const find = useMutation({
    mutationFn: (barcode: string) =>
      queryClient.fetchQuery({
        queryKey: catalogKeys.variants({ barcode }),
        queryFn: () =>
          call(api.GET("/api/v1/variants", { params: { query: { barcode } } })).then(results),
        staleTime: 0,
      }),
    onSuccess: (variants, barcode) => {
      if (variants[0]) onOpen(variants[0].product_id);
      else setMissing(barcode);
    },
  });
  return (
    <div className="mb-4 max-w-md">
      <Field label={t("openByBarcode")}>
        {(props) => (
          <div className="relative">
            <ScanBarcodeIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              {...props}
              className="pl-9 font-mono"
              value={code}
              autoComplete="off"
              placeholder={t("openByBarcodeHint")}
              onChange={(e) => {
                setCode(e.target.value);
                setMissing(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                const barcode = normalizeInput(code);
                if (barcode) find.mutate(barcode);
              }}
            />
          </div>
        )}
      </Field>
      {missing ? (
        <Alert variant="destructive" className="mt-2">
          {t("barcodeNotFound", { code: missing })}
        </Alert>
      ) : null}
      {find.isError ? (
        <div className="mt-2">
          <ErrorAlert error={find.error} />
        </div>
      ) : null}
    </div>
  );
}
