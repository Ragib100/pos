"use client";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, WandSparklesIcon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { MoneyInput, QuantityInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { normalizeInput } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";

import { catalogKeys, localName, useUnits, type Product, type Variant } from "./catalog-api";

/** Pack sizes, combo components and barcodes of a saved product's variants (PG-23). */
export function VariantExtras({ product }: { product: Product }) {
  const t = useTranslations("catalog");
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? "");
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
  if (!variant) return null;
  const label = (v: Variant) => v.name || Object.values(v.option_values ?? {}).join(" / ") || v.sku;

  return (
    <Card className="mt-6" data-testid="variant-extras">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("codesAndPacks")}</CardTitle>
        {product.variants.length > 1 ? (
          <div className="w-64">
            <Field label={t("variant")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={variant.id}
                  onChange={(e) => setVariantId(e.target.value)}
                >
                  {product.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {label(v)} · {v.sku}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        <Barcodes product={product} variant={variant} />
        <PackSizes product={product} variant={variant} />
        {product.product_type === "combo" ? (
          <ComboItems product={product} variant={variant} />
        ) : null}
      </CardContent>
    </Card>
  );
}

function useRefresh(product: Product) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: catalogKeys.product(product.id) }),
      queryClient.invalidateQueries({ queryKey: catalogKeys.products() }),
    ]);
}

