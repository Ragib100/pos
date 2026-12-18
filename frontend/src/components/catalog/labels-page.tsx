"use client";

import { useQuery } from "@tanstack/react-query";
import { PrinterIcon, Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { CatalogTabs } from "@/components/catalog/catalog-tabs";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import {
  barcodeBars,
  encodeBarcodeModules,
  expandLabelSheet,
  LABEL_PRESETS,
  type LabelPresetId,
} from "@/lib/catalog/barcode-svg";
import { useNumberFormat } from "@/lib/number-format";
import { cn } from "@/lib/utils";
import type { components } from "@contracts/schema";

type VariantOut = components["schemas"]["VariantOut"];

type SelectedVariant = {
  id: string;
  sku: string;
  label: string;
  price: string;
  copies: number;
};

function variantTitle(v: VariantOut): string {
  const opts = Object.values(v.option_values ?? {})
    .filter(Boolean)
    .join(" / ");
  return opts ? `${v.sku} · ${opts}` : v.sku;
}

function BarcodeSvg({ value, format }: { value: string; format?: string | null }) {
  const encoded = useMemo(() => encodeBarcodeModules(value, format), [value, format]);
  if (!encoded) return null;
  const bars = barcodeBars(encoded.modules);
  const quiet = 6;
  const totalWidth = encoded.modules.length + quiet * 2;

  return (
    <svg
      role="img"
      aria-label={encoded.text}
      viewBox={`0 0 ${totalWidth} 40`}
      className="h-10 w-full max-w-[180px]"
      preserveAspectRatio="none"
    >
      <rect x={0} y={0} width={totalWidth} height={40} fill="#ffffff" />
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x + quiet} y={2} width={bar.width} height={36} fill="#000000" />
      ))}
    </svg>
  );
}

