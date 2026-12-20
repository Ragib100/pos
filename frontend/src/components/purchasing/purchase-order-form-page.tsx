"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  BanIcon,
  PackageCheckIcon,
  PrinterIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ProductLookup } from "@/components/catalog/product-lookup";
import { poStatusVariant } from "@/components/purchasing/purchase-orders-page";
import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import type { PickedVariant } from "@/lib/catalog/lookup";
import { MONEY_PLACES, QUANTITY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import {
  formatPOPrintText,
  grLineTotal,
  isReceivablePO,
  poLineFromPicked,
  poLinesFromOut,
  poTotal,
  purchasingKeys,
  toPOBody,
  type POLineDraft,
  type POOut,
  type POPrintOut,
  type SupplierOut,
} from "@/lib/purchasing/goods-receipt";
import { can, useMe } from "@/lib/session/me";
import { isPositiveDecimal, parseScaled, todayInTimeZone } from "@/lib/terminal/pos-cart";

/** PG-60 · Purchase order form (`/admin/purchase-orders/new` & `/admin/purchase-orders/[orderId]`, F2-10). */
export function PurchaseOrderFormPage({ orderId }: { orderId?: string }) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const { data: me } = useMe();

  const suppliersQuery = useQuery({
    queryKey: purchasingKeys.supplierList({ status: "active" }),
    queryFn: () => call(api.GET("/api/v1/suppliers", { params: { query: { status: "active" } } })),
    staleTime: 60_000,
  });

  const orderQuery = useQuery({
    queryKey: purchasingKeys.poDetail(orderId ?? "new"),
    queryFn: () =>
      call(
        api.GET("/api/v1/purchase-orders/{order_id}", {
          params: { path: { order_id: orderId! } },
        }),
      ),
    enabled: Boolean(orderId),
  });

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/purchase-orders">
            <ArrowLeftIcon className="size-4" />
            {t("backToOrders")}
          </Link>
        </Button>
      </div>

      {orderId && orderQuery.isError ? (
        <ErrorAlert error={orderQuery.error} onRetry={() => orderQuery.refetch()} />
      ) : orderId && (orderQuery.isPending || !orderQuery.data) ? (
        <p className="text-sm text-muted-foreground">{common("loading")}</p>
      ) : (
        <POFormBody
          key={orderQuery.data?.id ?? "new"}
          order={orderQuery.data ?? null}
          suppliers={suppliersQuery.data?.results ?? []}
          defaultDate={todayInTimeZone(me?.context?.shop.timezone)}
          canReceive={can(me, "purchase.receive")}
        />
      )}
    </div>
  );
}

