"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCircle2Icon, PackagePlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import type { PickedVariant } from "@/lib/catalog/lookup";
import { QUANTITY_PLACES } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useNumberFormat } from "@/lib/number-format";
import {
  grLineFromPicked,
  grLinesFromPO,
  grLineTotal,
  grTotals,
  isReceivablePO,
  purchasingKeys,
  toGRCreateBody,
  validateGRLines,
  type GRLineDraft,
  type GROut,
} from "@/lib/purchasing/goods-receipt";
import { useMe } from "@/lib/session/me";

/**
 * PG-63 · Receive stock at the counter (`/pos/receive`, F1-10):
 * Quick terminal goods receipt for stock keepers: pick supplier and optional open PO,
 * scan or search items, enter received qty, unit, cost, batch & expiry, and post idempotently.
 */
export function CounterReceivePage() {
  const t = useTranslations("counterReceive");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const batchModuleOn = me?.context?.shop.enabled_modules?.batch_expiry === true;

  const [supplierId, setSupplierId] = useState("");
  const [poId, setPoId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [lines, setLines] = useState<GRLineDraft[]>([]);
  const [nextSeq, setNextSeq] = useState(1);
  const [clientRequestId, setClientRequestId] = useState(() => newClientRequestId());
  const [tried, setTried] = useState(false);
  const [postedReceipt, setPostedReceipt] = useState<GROut | null>(null);

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const posQuery = useQuery({
    queryKey: purchasingKeys.poList({ supplier_id: supplierId, open: "true" }),
    queryFn: () =>
      call(
        api.GET("/api/v1/purchase-orders", {
          params: { query: { supplier_id: supplierId } },
        }),
      ),
    enabled: Boolean(supplierId),
  });

  const openPOs = useMemo(
    () => (posQuery.data?.results ?? []).filter(isReceivablePO),
    [posQuery.data],
  );

  const loadPO = useMutation({
    mutationFn: (orderId: string) =>
      call(
        api.GET("/api/v1/purchase-orders/{order_id}", {
          params: { path: { order_id: orderId } },
        }),
      ),
    onSuccess: (po) => {
      setLines(grLinesFromPO(po));
      setTried(false);
    },
  });

  const postReceipt = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/goods-receipts", {
          body: toGRCreateBody({
            clientRequestId,
            supplierId,
            purchaseOrderId: poId || null,
            supplierInvoiceNo: invoiceNo,
            lines,
          }),
        }),
      ),
    onSuccess: async (receipt) => {
      setPostedReceipt(receipt);
      setClientRequestId(newClientRequestId());
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasingKeys.receipts }),
        queryClient.invalidateQueries({ queryKey: purchasingKeys.pos }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
      ]);
    },
  });

  const validation = useMemo(() => validateGRLines(lines), [lines]);
  const totals = useMemo(() => grTotals(lines), [lines]);

  const handlePick = (picked: PickedVariant) => {
    setLines((prev) => [...prev, grLineFromPicked(picked, nextSeq)]);
    setNextSeq((n) => n + 1);
    postReceipt.reset();
  };

  const updateLine = (lineId: string, patch: Partial<GRLineDraft>) => {
    setLines((prev) => prev.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));
    postReceipt.reset();
  };

  const removeLine = (lineId: string) => {
    setLines((prev) => prev.filter((l) => l.lineId !== lineId));
    postReceipt.reset();
  };

  const resetForm = () => {
    setPostedReceipt(null);
    setSupplierId("");
    setPoId("");
    setInvoiceNo("");
    setLines([]);
    setTried(false);
    setClientRequestId(newClientRequestId());
    postReceipt.reset();
  };

  const submit = () => {
    setTried(true);
    if (!supplierId || !validation.valid || postReceipt.isPending) return;
    postReceipt.mutate();
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/pos">
            <ArrowLeftIcon className="size-4" />
            {t("backToPos")}
          </Link>
        </Button>
      </div>

      {postedReceipt ? (
        <Card data-testid="gr-completed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-success-text">
              <CheckCircle2Icon className="size-5" />
              {t("postedTitle")}
            </CardTitle>
            <CardDescription>
              {t("postedSubtitle", {
                receiptNo: postedReceipt.receipt_no,
                supplier: postedReceipt.supplier.name,
              })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">{t("receiptNo")}</dt>
                <dd className="font-mono text-base font-bold">{postedReceipt.receipt_no}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("itemsReceived")}</dt>
                <dd className="tabular text-base font-bold">
                  {format.number(postedReceipt.items.length, 0)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("total")}</dt>
                <dd className="tabular text-base font-bold">{format.money(postedReceipt.total)}</dd>
              </div>
            </dl>
            <Button type="button" size="touch" onClick={resetForm}>
              <PackagePlusIcon className="size-4" />
              {t("receiveAnother")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("sourceTitle")}</CardTitle>
              <CardDescription>{t("sourceHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {suppliersQuery.isError ? (
                <ErrorAlert error={suppliersQuery.error} onRetry={() => suppliersQuery.refetch()} />
              ) : null}

              <div className="grid gap-3 sm:grid-cols-3">
                <Field
                  label={t("supplier")}
                  required
                  error={tried && !supplierId ? formT("required") : undefined}
                >
                  {(props) => (
                    <NativeSelect
                      {...props}
                      value={supplierId}
                      onChange={(e) => {
                        setSupplierId(e.target.value);
                        setPoId("");
                        setLines([]);
                        postReceipt.reset();
                      }}
                    >
                      <option value="">{t("chooseSupplier")}</option>
                      {(suppliersQuery.data?.results ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>

                <Field label={t("purchaseOrder")}>
                  {(props) => (
                    <NativeSelect
                      {...props}
                      disabled={!supplierId || posQuery.isPending}
                      value={poId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setPoId(nextId);
                        postReceipt.reset();
                        if (nextId) {
                          loadPO.mutate(nextId);
                        } else {
                          setLines([]);
                        }
                      }}
                    >
                      <option value="">{t("directReceipt")}</option>
                      {openPOs.map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.po_no} ({format.money(po.total)})
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>

                <Field label={t("invoiceNo")}>
                  {(props) => (
                    <Input
                      {...props}
                      maxLength={80}
                      placeholder={t("invoiceNoPlaceholder")}
                      value={invoiceNo}
                      onChange={(e) => setInvoiceNo(e.target.value)}
                    />
                  )}
                </Field>
              </div>

              {loadPO.isError ? <ErrorAlert error={loadPO.error} /> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("linesTitle")}</CardTitle>
              <CardDescription>{t("linesHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ProductLookup onPick={handlePick} size="touch" />

              {lines.length === 0 ? (
                <p
                  className="py-6 text-center text-sm text-muted-foreground"
                  data-testid="gr-empty"
                >
                  {t("emptyLines")}
                </p>
              ) : (
                <div className="divide-y rounded-lg border" data-testid="gr-lines">
                  {lines.map((line, index) => {
                    const issues = validation.lineIssues[line.lineId] ?? [];
                    const showBatchFields = batchModuleOn || line.trackBatches || line.hasExpiry;
                    return (
                      <div
                        key={line.lineId}
                        className="space-y-3 p-3"
                        data-testid={`gr-line-${index}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">{line.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.sku}
                              </span>
                              {line.qtyOrdered ? (
                                <Badge>
                                  {t("orderedInfo", {
                                    ordered: format.quantity(line.qtyOrdered),
                                    received: format.quantity(line.qtyAlreadyReceived ?? "0"),
                                  })}
                                </Badge>
                              ) : null}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="tabular text-sm font-bold">
                              {format.money(grLineTotal(line.quantity, line.unitCost))}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={common("remove")}
                              onClick={() => removeLine(line.lineId)}
                            >
                              <Trash2Icon className="size-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field
                            label={t("quantity")}
                            required
                            error={
                              tried && issues.includes("qty_positive")
                                ? t("qtyPositive")
                                : undefined
                            }
                          >
                            {(props) => (
                              <DecimalInput
                                {...props}
                                places={QUANTITY_PLACES}
                                value={line.quantity || null}
                                onValueChange={(v) =>
                                  updateLine(line.lineId, { quantity: v ?? "" })
                                }
                              />
                            )}
                          </Field>

                          <Field label={t("unit")}>
                            {(props) =>
                              line.units.length > 1 ? (
                                <NativeSelect
                                  {...props}
                                  value={line.unitId}
                                  onChange={(e) => {
                                    const chosen = line.units.find((u) => u.id === e.target.value);
                                    if (chosen) {
                                      updateLine(line.lineId, {
                                        unitId: chosen.id,
                                        unitCode: chosen.code,
                                      });
                                    }
                                  }}
                                >
                                  {line.units.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.code}
                                    </option>
                                  ))}
                                </NativeSelect>
                              ) : (
                                <Input {...props} disabled value={line.unitCode} />
                              )
                            }
                          </Field>

                          <Field
                            label={t("unitCost")}
                            required
                            error={
                              tried && issues.includes("cost_invalid")
                                ? t("costRequired")
                                : undefined
                            }
                          >
                            {(props) => (
                              <MoneyInput
                                {...props}
                                value={line.unitCost || null}
                                onValueChange={(v) =>
                                  updateLine(line.lineId, { unitCost: v ?? "" })
                                }
                              />
                            )}
                          </Field>
                        </div>

                        {showBatchFields ? (
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field
                              label={t("batchNo")}
                              required={line.trackBatches}
                              error={
                                tried && issues.includes("batch_required")
                                  ? formT("required")
                                  : undefined
                              }
                            >
                              {(props) => (
                                <Input
                                  {...props}
                                  maxLength={60}
                                  value={line.batchNo}
                                  onChange={(e) =>
                                    updateLine(line.lineId, { batchNo: e.target.value })
                                  }
                                />
                              )}
                            </Field>
                            <Field
                              label={t("expiryDate")}
                              required={line.hasExpiry}
                              error={
                                tried && issues.includes("expiry_required")
                                  ? formT("required")
                                  : undefined
                              }
                            >
                              {(props) => (
                                <Input
                                  {...props}
                                  type="date"
                                  value={line.expiryDate}
                                  onChange={(e) =>
                                    updateLine(line.lineId, { expiryDate: e.target.value })
                                  }
                                />
                              )}
                            </Field>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}

              {tried && lines.length === 0 ? (
                <Alert variant="destructive">{t("addAtLeastOneLine")}</Alert>
              ) : null}

              {postReceipt.isError ? <ErrorAlert error={postReceipt.error} /> : null}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
                <div>
                  <p className="text-xs text-muted-foreground">{t("total")}</p>
                  <p className="tabular text-xl font-bold" data-testid="gr-total">
                    {format.money(totals.total)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="touch"
                  disabled={postReceipt.isPending}
                  onClick={submit}
                  data-testid="post-gr-btn"
                >
                  {postReceipt.isPending ? t("posting") : t("postReceipt")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
