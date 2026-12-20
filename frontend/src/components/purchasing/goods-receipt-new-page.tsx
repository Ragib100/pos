"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
} from "@/lib/purchasing/goods-receipt";
import { useMe } from "@/lib/session/me";

/** PG-61 · New goods receipt (`/admin/goods-receipts/new`, F2-10). */
export function GoodsReceiptNewPage() {
  const t = useTranslations("purchasing");
  const tRecv = useTranslations("counterReceive");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const router = useRouter();
  const searchParams = useSearchParams();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const initialSupplierId = searchParams.get("supplier_id") ?? "";
  const initialPoId = searchParams.get("po_id") ?? "";
  const batchModuleOn = me?.context?.shop.enabled_modules?.batch_expiry === true;

  const [supplierId, setSupplierId] = useState(initialSupplierId);
  const [poId, setPoId] = useState(initialPoId);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [discountTotal, setDiscountTotal] = useState("");
  const [sdTotal, setSdTotal] = useState("");
  const [vatTotal, setVatTotal] = useState("");
  const [customLines, setCustomLines] = useState<GRLineDraft[] | null>(null);
  const [nextSeq, setNextSeq] = useState(1);
  const [clientRequestId] = useState(() => newClientRequestId());
  const [tried, setTried] = useState(false);

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const posQuery = useQuery({
    queryKey: purchasingKeys.poList({ supplier_id: supplierId, open: "true" }),
    queryFn: () =>
      call(api.GET("/api/v1/purchase-orders", { params: { query: { supplier_id: supplierId } } })),
    enabled: Boolean(supplierId),
  });

  const openPOs = useMemo(
    () => (posQuery.data?.results ?? []).filter(isReceivablePO),
    [posQuery.data],
  );

  const selectedPOQuery = useQuery({
    queryKey: purchasingKeys.poDetail(poId || "none"),
    queryFn: () =>
      call(
        api.GET("/api/v1/purchase-orders/{order_id}", {
          params: { path: { order_id: poId } },
        }),
      ),
    enabled: Boolean(poId),
  });

  const lines = useMemo(
    () => customLines ?? (selectedPOQuery.data ? grLinesFromPO(selectedPOQuery.data) : []),
    [customLines, selectedPOQuery.data],
  );

  const validation = useMemo(() => validateGRLines(lines), [lines]);
  const totals = useMemo(
    () => grTotals(lines, { discount: discountTotal, sd: sdTotal, vat: vatTotal }),
    [discountTotal, lines, sdTotal, vatTotal],
  );

  const postReceipt = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/goods-receipts", {
          body: toGRCreateBody({
            clientRequestId,
            supplierId,
            purchaseOrderId: poId || null,
            supplierInvoiceNo: invoiceNo,
            discountTotal,
            sdTotal,
            vatTotal,
            lines,
          }),
        }),
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasingKeys.receipts }),
        queryClient.invalidateQueries({ queryKey: purchasingKeys.pos }),
        queryClient.invalidateQueries({ queryKey: purchasingKeys.suppliers }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
      ]);
      router.push("/admin/goods-receipts");
    },
  });

  const handlePick = (picked: PickedVariant) => {
    setCustomLines([...lines, grLineFromPicked(picked, nextSeq)]);
    setNextSeq((n) => n + 1);
  };

  const updateLine = (lineId: string, patch: Partial<GRLineDraft>) => {
    setCustomLines(lines.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));
  };

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/goods-receipts">
            <ArrowLeftIcon className="size-4" />
            {t("backToReceipts")}
          </Link>
        </Button>
      </div>

      <PageHeader title={t("newReceipt")} description={t("newReceiptSubtitle")} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{tRecv("sourceTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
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
                  setCustomLines([]);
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
          <Field label={tRecv("purchaseOrder")}>
            {(props) => (
              <NativeSelect
                {...props}
                disabled={!supplierId}
                value={poId}
                onChange={(e) => {
                  setPoId(e.target.value);
                  setCustomLines(null);
                }}
              >
                <option value="">{tRecv("directReceipt")}</option>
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
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
              />
            )}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{tRecv("linesTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ProductLookup onPick={handlePick} />

          {lines.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{tRecv("emptyLines")}</p>
          ) : (
            <div className="divide-y rounded-lg border" data-testid="admin-gr-lines">
              {lines.map((line, index) => {
                const issues = validation.lineIssues[line.lineId] ?? [];
                const showBatch = batchModuleOn || line.trackBatches || line.hasExpiry;
                return (
                  <div
                    key={line.lineId}
                    className="space-y-3 p-3"
                    data-testid={`admin-gr-line-${index}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{line.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
                        {line.qtyOrdered ? (
                          <Badge>
                            {tRecv("orderedInfo", {
                              ordered: format.quantity(line.qtyOrdered),
                              received: format.quantity(line.qtyAlreadyReceived ?? "0"),
                            })}
                          </Badge>
                        ) : null}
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
                          onClick={() =>
                            setCustomLines(lines.filter((l) => l.lineId !== line.lineId))
                          }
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
                            ? tRecv("qtyPositive")
                            : undefined
                        }
                      >
                        {(props) => (
                          <DecimalInput
                            {...props}
                            places={QUANTITY_PLACES}
                            value={line.quantity || null}
                            onValueChange={(v) => updateLine(line.lineId, { quantity: v ?? "" })}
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
                            ? tRecv("costRequired")
                            : undefined
                        }
                      >
                        {(props) => (
                          <MoneyInput
                            {...props}
                            value={line.unitCost || null}
                            onValueChange={(v) => updateLine(line.lineId, { unitCost: v ?? "" })}
                          />
                        )}
                      </Field>
                    </div>
                    {showBatch ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field
                          label={tRecv("batchNo")}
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
                              value={line.batchNo}
                              onChange={(e) => updateLine(line.lineId, { batchNo: e.target.value })}
                            />
                          )}
                        </Field>
                        <Field
                          label={tRecv("expiryDate")}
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

          <div className="grid gap-3 border-t pt-4 sm:grid-cols-3">
            <Field label={t("discountTotal")}>
              {(props) => (
                <MoneyInput
                  {...props}
                  value={discountTotal || null}
                  onValueChange={(v) => setDiscountTotal(v ?? "")}
                />
              )}
            </Field>
            <Field label={t("sdTotal")}>
              {(props) => (
                <MoneyInput
                  {...props}
                  value={sdTotal || null}
                  onValueChange={(v) => setSdTotal(v ?? "")}
                />
              )}
            </Field>
            <Field label={t("vatTotal")}>
              {(props) => (
                <MoneyInput
                  {...props}
                  value={vatTotal || null}
                  onValueChange={(v) => setVatTotal(v ?? "")}
                />
              )}
            </Field>
          </div>

          {tried && lines.length === 0 ? (
            <Alert variant="destructive">{tRecv("addAtLeastOneLine")}</Alert>
          ) : null}
          {postReceipt.isError ? <ErrorAlert error={postReceipt.error} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="space-y-0.5 text-sm">
              <div className="text-xs text-muted-foreground">
                {t("subtotal")}: <span className="tabular">{format.money(totals.subtotal)}</span>
              </div>
              <div className="tabular text-xl font-bold" data-testid="admin-gr-total">
                {t("total")}: {format.money(totals.total)}
              </div>
            </div>
            <Button
              type="button"
              disabled={postReceipt.isPending}
              onClick={() => {
                setTried(true);
                if (!supplierId || !validation.valid) return;
                postReceipt.mutate();
              }}
              data-testid="admin-post-gr-btn"
            >
              {tRecv("postReceipt")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
