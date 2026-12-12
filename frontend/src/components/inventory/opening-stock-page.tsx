"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2Icon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { MoneyInput, QuantityInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { displayName, variantLabel } from "@/lib/catalog/lookup";
import { useNumberFormat } from "@/lib/number-format";

import { BranchSelect, useCurrentBranchId } from "./branch-select";
import { stockKeys } from "./inventory-api";
import {
  hasErrors,
  newOpeningRow,
  openingBody,
  unitOptions,
  validateOpeningRow,
  type OpeningRow,
  type OpeningRowErrors,
} from "./opening-logic";
import { StockTabs } from "./stock-tabs";

/** PG-28 Opening stock (FR-I-01): pick items, enter quantity and cost, save once. */
export function OpeningStockPage() {
  const t = useTranslations("stock");
  const common = useTranslations("common");
  const form = useTranslations("form");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const current = useCurrentBranchId();
  const [branchId, setBranchId] = useState("");
  const [rows, setRows] = useState<OpeningRow[]>([]);
  const [errors, setErrors] = useState<OpeningRowErrors[] | null>(null);
  /** One key per grid: a retry after a lost answer cannot post the stock twice (D-032). */
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const messages = {
    required: form("required"),
    positive: t("mustBePositive"),
    wholeNumber: t("wholeNumber"),
    batchRequired: t("batchRequired"),
    expiryRequired: t("expiryRequired"),
  };
  const save = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/stock/opening", {
          body: openingBody(rows, branchId || current, requestId),
        }),
      ),
    onSuccess: async () => {
      setRows([]);
      setErrors(null);
      setRequestId(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: stockKeys.all });
    },
  });

  const change = (key: string, patch: Partial<OpeningRow>) => {
    save.reset();
    setRequestId(crypto.randomUUID());
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <div>
      <StockTabs />
      <PageHeader title={t("openingTitle")} description={t("openingSubtitle")} />
      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_2fr]">
        <BranchSelect value={branchId} onChange={setBranchId} />
        <div className="space-y-1.5">
          <span className="text-sm font-medium">{t("addItem")}</span>
          <ProductLookup
            onPick={({ item }) => {
              save.reset();
              setRequestId(crypto.randomUUID());
              setRows((all) =>
                all.some((r) => r.item.variant_id === item.variant_id && !item.track_batches)
                  ? all
                  : [...all, newOpeningRow(item, crypto.randomUUID())],
              );
            }}
          />
        </div>
      </div>

      {save.data ? (
        <Alert className="mb-4" data-testid="opening-done">
          {t("openingDone", {
            number: save.data.adjustment_no,
            count: save.data.movements_created,
          })}
        </Alert>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("openingEmpty")}</p>
      ) : (
        <Card>
          <CardContent className="divide-y p-0" data-testid="opening-rows">
            {rows.map((row, index) => {
              const rowErrors = errors?.[index] ?? {};
              const label = variantLabel(row.item);
              return (
                <div
                  key={row.key}
                  className="grid gap-3 p-4 md:grid-cols-6 md:items-start"
                  data-testid={`opening-${row.item.sku}`}
                >
                  <div className="md:col-span-2">
                    <div className="font-medium">
                      {displayName(row.item, locale)}
                      {label ? <span className="text-muted-foreground"> · {label}</span> : null}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">{row.item.sku}</div>
                    {row.item.stock_on_hand !== null && Number(row.item.stock_on_hand) !== 0 ? (
                      <div className="text-xs text-muted-foreground">
                        {t("alreadyInStock", {
                          quantity: format.quantity(row.item.stock_on_hand),
                          unit: row.item.unit.code,
                        })}
                      </div>
                    ) : null}
                  </div>
                  <Field label={t("quantity")} error={rowErrors.quantity} required>
                    {(props) => (
                      <div className="flex gap-2">
                        <QuantityInput
                          {...props}
                          value={row.quantity}
                          onValueChange={(quantity) => change(row.key, { quantity })}
                        />
                        {unitOptions(row.item).length > 1 ? (
                          <NativeSelect
                            aria-label={t("unit")}
                            className="w-24"
                            value={row.unit_id}
                            onChange={(e) => change(row.key, { unit_id: e.target.value })}
                          >
                            {unitOptions(row.item).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code}
                              </option>
                            ))}
                          </NativeSelect>
                        ) : (
                          <span className="self-center text-sm text-muted-foreground">
                            {row.item.unit.code}
                          </span>
                        )}
                      </div>
                    )}
                  </Field>
                  <Field label={t("unitCost")} error={rowErrors.unit_cost} required>
                    {(props) => (
                      <MoneyInput
                        {...props}
                        value={row.unit_cost}
                        onValueChange={(unit_cost) => change(row.key, { unit_cost })}
                      />
                    )}
                  </Field>
                  {row.item.track_batches || row.item.has_expiry ? (
                    <div className="grid gap-3 sm:grid-cols-2 md:col-span-1">
                      <Field
                        label={t("batch")}
                        error={rowErrors.batch_no}
                        required={row.item.track_batches}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            value={row.batch_no}
                            onChange={(e) => change(row.key, { batch_no: e.target.value })}
                          />
                        )}
                      </Field>
                      {row.item.has_expiry ? (
                        <Field label={t("expiry")} error={rowErrors.expiry_date} required>
                          {(props) => (
                            <Input
                              {...props}
                              type="date"
                              value={row.expiry_date}
                              onChange={(e) => change(row.key, { expiry_date: e.target.value })}
                            />
                          )}
                        </Field>
                      ) : null}
                    </div>
                  ) : (
                    <div className="hidden md:block" />
                  )}
                  <div className="flex md:justify-end md:pt-6">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`${common("remove")} ${row.item.sku}`}
                      onClick={() => {
                        save.reset();
                        setRows((all) => all.filter((r) => r.key !== row.key));
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {save.isError ? (
        <div className="mt-4">
          <ErrorAlert error={save.error} />
        </div>
      ) : null}
      {rows.length > 0 ? (
        <div className="mt-4 flex justify-end">
          <Button
            disabled={save.isPending}
            onClick={() => {
              const found = rows.map((row) => validateOpeningRow(row, messages));
              setErrors(found);
              if (!hasErrors(found)) save.mutate();
            }}
          >
            {t("saveOpening", { count: rows.length })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