function POFormBody({
  order,
  suppliers,
  defaultDate,
  canReceive,
}: {
  order: POOut | null;
  suppliers: SupplierOut[];
  defaultDate: string;
  canReceive: boolean;
}) {
  const t = useTranslations("purchasing");
  const tHw = useTranslations("hardware");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const router = useRouter();
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const editable = !order || order.status === "draft";
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? "");
  const [orderDate, setOrderDate] = useState(order?.order_date ?? defaultDate);
  const [expectedDate, setExpectedDate] = useState(order?.expected_date ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [lines, setLines] = useState<POLineDraft[]>(() => (order ? poLinesFromOut(order) : []));
  const [nextSeq, setNextSeq] = useState(1);
  const [tried, setTried] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [printDoc, setPrintDoc] = useState<POPrintOut | null>(null);

  const total = useMemo(() => poTotal(lines), [lines]);

  const linesValid =
    lines.length > 0 &&
    lines.every((l) => {
      const cost = parseScaled(l.unitCost, MONEY_PLACES);
      return isPositiveDecimal(l.qtyOrdered, QUANTITY_PLACES) && cost !== null && cost >= BigInt(0);
    });

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = toPOBody({ supplierId, orderDate, expectedDate, note, lines });
      if (order) {
        return call(
          api.PATCH("/api/v1/purchase-orders/{order_id}", {
            params: { path: { order_id: order.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/purchase-orders", { body }));
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.pos });
      if (!order) {
        router.push(`/admin/purchase-orders/${saved.id}`);
      } else {
        setSavedBanner(true);
      }
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/purchase-orders/{order_id}/send", {
          params: { path: { order_id: order!.id } },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.pos });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/purchase-orders/{order_id}/cancel", {
          params: { path: { order_id: order!.id } },
        }),
      ),
    onSuccess: async () => {
      setCancelConfirm(false);
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.pos });
    },
  });

  const printMutation = useMutation({
    mutationFn: () =>
      call(
        api.GET("/api/v1/purchase-orders/{order_id}/print", {
          params: { path: { order_id: order!.id } },
        }),
      ),
    onSuccess: (doc) => setPrintDoc(doc),
  });

  const handlePick = (picked: PickedVariant) => {
    setLines((prev) => [...prev, poLineFromPicked(picked, nextSeq)]);
    setNextSeq((n) => n + 1);
    setSavedBanner(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={order ? order.po_no : t("newOrder")}
        description={order ? order.supplier.name : t("newOrderSubtitle")}
        actions={
          order ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={poStatusVariant(order.status)} data-testid="po-status-badge">
                {order.status}
              </Badge>
              {order.status === "draft" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={sendMutation.isPending}
                  onClick={() => sendMutation.mutate()}
                  data-testid="po-send-btn"
                >
                  <SendIcon className="size-4" />
                  {t("markAsSent")}
                </Button>
              ) : null}
              {canReceive && isReceivablePO(order) ? (
                <Button asChild size="sm" data-testid="po-receive-link">
                  <Link
                    href={`/admin/goods-receipts/new?supplier_id=${order.supplier.id}&po_id=${order.id}`}
                  >
                    <PackageCheckIcon className="size-4" />
                    {t("receiveGoods")}
                  </Link>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={printMutation.isPending}
                onClick={() => printMutation.mutate()}
                data-testid="po-print-btn"
              >
                <PrinterIcon className="size-4" />
                {t("printOrder")}
              </Button>
              {order.status === "draft" || order.status === "sent" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCancelConfirm(true)}
                  data-testid="po-cancel-btn"
                >
                  <BanIcon className="size-4" />
                  {t("cancelOrder")}
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      {sendMutation.isError ? <ErrorAlert error={sendMutation.error} /> : null}
      {cancelMutation.isError ? <ErrorAlert error={cancelMutation.error} /> : null}
      {printMutation.isError ? <ErrorAlert error={printMutation.error} /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("poHeaderTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label={t("supplier")}
            required
            error={tried && !supplierId ? formT("required") : undefined}
          >
            {(props) => (
              <NativeSelect
                {...props}
                disabled={!editable}
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                <option value="">{t("chooseSupplier")}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field
            label={t("orderDate")}
            required
            error={tried && !orderDate ? formT("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                type="date"
                disabled={!editable}
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("expectedDate")}>
            {(props) => (
              <Input
                {...props}
                type="date"
                disabled={!editable}
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("note")}>
            {(props) => (
              <Input
                {...props}
                disabled={!editable}
                maxLength={255}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("poItemsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {editable ? <ProductLookup onPick={handlePick} /> : null}

          {lines.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("emptyOrderLines")}</p>
          ) : (
            <div className="divide-y rounded-lg border" data-testid="po-lines">
              {lines.map((line, index) => (
                <div
                  key={line.lineId}
                  className="grid items-end gap-3 p-3 sm:grid-cols-[1.5fr_1fr_0.8fr_1fr_auto]"
                  data-testid={`po-line-${index}`}
                >
                  <div>
                    <div className="font-semibold">{line.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{line.sku}</div>
                  </div>
                  <Field label={t("quantity")}>
                    {(props) => (
                      <DecimalInput
                        {...props}
                        disabled={!editable}
                        places={QUANTITY_PLACES}
                        value={line.qtyOrdered || null}
                        onValueChange={(v) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.lineId === line.lineId ? { ...l, qtyOrdered: v ?? "" } : l,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                  <Field label={t("unit")}>
                    {(props) =>
                      editable && line.units.length > 1 ? (
                        <NativeSelect
                          {...props}
                          value={line.unitId}
                          onChange={(e) => {
                            const chosen = line.units.find((u) => u.id === e.target.value);
                            if (chosen) {
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.lineId === line.lineId
                                    ? { ...l, unitId: chosen.id, unitCode: chosen.code }
                                    : l,
                                ),
                              );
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
                  <Field label={t("unitCost")}>
                    {(props) => (
                      <MoneyInput
                        {...props}
                        disabled={!editable}
                        value={line.unitCost || null}
                        onValueChange={(v) =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.lineId === line.lineId ? { ...l, unitCost: v ?? "" } : l,
                            ),
                          )
                        }
                      />
                    )}
                  </Field>
                  <div className="flex items-center justify-end gap-2">
                    <span className="tabular text-sm font-bold">
                      {format.money(grLineTotal(line.qtyOrdered, line.unitCost))}
                    </span>
                    {editable ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={common("remove")}
                        onClick={() =>
                          setLines((prev) => prev.filter((l) => l.lineId !== line.lineId))
                        }
                      >
                        <Trash2Icon className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tried && !linesValid ? <Alert variant="destructive">{t("poLinesInvalid")}</Alert> : null}
          {savedBanner ? <Alert variant="success">{common("saved")}</Alert> : null}
          {saveMutation.isError ? <ErrorAlert error={saveMutation.error} /> : null}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
            <div>
              <p className="text-xs text-muted-foreground">{t("total")}</p>
              <p className="tabular text-xl font-bold" data-testid="po-total">
                {format.money(total)}
              </p>
            </div>
            {editable ? (
              <Button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => {
                  setTried(true);
                  setSavedBanner(false);
                  if (!supplierId || !orderDate || !linesValid) return;
                  saveMutation.mutate();
                }}
                data-testid="save-po-btn"
              >
                {t("saveDraft")}
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={cancelConfirm}
        onOpenChange={setCancelConfirm}
        title={t("cancelOrderTitle")}
        description={t("cancelOrderText")}
        confirmLabel={t("cancelOrder")}
        destructive
        onConfirm={() => cancelMutation.mutate()}
      />

      {printDoc ? (
        <Dialog open onOpenChange={(open) => !open && setPrintDoc(null)}>
          <DialogContent
            closeLabel={common("close")}
            className="max-h-[90vh] overflow-y-auto sm:max-w-xl"
            data-testid="po-print-dialog"
          >
            <DialogHeader>
              <DialogTitle>{printDoc.po_no}</DialogTitle>
            </DialogHeader>
            <div
              className="print-area overflow-x-auto rounded-md border bg-white p-4 font-mono text-xs leading-relaxed text-black"
              data-testid="po-print-preview"
            >
              <pre className="whitespace-pre">{formatPOPrintText(printDoc)}</pre>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => window.print()}>
                <PrinterIcon className="size-4" />
                {tHw("browserPrint")}
              </Button>
              <Button type="button" onClick={() => setPrintDoc(null)}>
                {common("close")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