function Barcodes({ product, variant }: { product: Product; variant: Variant }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const refresh = useRefresh(product);
  const [code, setCode] = useState("");
  const [unitId, setUnitId] = useState("");
  const unitCode = (id: string | null) =>
    id
      ? (variant.conversions.find((c) => c.unit.id === id)?.unit.code ?? "")
      : product.base_unit.code;

  const add = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/variants/{variant_id}/barcodes", {
          params: { path: { variant_id: variant.id } },
          body: { barcode: normalizeInput(code), unit_id: unitId || null },
        }),
      ),
    onSuccess: async () => {
      setCode("");
      await refresh();
    },
  });
  const generate = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/variants/{variant_id}/barcodes/generate", {
          params: { path: { variant_id: variant.id } },
        }),
      ),
    onSuccess: () => refresh(),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      call(api.DELETE("/api/v1/barcodes/{barcode_id}", { params: { path: { barcode_id: id } } })),
    onSuccess: () => refresh(),
  });

  return (
    <section aria-labelledby="barcodes-heading" className="space-y-3">
      <h3 id="barcodes-heading" className="font-semibold">
        {t("barcodes")}
      </h3>
      {variant.barcodes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noBarcodes")}</p>
      ) : (
        <ul className="divide-y rounded-md border" data-testid="barcode-list">
          {variant.barcodes.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="font-mono text-sm">{b.barcode}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {unitCode(b.unit_id)}
                {manage ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${common("delete")} ${b.barcode}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(b.id)}
                  >
                    <Trash2Icon />
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {manage ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (normalizeInput(code)) add.mutate();
          }}
        >
          <div className="min-w-48 flex-1">
            <Field label={t("newBarcode")}>
              {(props) => (
                <Input
                  {...props}
                  className="font-mono"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              )}
            </Field>
          </div>
          {variant.conversions.length > 0 ? (
            <div className="w-32">
              <Field label={t("unit")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value)}
                  >
                    <option value="">{product.base_unit.code}</option>
                    {variant.conversions.map((c) => (
                      <option key={c.id} value={c.unit.id}>
                        {c.unit.code}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
            </div>
          ) : null}
          <Button type="submit" variant="outline" disabled={add.isPending}>
            <PlusIcon />
            {common("add")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={generate.isPending}
            onClick={() => generate.mutate()}
          >
            <WandSparklesIcon />
            {t("generate")}
          </Button>
        </form>
      ) : null}
      {add.error || generate.error || remove.error ? (
        <ErrorAlert error={add.error ?? generate.error ?? remove.error} />
      ) : null}
    </section>
  );
}

function PackSizes({ product, variant }: { product: Product; variant: Variant }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const refresh = useRefresh(product);
  const units = useUnits().data ?? [];
  const used = new Set([product.base_unit.id, ...variant.conversions.map((c) => c.unit.id)]);
  const free = units.filter((u) => !used.has(u.id));
  const [draft, setDraft] = useState<{
    unit_id: string;
    factor: string | null;
    price: string | null;
  }>({
    unit_id: "",
    factor: null,
    price: null,
  });
  const add = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/variants/{variant_id}/conversions", {
          params: { path: { variant_id: variant.id } },
          body: {
            unit_id: draft.unit_id,
            factor_to_base: draft.factor ?? "",
            sale_price: draft.price,
          },
        }),
      ),
    onSuccess: async () => {
      setDraft({ unit_id: "", factor: null, price: null });
      await refresh();
    },
  });
  const [editing, setEditing] = useState<{
    id: string;
    factor: string | null;
    price: string | null;
  } | null>(null);
  const update = useMutation({
    mutationFn: () =>
      call(
        api.PATCH("/api/v1/conversions/{conversion_id}", {
          params: { path: { conversion_id: editing!.id } },
          body: {
            factor_to_base: editing!.factor ?? undefined,
            sale_price: editing!.price,
          },
        }),
      ),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      call(
        api.DELETE("/api/v1/conversions/{conversion_id}", {
          params: { path: { conversion_id: id } },
        }),
      ),
    onSuccess: () => refresh(),
  });
  const canAdd = draft.unit_id && draft.factor && Number(draft.factor) > 0;
  const canUpdate = editing && editing.factor && Number(editing.factor) > 0;

  return (
    <section aria-labelledby="packs-heading" className="space-y-3">
      <h3 id="packs-heading" className="font-semibold">
        {t("packSizes")}
      </h3>
      <p className="text-xs text-muted-foreground">
        {t("packSizesHint", { unit: product.base_unit.code })}
      </p>
      {variant.conversions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noPackSizes")}</p>
      ) : (
        <ul className="divide-y rounded-md border" data-testid="pack-list">
          {variant.conversions.map((c) => {
            const isEditing = editing?.id === c.id;
            if (isEditing && editing) {
              return (
                <li
                  key={c.id}
                  className="space-y-2 p-3 text-sm"
                  data-testid={`pack-edit-${c.unit.code}`}
                >
                  <div className="font-semibold">1 {c.unit.code}</div>
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                    <Field label={t("factor", { unit: product.base_unit.code })}>
                      {(props) => (
                        <QuantityInput
                          {...props}
                          value={editing.factor}
                          onValueChange={(factor) => setEditing({ ...editing, factor })}
                        />
                      )}
                    </Field>
                    <Field label={t("packPrice")}>
                      {(props) => (
                        <MoneyInput
                          {...props}
                          value={editing.price}
                          onValueChange={(price) => setEditing({ ...editing, price })}
                        />
                      )}
                    </Field>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={!canUpdate || update.isPending}
                        aria-label={`${common("save")} ${c.unit.code}`}
                        onClick={() => update.mutate()}
                      >
                        <CheckIcon className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={common("cancel")}
                        onClick={() => setEditing(null)}
                      >
                        <XIcon className="size-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            }
            return (
              <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">1 {c.unit.code}</span> ={" "}
                  {format.quantity(c.factor_to_base)} {product.base_unit.code}
                </span>
                <span className="flex items-center gap-1">
                  <span className="mr-1 tabular">
                    {c.sale_price ? format.money(c.sale_price) : t("pricePerBase")}
                  </span>
                  {manage ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`${common("edit")} ${c.unit.code}`}
                        onClick={() =>
                          setEditing({
                            id: c.id,
                            factor: c.factor_to_base,
                            price: c.sale_price,
                          })
                        }
                      >
                        <PencilIcon className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`${common("delete")} ${c.unit.code}`}
                        onClick={() => remove.mutate(c.id)}
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {manage && free.length > 0 ? (
        <form
          className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (canAdd) add.mutate();
          }}
        >
          <Field label={t("unit")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={draft.unit_id}
                onChange={(e) => setDraft({ ...draft, unit_id: e.target.value })}
              >
                <option value="">{t("chooseUnit")}</option>
                {free.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} · {localName(u, locale)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label={t("factor", { unit: product.base_unit.code })}>
            {(props) => (
              <QuantityInput
                {...props}
                value={draft.factor}
                onValueChange={(factor) => setDraft({ ...draft, factor })}
              />
            )}
          </Field>
          <Field label={t("packPrice")}>
            {(props) => (
              <MoneyInput
                {...props}
                value={draft.price}
                onValueChange={(price) => setDraft({ ...draft, price })}
              />
            )}
          </Field>
          <Button type="submit" variant="outline" disabled={!canAdd || add.isPending}>
            <PlusIcon />
            {common("add")}
          </Button>
        </form>
      ) : null}
      {add.error || update.error || remove.error ? (
        <ErrorAlert error={add.error ?? update.error ?? remove.error} />
      ) : null}
    </section>
  );
}

type ComboLine = { component_variant_id: string; quantity: string | null };

function ComboItems({ product, variant }: { product: Product; variant: Variant }) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const { data: me } = useMe();
  const manage = can(me, "catalog.manage");
  const refresh = useRefresh(product);
  const [lines, setLines] = useState<ComboLine[]>(variant.combo_items);
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);

  const components = useQueries({
    queries: lines.map((line) => ({
      queryKey: ["catalog", "variant", line.component_variant_id],
      queryFn: () =>
        call(
          api.GET("/api/v1/variants/{variant_id}", {
            params: { path: { variant_id: line.component_variant_id } },
          }),
        ),
      staleTime: 60_000,
    })),
  });
  const nameOf = (id: string) => {
    const found = components.find((c) => c.data?.id === id)?.data;
    return found ? `${found.name || found.sku} · ${found.sku}` : id;
  };
  const search = useQuery({
    queryKey: catalogKeys.variants({ q: q.trim(), status: "active" }),
    queryFn: () =>
      call(
        api.GET("/api/v1/variants", { params: { query: { q: q.trim(), status: "active" } } }),
      ).then(results),
    enabled: q.trim().length >= 2,
  });
  const save = useMutation({
    mutationFn: () =>
      call(
        api.PUT("/api/v1/variants/{variant_id}/combo-items", {
          params: { path: { variant_id: variant.id } },
          body: {
            items: lines.map((l) => ({
              component_variant_id: l.component_variant_id,
              quantity: l.quantity ?? "0",
            })),
          },
        }),
      ),
    onSuccess: async () => {
      setSaved(true);
      await refresh();
    },
  });
  const valid = lines.every((l) => l.quantity && Number(l.quantity) > 0);

  return (
    <section aria-labelledby="combo-heading" className="space-y-3 lg:col-span-2">
      <h3 id="combo-heading" className="font-semibold">
        {t("comboItems")}
      </h3>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noComboItems")}</p>
      ) : null}
      <ul className="space-y-2" data-testid="combo-list">
        {lines.map((line, index) => (
          <li key={line.component_variant_id} className="flex items-end gap-2">
            <span className="flex-1 text-sm">{nameOf(line.component_variant_id)}</span>
            <div className="w-32">
              <Field label={t("quantity")}>
                {(props) => (
                  <QuantityInput
                    {...props}
                    value={line.quantity}
                    disabled={!manage}
                    onValueChange={(quantity) => {
                      setSaved(false);
                      setLines(lines.map((l, i) => (i === index ? { ...l, quantity } : l)));
                    }}
                  />
                )}
              </Field>
            </div>
            {manage ? (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${common("remove")} ${nameOf(line.component_variant_id)}`}
                onClick={() => {
                  setSaved(false);
                  setLines(lines.filter((_, i) => i !== index));
                }}
              >
                <Trash2Icon />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {manage ? (
        <>
          <Field label={t("addComponent")}>
            {(props) => (
              <Input
                {...props}
                type="search"
                value={q}
                placeholder={t("searchPlaceholder")}
                onChange={(e) => setQ(e.target.value)}
              />
            )}
          </Field>
          {search.data?.length ? (
            <ul className="divide-y rounded-md border" aria-label={t("searchResults")}>
              {search.data
                .filter(
                  (v) =>
                    v.product_id !== product.id &&
                    !lines.some((l) => l.component_variant_id === v.id),
                )
                .map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setSaved(false);
                        setLines([...lines, { component_variant_id: v.id, quantity: "1" }]);
                        setQ("");
                      }}
                    >
                      {v.name || v.sku}{" "}
                      <span className="font-mono text-xs text-muted-foreground">{v.sku}</span>
                    </button>
                  </li>
                ))}
            </ul>
          ) : null}
          <div className="flex items-center gap-3">
            <Button type="button" disabled={!valid || save.isPending} onClick={() => save.mutate()}>
              {t("saveComponents")}
            </Button>
            {saved ? (
              <span className="text-sm text-muted-foreground">{common("saved")}</span>
            ) : null}
          </div>
        </>
      ) : null}
      {save.error ? <ErrorAlert error={save.error} /> : null}
      {!valid ? <Alert variant="destructive">{t("quantityPositive")}</Alert> : null}
    </section>
  );
}
