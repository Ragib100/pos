"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import {
  ApprovalCancelled,
  ApprovalDialog,
  isApprovalCancelled,
} from "@/components/approvals/approval-dialog";
import { ProductLookup } from "@/components/catalog/product-lookup";
import { CustomerPicker } from "@/components/customers/customer-picker";
import { ReturnSlipDialog } from "@/components/sales/return-slip-dialog";
import { DecimalInput, MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { displayName, type PickedVariant } from "@/lib/catalog/lookup";
import { MONEY_PLACES, QUANTITY_PLACES } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useNumberFormat } from "@/lib/number-format";
import {
  buildReturnLineDrafts,
  estimateReturnTotal,
  exchangeDifference,
  returnKeys,
  toReturnCreateBody,
  validateReturnLines,
  type ItemCondition,
  type RefundType,
  type ReturnLineDraft,
  type ReturnOut,
  type SlipOut,
} from "@/lib/returns/returns";
import { can, meQueryKey, useMe } from "@/lib/session/me";
import type { CustomerLookup } from "@/lib/terminal/customers";
import {
  addPickedToCart,
  addQuantity,
  compareMoney,
  counterPaymentMethods,
  emptyPosDraft,
  isPositiveDecimal,
  removeCartLine,
  subMoney,
  subQuantity,
  summarizePayments,
  toPreviewBody,
  updateCartLine,
  type PaymentLineDraft,
  type PaymentMethodOut,
  type PosDraft,
  type SaleSummaryOut,
} from "@/lib/terminal/pos-cart";
import { salesKeys, useActivePaymentMethods, useSalePreview } from "@/lib/terminal/sales-api";
import { cn } from "@/lib/utils";

function methodDisplayName(method: PaymentMethodOut, locale: string): string {
  return locale === "bn" && method.name_bn ? method.name_bn : method.name;
}

/**
 * PG-55 · Returns at the counter (`/pos/returns`, F1-09):
 * Find a bill by bill number or customer phone, select return lines & condition,
 * choose refund type (cash back is cash-only at launch per D-051, store credit, or exchange),
 * handle manager approval (`return` / `return_window`), and print the refund slip.
 */