/** PG-25 · Barcode label designer and browser PDF print (`/admin/catalog/labels`, F2-06, D-065). */
export function LabelsPage() {
  const t = useTranslations("labels");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();

  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState<SelectedVariant[]>([]);
  const [presetId, setPresetId] = useState<LabelPresetId>("50x25");
  const [showPrice, setShowPrice] = useState(true);
  const [showSku, setShowSku] = useState(true);
  const [preferBangla, setPreferBangla] = useState(locale === "bn");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const variants = useQuery({
    queryKey: ["variants", "for-labels", debounced],
    queryFn: () =>
      call(
        api.GET("/api/v1/variants", {
          params: { query: { q: debounced || undefined, status: "active", limit: 30 } },
        }),
      ).then(results),
  });

  const selectedIds = useMemo(() => selected.map((s) => s.id), [selected]);
  const variantIdsParam = selectedIds.join(",");

  const labels = useQuery({
    queryKey: ["labels", "data", variantIdsParam],
    queryFn: () =>
      call(
        api.GET("/api/v1/labels", {
          params: { query: { variant_ids: variantIdsParam } },
        }),
      ),
    enabled: selectedIds.length > 0,
  });

  const copiesByVariant = useMemo(
    () => Object.fromEntries(selected.map((s) => [s.id, s.copies])),
    [selected],
  );
  const tiles = useMemo(
    () => expandLabelSheet(labels.data ?? [], copiesByVariant),
    [labels.data, copiesByVariant],
  );
  const preset = LABEL_PRESETS.find((p) => p.id === presetId) ?? LABEL_PRESETS[0];

  const toggleVariant = (v: VariantOut) => {
    setSelected((prev) => {
      if (prev.some((item) => item.id === v.id)) {
        return prev.filter((item) => item.id !== v.id);
      }
      return [
        ...prev,
        {
          id: v.id,
          sku: v.sku,
          label: variantTitle(v),
          price: v.sale_price,
          copies: 1,
        },
      ];
    });
  };

  const setCopies = (variantId: string, copies: number) => {
    const clamped = Math.max(1, Math.min(200, Math.floor(copies) || 1));
    setSelected((prev) =>
      prev.map((item) => (item.id === variantId ? { ...item, copies: clamped } : item)),
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <CatalogTabs />
        <PageHeader
          title={t("title")}
          description={t("subtitle")}
          actions={
            <Button
              type="button"
              disabled={tiles.length === 0}
              onClick={() => window.print()}
              data-testid="print-labels-btn"
            >
              <PrinterIcon className="size-4" />
              {t("printPdf", { count: tiles.length })}
            </Button>
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[24rem_1fr]">
        {/* Left: variant picker & sheet options */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("pickItems")}</CardTitle>
              <CardDescription>{t("pickHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                type="search"
                aria-label={t("searchVariants")}
                placeholder={t("searchPlaceholder")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              {variants.isError ? (
                <ErrorAlert error={variants.error} onRetry={() => variants.refetch()} />
              ) : null}

              <ul
                className="max-h-60 divide-y overflow-y-auto rounded-md border text-sm"
                data-testid="label-variant-list"
              >
                {(variants.data ?? []).length === 0 ? (
                  <li className="p-3 text-center text-muted-foreground">{t("noVariants")}</li>
                ) : (
                  (variants.data ?? []).map((v) => {
                    const checked = selected.some((s) => s.id === v.id);
                    return (
                      <li key={v.id}>
                        <label className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 hover:bg-muted/40">
                          <span className="flex min-w-0 items-center gap-2">
                            <Checkbox checked={checked} onCheckedChange={() => toggleVariant(v)} />
                            <span className="truncate font-mono text-xs font-medium">
                              {variantTitle(v)}
                            </span>
                          </span>
                          <span className="shrink-0 tabular text-xs text-muted-foreground">
                            {format.money(v.sale_price)}
                          </span>
                        </label>
                      </li>
                    );
                  })
                )}
              </ul>

              {selected.length > 0 ? (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{t("selectedCount", { count: selected.length })}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setSelected([])}>
                      {t("clearSelection")}
                    </Button>
                  </div>
                  <ul className="space-y-1.5" data-testid="selected-labels-list">
                    {selected.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-mono">{item.sku}</span>
                        <div className="flex items-center gap-1.5">
                          <label className="sr-only" htmlFor={`copies-${item.id}`}>
                            {t("copiesFor", { sku: item.sku })}
                          </label>
                          <Input
                            id={`copies-${item.id}`}
                            type="number"
                            min={1}
                            max={200}
                            className="h-7 w-16 text-right tabular"
                            value={String(item.copies)}
                            onChange={(e) => setCopies(item.id, Number(e.target.value))}
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={common("remove")}
                            onClick={() =>
                              setSelected((prev) => prev.filter((s) => s.id !== item.id))
                            }
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("designTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Field label={t("labelSize")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={presetId}
                    onChange={(e) => setPresetId(e.target.value as LabelPresetId)}
                  >
                    <option value="50x25">{t("preset_50x25")}</option>
                    <option value="38x25">{t("preset_38x25")}</option>
                    <option value="a4_3x8">{t("preset_a4_3x8")}</option>
                  </NativeSelect>
                )}
              </Field>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={showPrice}
                  onCheckedChange={(checked) => setShowPrice(checked === true)}
                />
                <span>{t("showPrice")}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={showSku}
                  onCheckedChange={(checked) => setShowSku(checked === true)}
                />
                <span>{t("showSku")}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={preferBangla}
                  onCheckedChange={(checked) => setPreferBangla(checked === true)}
                />
                <span>{t("preferBangla")}</span>
              </label>
            </CardContent>
          </Card>
        </div>

        {/* Right: printable label sheet preview */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t("previewTitle")}</CardTitle>
            <CardDescription>{t("previewHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            {labels.isError ? (
              <ErrorAlert error={labels.error} onRetry={() => labels.refetch()} />
            ) : selected.length === 0 ? (
              <p
                className="py-12 text-center text-sm text-muted-foreground"
                data-testid="labels-empty"
              >
                {t("emptySheet")}
              </p>
            ) : (
              <div
                className={cn("print-area print-sheet grid gap-3", preset.colsClass)}
                data-testid="label-sheet-preview"
              >
                {tiles.map(({ key, label }) => {
                  const displayName = preferBangla && label.name_bn ? label.name_bn : label.name;
                  const barcodeValue = label.barcode ?? label.sku;
                  return (
                    <div
                      key={key}
                      data-testid="label-tile"
                      className="flex flex-col items-center justify-between rounded-md border border-dashed border-border bg-white p-2.5 text-center text-black"
                    >
                      <div className="w-full truncate text-xs font-semibold">{displayName}</div>
                      {label.barcode ? (
                        <div className="my-1 flex w-full flex-col items-center">
                          <BarcodeSvg value={barcodeValue} format={label.barcode_format} />
                          <span className="font-mono text-[10px] tracking-wider">
                            {label.barcode}
                          </span>
                        </div>
                      ) : (
                        <div className="my-1.5 flex flex-col items-center gap-1">
                          <BarcodeSvg value={label.sku} format="code128" />
                          <Badge variant="warning">{t("noBarcodeFallback")}</Badge>
                        </div>
                      )}
                      <div className="flex w-full items-center justify-between gap-2 text-xs">
                        {showSku ? (
                          <span className="truncate font-mono text-[10px] text-neutral-600">
                            {label.sku}
                          </span>
                        ) : (
                          <span />
                        )}
                        {showPrice ? (
                          <span className="shrink-0 tabular font-bold">
                            {format.money(label.price)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
