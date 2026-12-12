"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { MoneyInput, QuantityInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import type { components } from "@contracts/schema";

import type { Product, Variant } from "./catalog-api";

type BranchVariant = components["schemas"]["BranchVariantOut"];
type BranchVariantIn = components["schemas"]["BranchVariantIn"];

/** One editable row: branch price (null = the product's price), minimum stock, sold here. */
export type BranchRow = { sale_price: string | null; min_stock: string | null; is_active: boolean };

/** A variant with no branch row yet uses the default price, no minimum and is sold. */
export function rowFrom(saved: BranchVariant | undefined): BranchRow {
  return saved
    ? {
        sale_price: saved.sale_price ?? null,
        min_stock: saved.min_stock,
        is_active: saved.is_active,
      }
    : { sale_price: null, min_stock: null, is_active: true };
}

const same = (a: string | null, b: string | null) =>
  a === b || (a !== null && b !== null && a !== "" && b !== "" && Number(a) === Number(b));

/**
 * The `branch_variants.put` body for what changed, limited to what the user may change
 * (price needs `product.price.update`; the rest `catalog.manage`). Null when there is nothing to send.
 */
export function branchVariantBody(
  ids: { branch_id: string; variant_id: string },
  before: BranchRow,
  after: BranchRow,
  allowed: { price: boolean; other: boolean },
): BranchVariantIn | null {
  const body: BranchVariantIn = { ...ids };
  const price = after.sale_price === "" ? null : after.sale_price;
  if (allowed.price && !same(before.sale_price, price)) body.sale_price = price;
  if (allowed.other && !same(before.min_stock ?? "0", after.min_stock ?? "0")) {
    body.min_stock = after.min_stock ?? "0";
  }
  if (allowed.other && before.is_active !== after.is_active) body.is_active = after.is_active;
  return Object.keys(body).length > 2 ? body : null;
}

/** PG-23 branch tab: per-branch price, minimum stock and "sold here" for each variant. */
export function BranchTab({ product }: { product: Product }) {
  const t = useTranslations("catalog");
  const branches = useBranches();
  const active = (branches.data ?? []).filter((b) => b.status !== "inactive");
  const [branchId, setBranchId] = useState("");
  const chosen = branchId || active[0]?.id || "";
  const rows = useQuery({
    queryKey: ["catalog", "branch-variants", chosen, product.id],
    queryFn: () =>
      call(
        api.GET("/api/v1/branch-variants", {
          params: { query: { branch_id: chosen, product_id: product.id } },
        }),
      ).then(results),
    enabled: Boolean(chosen),
  });

  return (
    <Card className="mt-6" data-testid="branch-tab">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>{t("branchTab")}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{t("branchTabHint")}</p>
        </div>
        {active.length > 1 ? (
          <div className="w-64">
            <Field label={t("branch")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={chosen}
                  onChange={(e) => setBranchId(e.target.value)}
                >
                  {active.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          </div>
        ) : null}
      </CardHeader>
      <CardContent>
        {branches.isError || rows.isError ? (
          <ErrorAlert error={branches.error ?? rows.error} onRetry={() => rows.refetch()} />
        ) : rows.isPending || !chosen ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : (
          <div className="divide-y rounded-md border">
            {product.variants.map((variant) => (
              <BranchVariantRow
                key={`${chosen}-${variant.id}`}
                branchId={chosen}
                product={product}
                variant={variant}
                saved={rows.data.find((r) => r.variant_id === variant.id)}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BranchVariantRow({
  branchId,
  product,
  variant,
  saved,
}: {
  branchId: string;
  product: Product;
  variant: Variant;
  saved: BranchVariant | undefined;
}) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const allowed = { price: can(me, "product.price.update"), other: can(me, "catalog.manage") };
  const before = rowFrom(saved);
  const [row, setRow] = useState<BranchRow>(before);
  const [done, setDone] = useState(false);
  const body = branchVariantBody(
    { branch_id: branchId, variant_id: variant.id },
    before,
    row,
    allowed,
  );
  const save = useMutation({
    mutationFn: (payload: BranchVariantIn) =>
      call(api.PUT("/api/v1/branch-variants", { body: payload })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["catalog", "branch-variants", branchId, product.id],
      });
      setDone(true);
    },
  });
  const label =
    variant.name || Object.values(variant.option_values ?? {}).join(" / ") || variant.sku;
  const update = (patch: Partial<BranchRow>) => {
    setDone(false);
    setRow({ ...row, ...patch });
  };

  return (
    <div
      className="grid gap-3 p-3 md:grid-cols-[1.5fr_1fr_1fr_auto_auto] md:items-end"
      data-testid={`branch-row-${variant.sku}`}
    >
      <div>
        <div className="font-medium">{label}</div>
        <div className="font-mono text-xs text-muted-foreground">{variant.sku}</div>
      </div>
      <Field
        label={t("branchPrice")}
        description={t("defaultPrice", { price: format.money(variant.sale_price) })}
      >
        {(props) => (
          <MoneyInput
            {...props}
            value={row.sale_price}
            disabled={!allowed.price}
            placeholder={format.money(variant.sale_price)}
            onValueChange={(sale_price) => update({ sale_price })}
          />
        )}
      </Field>
      <Field label={t("minStock", { unit: product.base_unit.code })}>
        {(props) => (
          <QuantityInput
            {...props}
            value={row.min_stock}
            disabled={!allowed.other}
            onValueChange={(min_stock) => update({ min_stock })}
          />
        )}
      </Field>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <Checkbox
          checked={row.is_active}
          disabled={!allowed.other}
          onCheckedChange={(value) => update({ is_active: value === true })}
        />
        {t("soldHere")}
      </label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!body || save.isPending}
          aria-label={`${common("save")} ${label}`}
          onClick={() => body && save.mutate(body)}
        >
          {common("save")}
        </Button>
        {done ? <span className="text-sm text-muted-foreground">{common("saved")}</span> : null}
      </div>
      {save.isError ? (
        <div className="md:col-span-5">
          <ErrorAlert error={save.error} />
        </div>
      ) : null}
    </div>
  );
}