export function CounterReturnsPage() {
  const t = useTranslations("returns");
  const tSale = useTranslations("posSale");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const { data: me } = useMe();

  const shiftId = me?.context?.open_shift_id ?? null;
  const canExchange = can(me, "sale.create");

  const [findMode, setFindMode] = useState<"bill" | "customer">("bill");
  const [billInput, setBillInput] = useState("");
  const [submittedBillNo, setSubmittedBillNo] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerLookup | null>(null);
  const [selectedSale, setSelectedSale] = useState<SaleSummaryOut | null>(null);
  const [completedReturn, setCompletedReturn] = useState<ReturnOut | null>(null);
  const [slipData, setSlipData] = useState<SlipOut | null>(null);

  const searchEnabled =
    (findMode === "bill" && submittedBillNo.length > 0) ||
    (findMode === "customer" && Boolean(selectedCustomer));

  const salesSearch = useQuery({
    queryKey: ["returns", "find-sale", findMode, submittedBillNo, selectedCustomer?.id ?? ""],
    queryFn: () =>
      call(
        api.GET("/api/v1/sales", {
          params: {
            query:
              findMode === "bill"
                ? { bill_no: submittedBillNo }
                : { customer_id: selectedCustomer!.id },
          },
        }),
      ),
    enabled: searchEnabled,
  });

  const slipMutation = useMutation({
    mutationFn: (returnId: string) =>
      call(
        api.GET("/api/v1/returns/{return_id}/slip", {
          params: { path: { return_id: returnId }, query: { lang: "en" } },
        }),
      ),
    onSuccess: (slip) => setSlipData(slip),
  });

  const matchingSales = salesSearch.data?.results ?? [];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{t("counterTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("counterSubtitle")}</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/pos">
            <ArrowLeftIcon className="size-4" />
            {t("backToPos")}
          </Link>
        </Button>
      </div>

      {me?.context && !shiftId ? (
        <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("shiftRequired")}</span>
          <Button asChild size="sm" variant="outline">
            <Link href="/pos/shift/open">{tSale("openShift")}</Link>
          </Button>
        </Alert>
      ) : null}

      {completedReturn ? (
        <Card data-testid="return-completed">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-success-text">
              <CheckCircle2Icon className="size-5" />
              {t("completedTitle")}
            </CardTitle>
            <CardDescription>
              {t("completedSubtitle", {
                returnNo: completedReturn.return_no,
                billNo: completedReturn.bill_no,
              })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">{t("returnNo")}</dt>
                <dd className="font-mono text-base font-bold">{completedReturn.return_no}</dd>
              </div>
              {completedReturn.credit_note_no ? (
                <div>
                  <dt className="text-xs text-muted-foreground">{t("creditNoteNo")}</dt>
                  <dd className="font-mono text-base font-bold" data-testid="completed-credit-note">
                    {completedReturn.credit_note_no}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-muted-foreground">{t("refundTotal")}</dt>
                <dd className="tabular text-base font-bold">
                  {format.money(completedReturn.refund_total)}
                </dd>
              </div>
            </dl>

            {slipMutation.isError ? <ErrorAlert error={slipMutation.error} /> : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="touch"
                disabled={slipMutation.isPending}
                onClick={() => slipMutation.mutate(completedReturn.id)}
                data-testid="print-slip-btn"
              >
                <PrinterIcon className="size-4" />
                {t("printSlip")}
              </Button>
              <Button
                type="button"
                size="touch"
                onClick={() => {
                  setCompletedReturn(null);
                  setSelectedSale(null);
                  setSlipData(null);
                }}
              >
                <RotateCcwIcon className="size-4" />
                {t("newReturn")}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
          {/* Left: Find the bill */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("findBillTitle")}</CardTitle>
              <CardDescription>{t("findBillHint")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setFindMode("bill")}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-semibold",
                    findMode === "bill" ? "bg-card shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {t("byBillNo")}
                </button>
                <button
                  type="button"
                  onClick={() => setFindMode("customer")}
                  className={cn(
                    "rounded-md px-2 py-1.5 text-xs font-semibold",
                    findMode === "customer" ? "bg-card shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {t("byCustomer")}
                </button>
              </div>

              {findMode === "bill" ? (
                <form
                  className="flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setSubmittedBillNo(billInput.trim());
                  }}
                >
                  <Input
                    aria-label={t("billNoLabel")}
                    placeholder={t("billNoPlaceholder")}
                    value={billInput}
                    onChange={(e) => setBillInput(e.target.value)}
                  />
                  <Button type="submit" variant="outline" disabled={!billInput.trim()}>
                    {common("search")}
                  </Button>
                </form>
              ) : (
                <CustomerPicker
                  allowCreate={false}
                  selectedId={selectedCustomer?.id ?? null}
                  onPick={(c) => setSelectedCustomer(c)}
                />
              )}

              {salesSearch.isError ? (
                <ErrorAlert error={salesSearch.error} onRetry={() => salesSearch.refetch()} />
              ) : salesSearch.isPending && searchEnabled ? (
                <p className="text-sm text-muted-foreground">{common("loading")}</p>
              ) : searchEnabled && matchingSales.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noMatchingBills")}</p>
              ) : matchingSales.length > 0 ? (
                <ul
                  className="max-h-80 divide-y overflow-y-auto rounded-lg border"
                  data-testid="found-bills"
                >
                  {matchingSales.map((sale) => {
                    const active = selectedSale?.id === sale.id;
                    const blocked =
                      sale.status === "held" ||
                      sale.status === "voided" ||
                      sale.status === "returned";
                    return (
                      <li key={sale.id}>
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => setSelectedSale(sale)}
                          className={cn(
                            "flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left text-sm disabled:opacity-50",
                            active ? "bg-primary/10" : "hover:bg-muted/50",
                          )}
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold">{sale.bill_no ?? "—"}</div>
                            <div className="text-xs text-muted-foreground">
                              {sale.sold_at
                                ? dates.dateTime(new Date(sale.sold_at), {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  })
                                : "—"}
                            </div>
                            {sale.customer ? (
                              <div className="truncate text-xs text-muted-foreground">
                                {sale.customer.name}
                              </div>
                            ) : null}
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="tabular font-semibold">
                              {format.money(sale.grand_total)}
                            </div>
                            <Badge variant={blocked ? "destructive" : "default"}>
                              {sale.status}
                            </Badge>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          {/* Right: Returnable lines, refund type, exchange & confirm */}
          <div>
            {!selectedSale ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  {t("selectBillPrompt")}
                </CardContent>
              </Card>
            ) : (
              <ReturnWorkspace
                key={selectedSale.id}
                sale={selectedSale}
                shiftId={shiftId}
                canExchange={canExchange}
                onCompleted={(ret) => setCompletedReturn(ret)}
              />
            )}
          </div>
        </div>
      )}

      {slipData ? <ReturnSlipDialog slip={slipData} onClose={() => setSlipData(null)} /> : null}
    </div>
  );
}

function ReturnWorkspace({
  sale,
  shiftId,
  canExchange,
  onCompleted,
}: {
  sale: SaleSummaryOut;
  shiftId: string | null;
  canExchange: boolean;
  onCompleted: (ret: ReturnOut) => void;
}) {
  const t = useTranslations("returns");
  const tSale = useTranslations("posSale");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const returnableQuery = useQuery({
    queryKey: returnKeys.returnable(sale.id),
    queryFn: () =>
      call(
        api.GET("/api/v1/sales/{sale_id}/returnable", {
          params: { path: { sale_id: sale.id } },
        }),
      ),
  });

  const methodsQuery = useActivePaymentMethods(true);
  const counterMethods = useMemo(
    () => counterPaymentMethods(methodsQuery.data ?? []),
    [methodsQuery.data],
  );
  const cashMethod = useMemo(
    () => counterMethods.find((m) => m.code === "cash") ?? null,
    [counterMethods],
  );
  const methodsById = useMemo(
    () => new Map(counterMethods.map((m) => [m.id, m])),
    [counterMethods],
  );

  const [customLines, setCustomLines] = useState<ReturnLineDraft[] | null>(null);
  const [refundType, setRefundType] = useState<RefundType>("cash_back");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [clientRequestId] = useState(() => newClientRequestId());

  // Exchange cart & extra payment state
  const [exchangeDraft, setExchangeDraft] = useState<PosDraft>(() =>
    emptyPosDraft(newClientRequestId()),
  );
  const [exchangePayMethodId, setExchangePayMethodId] = useState("");
  const [exchangePayTendered, setExchangePayTendered] = useState("");
  const [exchangePayRef, setExchangePayRef] = useState("");
  const [exchangePayConfirmed, setExchangePayConfirmed] = useState(false);

  const approvalWaiting = useRef<{
    resolve: (id: string) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const [approvalAction, setApprovalAction] = useState<"return" | "return_window" | null>(null);

  const lines = useMemo(
    () =>
      customLines ??
      (returnableQuery.data ? buildReturnLineDrafts(returnableQuery.data.lines) : []),
    [customLines, returnableQuery.data],
  );

  const validation = useMemo(() => validateReturnLines(lines), [lines]);
  const estimatedRefund = useMemo(() => estimateReturnTotal(lines), [lines]);

  const exchangePreviewBody = useMemo(() => {
    const withCustomer: PosDraft = {
      ...exchangeDraft,
      customer: sale.customer
        ? {
            id: sale.customer.id,
            name: sale.customer.name,
            phone: "",
            group: null,
            loyalty_points: 0,
            due_balance: "0.00",
            store_credit_balance: "0.00",
            credit_limit: "0.00",
          }
        : null,
    };
    return toPreviewBody(withCustomer);
  }, [exchangeDraft, sale.customer]);

  const exchangePreview = useSalePreview(
    exchangePreviewBody,
    refundType === "exchange" && exchangeDraft.lines.length > 0,
  );
  const exchangeGrandTotal =
    refundType === "exchange" && exchangeDraft.lines.length > 0
      ? (exchangePreview.data?.grand_total ?? "0.00")
      : "0.00";
  const diff = useMemo(
    () => exchangeDifference(exchangeGrandTotal, estimatedRefund),
    [exchangeGrandTotal, estimatedRefund],
  );
  const customerOwesExtra = refundType === "exchange" && compareMoney(diff, "0.00") > 0;
  const exchangeRefundBack =
    refundType === "exchange" && compareMoney(diff, "0.00") < 0 ? subMoney("0.00", diff) : "0.00";

  const activeExchangeMethodId =
    exchangePayMethodId || (cashMethod?.id ?? counterMethods[0]?.id ?? "");
  const exchangePaymentLines: PaymentLineDraft[] = useMemo(
    () =>
      customerOwesExtra && activeExchangeMethodId
        ? [
            {
              id: "ex-pay-1",
              methodId: activeExchangeMethodId,
              amount: diff,
              tendered: exchangePayTendered,
              transactionRef: exchangePayRef,
              confirmed: exchangePayConfirmed,
            },
          ]
        : [],
    [
      activeExchangeMethodId,
      customerOwesExtra,
      diff,
      exchangePayConfirmed,
      exchangePayRef,
      exchangePayTendered,
    ],
  );
  const exchangePaymentSummary = useMemo(
    () => summarizePayments(diff, exchangePaymentLines, methodsById),
    [diff, exchangePaymentLines, methodsById],
  );

  const createReturn = useMutation({
    mutationFn: async () => {
      const execute = (approvalId?: string) =>
        call(
          api.POST("/api/v1/returns", {
            body: toReturnCreateBody({
              clientRequestId,
              sale,
              lines: validation.selected,
              refundType,
              cashMethodId: cashMethod?.id ?? null,
              reason,
              approvalId,
              exchange:
                refundType === "exchange"
                  ? {
                      clientRequestId: exchangeDraft.clientRequestId,
                      lines: exchangeDraft.lines,
                      paymentLines: customerOwesExtra ? exchangePaymentLines : undefined,
                      methodsById,
                    }
                  : null,
            }),
          }),
        );

      try {
        return await execute();
      } catch (error) {
        if (isApiError(error, "APPROVAL_REQUIRED")) {
          const approvalId = await new Promise<string>((resolve, reject) => {
            approvalWaiting.current = { resolve, reject };
            setApprovalAction("return");
          });
          return execute(approvalId);
        }
        if (isApiError(error, "RETURN_WINDOW_EXCEEDED")) {
          const approvalId = await new Promise<string>((resolve, reject) => {
            approvalWaiting.current = { resolve, reject };
            setApprovalAction("return_window");
          });
          return execute(approvalId);
        }
        throw error;
      }
    },
    onSuccess: async (ret) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: returnKeys.all }),
        queryClient.invalidateQueries({ queryKey: salesKeys.all }),
      ]);
      onCompleted(ret);
    },
    onError: (error) => {
      if (isApiError(error, "SHIFT_REQUIRED")) {
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }
    },
  });

  const updateLine = (saleItemId: string, patch: Partial<ReturnLineDraft>) => {
    setCustomLines(
      lines.map((line) => (line.saleItemId === saleItemId ? { ...line, ...patch } : line)),
    );
    createReturn.reset();
  };

  const handleExchangePick = (picked: PickedVariant) => {
    const res = addPickedToCart(exchangeDraft, picked);
    setExchangeDraft(res.draft);
    createReturn.reset();
  };

  const canSubmit =
    Boolean(shiftId) &&
    validation.selected.length > 0 &&
    validation.exceededIds.length === 0 &&
    (refundType !== "store_credit" || Boolean(sale.customer)) &&
    (refundType !== "exchange" ||
      (exchangeDraft.lines.length > 0 &&
        Boolean(exchangePreview.data) &&
        (!customerOwesExtra || exchangePaymentSummary.canSubmit)));

  const activeExchangeMethod = methodsById.get(activeExchangeMethodId);
  const exIssues = exchangePaymentSummary.lineIssues["ex-pay-1"] ?? [];

  if (returnableQuery.isError) {
    return <ErrorAlert error={returnableQuery.error} onRetry={() => returnableQuery.refetch()} />;
  }
  if (returnableQuery.isPending || !returnableQuery.data) {
    return (
      <Card>
        <CardContent className="py-8 text-sm text-muted-foreground">
          {common("loading")}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="return-workspace">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="font-mono text-base">{sale.bill_no ?? sale.id}</CardTitle>
            <CardDescription>
              {sale.customer ? sale.customer.name : t("walkInCustomer")}
            </CardDescription>
          </div>
          <Badge
            variant={returnableQuery.data.within_window ? "success" : "warning"}
            data-testid="return-window-badge"
          >
            {returnableQuery.data.within_window
              ? t("withinWindow", {
                  date: dates.dateTime(new Date(returnableQuery.data.window_ends_at), {
                    dateStyle: "medium",
                  }),
                })
              : t("outsideWindow", {
                  date: dates.dateTime(new Date(returnableQuery.data.window_ends_at), {
                    dateStyle: "medium",
                  }),
                })}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {!returnableQuery.data.within_window ? (
          <Alert variant="warning">{t("outsideWindowNotice")}</Alert>
        ) : null}

        {/* Returnable lines */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("itemsToReturn")}</h3>
          <div className="divide-y rounded-lg border">
            {lines.map((line, idx) => {
              const exceeded = validation.exceededIds.includes(line.saleItemId);
              const nothingLeft = !isPositiveDecimal(line.returnableQty, QUANTITY_PLACES);
              return (
                <div
                  key={line.saleItemId}
                  className="space-y-2 p-3"
                  data-testid={`return-line-${idx}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{line.name}</div>
                      <div className="tabular text-xs text-muted-foreground">
                        {t("lineQuantities", {
                          sold: format.quantity(line.soldQty),
                          returned: format.quantity(line.returnedQty),
                          returnable: format.quantity(line.returnableQty),
                        })}
                      </div>
                    </div>
                    <div className="tabular text-sm font-semibold">
                      {format.money(line.unitPrice)}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr]">
                    <Field
                      label={t("returnQty")}
                      error={exceeded ? t("qtyExceedsReturnable") : undefined}
                    >
                      {(props) => (
                        <DecimalInput
                          {...props}
                          places={QUANTITY_PLACES}
                          disabled={nothingLeft}
                          placeholder="0"
                          value={line.quantity || null}
                          onValueChange={(v) => updateLine(line.saleItemId, { quantity: v ?? "" })}
                        />
                      )}
                    </Field>
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={nothingLeft}
                        onClick={() =>
                          updateLine(line.saleItemId, { quantity: line.returnableQty })
                        }
                      >
                        {t("maxQty")}
                      </Button>
                    </div>
                    <Field label={t("condition")}>
                      {(props) => (
                        <NativeSelect
                          {...props}
                          disabled={nothingLeft}
                          value={line.condition}
                          onChange={(e) =>
                            updateLine(line.saleItemId, {
                              condition: e.target.value as ItemCondition,
                            })
                          }
                        >
                          <option value="good">{t("condition_good")}</option>
                          <option value="damaged">{t("condition_damaged")}</option>
                        </NativeSelect>
                      )}
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
          {tried && validation.selected.length === 0 ? (
            <p className="text-xs font-medium text-destructive" role="alert">
              {t("selectAtLeastOneLine")}
            </p>
          ) : null}
        </div>

        {/* Refund type */}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">{t("refundTypeTitle")}</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["cash_back", "store_credit", "exchange"] as const).map((type) => {
              const disabled =
                (type === "store_credit" && !sale.customer) ||
                (type === "exchange" && !canExchange);
              return (
                <button
                  key={type}
                  type="button"
                  disabled={disabled}
                  aria-pressed={refundType === type}
                  onClick={() => setRefundType(type)}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition-colors disabled:opacity-50",
                    refundType === type
                      ? "border-primary bg-primary/10 text-foreground"
                      : "hover:bg-muted/40",
                  )}
                >
                  {t(`refundType_${type}`)}
                </button>
              );
            })}
          </div>
          {refundType === "cash_back" ? (
            <p className="text-xs text-muted-foreground">{t("cashOnlyNote")}</p>
          ) : null}
          {!sale.customer ? (
            <p className="text-xs text-muted-foreground">{t("storeCreditNeedsCustomer")}</p>
          ) : null}
        </div>

        {/* Exchange items & difference */}
        {refundType === "exchange" ? (
          <div
            className="space-y-3 rounded-lg border bg-muted/20 p-3"
            data-testid="exchange-section"
          >
            <h3 className="text-sm font-semibold">{t("exchangeItemsTitle")}</h3>
            <ProductLookup
              customerId={sale.customer?.id ?? null}
              onPick={handleExchangePick}
              size="default"
            />
            {exchangeDraft.lines.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("exchangeEmpty")}</p>
            ) : (
              <ul className="divide-y rounded-md border bg-card">
                {exchangeDraft.lines.map((line, i) => {
                  const previewLine = exchangePreview.data?.lines[i];
                  return (
                    <li
                      key={line.lineId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{displayName(line.item, locale)}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {line.item.sku}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          aria-label={tSale("decreaseQty")}
                          onClick={() => {
                            const next = subQuantity(line.quantity, "1");
                            setExchangeDraft((prev) =>
                              isPositiveDecimal(next, QUANTITY_PLACES)
                                ? updateCartLine(prev, line.lineId, { quantity: next })
                                : removeCartLine(prev, line.lineId),
                            );
                          }}
                        >
                          <MinusIcon className="size-3.5" />
                        </Button>
                        <span className="w-10 text-center tabular font-medium">
                          {format.quantity(line.quantity)}
                        </span>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          aria-label={tSale("increaseQty")}
                          onClick={() =>
                            setExchangeDraft((prev) =>
                              updateCartLine(prev, line.lineId, {
                                quantity: addQuantity(line.quantity, "1"),
                              }),
                            )
                          }
                        >
                          <PlusIcon className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={tSale("removeLine")}
                          onClick={() =>
                            setExchangeDraft((prev) => removeCartLine(prev, line.lineId))
                          }
                        >
                          <Trash2Icon className="size-3.5" />
                        </Button>
                      </div>
                      <div className="w-24 text-right tabular font-semibold">
                        {previewLine ? format.money(previewLine.line_total) : "…"}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {tried && exchangeDraft.lines.length === 0 ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {t("exchangeAddRequired")}
              </p>
            ) : null}

            <dl className="space-y-1 rounded-md border bg-card p-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("returnCredit")}</dt>
                <dd className="tabular">{format.money(estimatedRefund)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("exchangeTotal")}</dt>
                <dd className="tabular">{format.money(exchangeGrandTotal)}</dd>
              </div>
              <div className="flex justify-between border-t pt-1.5 font-bold">
                <dt>{customerOwesExtra ? t("customerToPay") : t("cashBackDifference")}</dt>
                <dd className="tabular" data-testid="exchange-diff">
                  {format.money(customerOwesExtra ? diff : exchangeRefundBack)}
                </dd>
              </div>
            </dl>

            {customerOwesExtra ? (
              <div
                className="space-y-3 rounded-md border bg-card p-3"
                data-testid="exchange-payment"
              >
                <Field label={tSale("paymentMethod")}>
                  {(props) => (
                    <NativeSelect
                      {...props}
                      value={activeExchangeMethodId}
                      onChange={(e) => {
                        setExchangePayMethodId(e.target.value);
                        setExchangePayTendered("");
                        setExchangePayRef("");
                        setExchangePayConfirmed(false);
                      }}
                    >
                      {counterMethods.map((m) => (
                        <option key={m.id} value={m.id}>
                          {methodDisplayName(m, locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
                {activeExchangeMethod?.code === "cash" ? (
                  <Field
                    label={tSale("cashTendered")}
                    description={tSale("cashTenderedHint")}
                    error={
                      tried && exIssues.includes("tendered_short")
                        ? tSale("cashTenderedShort")
                        : undefined
                    }
                  >
                    {(props) => (
                      <MoneyInput
                        {...props}
                        value={exchangePayTendered || null}
                        onValueChange={(v) => setExchangePayTendered(v ?? "")}
                      />
                    )}
                  </Field>
                ) : null}
                {activeExchangeMethod?.requires_reference ? (
                  <div className="space-y-2">
                    <Field
                      label={tSale("transactionRef")}
                      required
                      error={
                        tried && exIssues.includes("reference_required")
                          ? tSale("transactionRefRequired")
                          : undefined
                      }
                    >
                      {(props) => (
                        <Input
                          {...props}
                          maxLength={100}
                          value={exchangePayRef}
                          onChange={(e) => setExchangePayRef(e.target.value)}
                        />
                      )}
                    </Field>
                    <div className="flex items-start gap-2">
                      <Checkbox
                        id="exchange-pay-confirm"
                        checked={exchangePayConfirmed}
                        onCheckedChange={(v) => setExchangePayConfirmed(v === true)}
                      />
                      <label htmlFor="exchange-pay-confirm" className="cursor-pointer text-xs">
                        {tSale("paymentConfirmedLabel")}
                      </label>
                    </div>
                    {tried && exIssues.includes("confirm_required") ? (
                      <p className="text-xs text-destructive" role="alert">
                        {tSale("paymentConfirmRequired")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Reason & summary */}
        <Field label={common("reason")}>
          {(props) => (
            <Input
              {...props}
              maxLength={255}
              placeholder={t("reasonPlaceholder")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
          <div>
            <p className="text-xs text-muted-foreground">{t("estimatedRefund")}</p>
            <p className="tabular text-xl font-bold" data-testid="estimated-refund">
              {format.money(estimatedRefund)}
            </p>
          </div>
          <Button
            type="button"
            size="touch"
            disabled={!shiftId || createReturn.isPending}
            onClick={() => {
              setTried(true);
              if (!canSubmit) return;
              createReturn.mutate();
            }}
            data-testid="confirm-return-btn"
          >
            {createReturn.isPending ? t("confirming") : t("confirmReturn")}
          </Button>
        </div>

        {createReturn.isError && !isApprovalCancelled(createReturn.error) ? (
          <ErrorAlert error={createReturn.error} />
        ) : null}
      </CardContent>

      {approvalAction ? (
        <ApprovalDialog
          action={approvalAction}
          entity={{ type: "sale", id: sale.id }}
          onApproved={(id) => {
            setApprovalAction(null);
            approvalWaiting.current?.resolve(id);
            approvalWaiting.current = null;
          }}
          onCancel={() => {
            setApprovalAction(null);
            approvalWaiting.current?.reject(new ApprovalCancelled());
            approvalWaiting.current = null;
          }}
        />
      ) : null}
    </Card>
  );
}
