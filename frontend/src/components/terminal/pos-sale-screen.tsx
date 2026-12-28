"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileTextIcon,
  MinusIcon,
  PackagePlusIcon,
  PauseCircleIcon,
  PercentIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptTextIcon,
  RotateCcwIcon,
  SettingsIcon,
  SparklesIcon,
  TagIcon,
  Trash2Icon,
  UserIcon,
  UsersIcon,
  WalletIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { ProductLookup } from "@/components/catalog/product-lookup";
import { ReceiptPreviewDialog } from "@/components/sales/receipt-print-view";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DecimalInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { CashDialog } from "@/components/shift/cash-dialog";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { displayName, variantLabel, type PickedVariant } from "@/lib/catalog/lookup";
import { MONEY_PLACES, QUANTITY_PLACES } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useDraft } from "@/lib/draft/use-draft";
import { isServiceConfigured, loadHardwareSettings } from "@/lib/hardware/device-settings";
import {
  openCashDrawer,
  printSaleReceipt,
  type PrintSaleResult,
} from "@/lib/hardware/print-client";
import { useNumberFormat } from "@/lib/number-format";
import { can, meQueryKey, useMe } from "@/lib/session/me";
import { counterModules } from "@/lib/session/modules";
import { formatShortcut } from "@/lib/shortcuts/keys";
import { useShortcut } from "@/lib/shortcuts/shortcut-provider";
import {
  addPickedToCart,
  addQuantity,
  draftFromHeldSale,
  emptyPosDraft,
  hasBuyerDetails,
  isPositiveDecimal,
  lineUnitInfo,
  lineUnits,
  removeCartLine,
  subQuantity,
  toPreviewBody,
  toSaleCreateBody,
  toSaleUpdateBody,
  updateCartLine,
  type PosDraft,
  type SaleOut,
} from "@/lib/terminal/pos-cart";
import { customerKeys } from "@/lib/terminal/customers";
import {
  couponReasonKey,
  normalizeCouponCode,
  toCouponValidateBody,
  useActivePromotions,
} from "@/lib/terminal/offers";
import { salesKeys, useHeldSales, useSalePreview } from "@/lib/terminal/sales-api";
import { cn } from "@/lib/utils";

import { BuyerDetailsDialog } from "./buyer-details-dialog";
import { CustomerAttachDialog } from "./customer-attach-dialog";
import { DiscountDialog } from "./discount-dialog";
import { PaymentDialog } from "./payment-dialog";
import { RecallDialog } from "./recall-dialog";
import { StockCheckDialog } from "./stock-check-dialog";
import { StockHint } from "./stock-hint";
import { WeightPromptDialog } from "./weight-prompt-dialog";

const EMPTY_DRAFT: PosDraft = emptyPosDraft("");

/** Ensures a draft carries an idempotency key before it is saved or submitted (D-032). */
function withRequestId(draft: PosDraft): PosDraft {
  return draft.clientRequestId ? draft : { ...draft, clientRequestId: newClientRequestId() };
}

/**
 * PG-40 · Sales screen (`/pos`, F1-05):
 * Scan or search, cart with quantity/weight/units/stock & batch hint, live server pricing
 * (`sales.preview`), discounts with approval, optional Mushak 6.3 buyer details, hold & recall,
 * single & split payments, full keyboard operation, and IndexedDB draft persistence.
 */
export function PosSaleScreen() {
  const t = useTranslations("posSale");
  const tShift = useTranslations("shift");
  const tHw = useTranslations("hardware");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const { data: me } = useMe();
  const shiftId = me?.context?.open_shift_id ?? null;
  const shopId = me?.context?.shop.id ?? "shop";
  const registerId = me?.context?.register?.id ?? "reg";
  const maxDiscountPercent = me?.context?.role.max_discount_percent;
  const allowPriceOverride = can(me, "sale.price_override");
  const enabledModules = me?.context?.shop.enabled_modules;
  const modules = counterModules(enabledModules);
  const loyaltyOn = modules.loyalty;

  const draftKey = `sale:${shopId}:${registerId}`;
  const [draft, setDraft, { ready: draftReady, clear: clearDraft }] = useDraft<PosDraft>(
    draftKey,
    EMPTY_DRAFT,
    1,
  );

  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [pendingWeighted, setPendingWeighted] = useState<PickedVariant | null>(null);
  const [discountTarget, setDiscountTarget] = useState<"bill" | string | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [buyerOpen, setBuyerOpen] = useState(false);
  const [recallOpen, setRecallOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleOut | null>(null);
  const [printPreview, setPrintPreview] = useState<PrintSaleResult | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [couponNotice, setCouponNotice] = useState<{
    promotionName: string;
    estimatedDiscount: string | null;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const activePromotions = useActivePromotions(me?.context?.branch?.id, Boolean(shiftId));

  const validateCoupon = useMutation({
    mutationFn: (rawCode: string) =>
      call(
        api.POST("/api/v1/coupons/validate", {
          body: toCouponValidateBody(rawCode, draft),
        }),
      ),
    onSuccess: (res, rawCode) => {
      if (res.valid) {
        const normalized = normalizeCouponCode(rawCode);
        setDraft((prev) => ({
          ...withRequestId(prev),
          heldDirty: prev.heldSaleId ? true : prev.heldDirty,
          couponCode: normalized,
        }));
        setCouponInput("");
        setCouponError(null);
        setCouponNotice({
          promotionName: res.promotion?.name ?? normalized,
          estimatedDiscount: res.estimated_discount,
        });
      } else {
        setCouponNotice(null);
        setCouponError(t(couponReasonKey(res.reason_code)));
      }
    },
    onError: (err) => {
      setCouponNotice(null);
      if (isApiError(err, "COUPON_INVALID")) {
        const code = typeof err.details?.reason_code === "string" ? err.details.reason_code : null;
        setCouponError(t(couponReasonKey(code)));
      } else {
        setCouponError(t("couponReason_INVALID"));
      }
    },
  });

  const printReceiptMutation = useMutation({
    mutationFn: (saleId: string) => printSaleReceipt(saleId, { allowDrawer: true }),
    onSuccess: (result) => {
      setPrintPreview(result);
    },
  });

  const openDrawerMutation = useMutation({
    mutationFn: () => openCashDrawer(loadHardwareSettings()),
  });

  const activeLineId = useMemo(() => {
    if (draft.lines.length === 0) return null;
    if (selectedLineId && draft.lines.some((line) => line.lineId === selectedLineId)) {
      return selectedLineId;
    }
    return draft.lines[draft.lines.length - 1].lineId;
  }, [draft.lines, selectedLineId]);

  const heldSales = useHeldSales(true, Boolean(shiftId));
  const heldCount = heldSales.data?.length ?? 0;

  const previewBody = useMemo(() => toPreviewBody(draft), [draft]);
  const preview = useSalePreview(previewBody, Boolean(shiftId) && draft.lines.length > 0);
  const previewData = draft.lines.length > 0 ? preview.data : undefined;

  const refreshMe = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: meQueryKey });
  }, [queryClient]);

  const holdApproval = useApproval("discount_over_limit");
  const holdMutation = useMutation({
    mutationFn: () => {
      const prepared = withRequestId(draft);
      if (prepared.clientRequestId !== draft.clientRequestId) {
        setDraft(prepared);
      }
      return holdApproval.run((approvalId) => {
        if (prepared.heldSaleId) {
          return call(
            api.PUT("/api/v1/sales/{sale_id}", {
              params: { path: { sale_id: prepared.heldSaleId } },
              body: toSaleUpdateBody(prepared, approvalId),
            }),
          );
        }
        return call(
          api.POST("/api/v1/sales", {
            body: toSaleCreateBody(prepared, "held", { approvalId }),
          }),
        );
      });
    },
    onSuccess: async () => {
      await clearDraft();
      setSelectedLineId(null);
      setCouponNotice(null);
      setCouponError(null);
      setStatusMessage(t("billHeld"));
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
    onError: (error) => {
      if (isApiError(error, "SHIFT_REQUIRED")) refreshMe();
    },
  });

  const handlePick = useCallback(
    (picked: PickedVariant) => {
      if (!draftReady) return;
      setStatusMessage(null);
      if (modules.weighted && picked.item.is_weighted && picked.quantity === null) {
        setPendingWeighted(picked);
        return;
      }
      const result = addPickedToCart(withRequestId(draft), picked);
      setDraft(result.draft);
      setSelectedLineId(result.selectedLineId);
    },
    [draft, draftReady, modules.weighted, setDraft],
  );

  const handleWeightedConfirm = (weight: string) => {
    if (!pendingWeighted) return;
    const picked = pendingWeighted;
    setPendingWeighted(null);
    const result = addPickedToCart(withRequestId(draft), picked, weight);
    setDraft(result.draft);
    setSelectedLineId(result.selectedLineId);
  };

  const canPay =
    Boolean(shiftId) &&
    draft.lines.length > 0 &&
    Boolean(previewData) &&
    !preview.isError &&
    !holdMutation.isPending;

  const openPay = () => {
    if (canPay) {
      setStatusMessage(null);
      setPayOpen(true);
    }
  };

  const triggerHold = () => {
    if (draft.lines.length > 0 && !holdMutation.isPending) {
      setStatusMessage(null);
      holdMutation.mutate();
    }
  };

  const moveSelection = (delta: 1 | -1) => {
    if (draft.lines.length === 0) return;
    const current = draft.lines.findIndex((line) => line.lineId === activeLineId);
    const next = current < 0 ? 0 : (current + delta + draft.lines.length) % draft.lines.length;
    setSelectedLineId(draft.lines[next].lineId);
  };

  // Keyboard shortcuts (FR-S-12)
  useShortcut("F4", () => setChecking(true), {
    description: t("checkStock"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });
  useShortcut("F8", () => setCashOpen(true), {
    description: t("cashInOut"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });
  useShortcut("F2", () => activeLineId && setDiscountTarget(activeLineId), {
    description: t("lineDiscount"),
    allowInInputs: true,
    enabled: Boolean(shiftId) && Boolean(activeLineId),
  });
  useShortcut("F6", triggerHold, {
    description: t("holdBill"),
    allowInInputs: true,
    enabled: Boolean(shiftId) && draft.lines.length > 0,
  });
  useShortcut("F7", () => setRecallOpen(true), {
    description: t("recallBill"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });
  useShortcut("F9", openPay, {
    description: t("pay"),
    allowInInputs: true,
    enabled: canPay,
  });
  useShortcut("Alt+D", () => setDiscountTarget("bill"), {
    description: t("billDiscount"),
    allowInInputs: true,
    enabled: Boolean(shiftId) && draft.lines.length > 0,
  });
  useShortcut("Alt+C", () => setCustomerOpen(true), {
    description: t("attachCustomer"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });
  useShortcut("Alt+B", () => setBuyerOpen(true), {
    description: t("buyerDetails"),
    allowInInputs: true,
    enabled: Boolean(shiftId),
  });
  useShortcut("ArrowDown", () => moveSelection(1), {
    description: t("nextLine"),
    allowInInputs: false,
    enabled: Boolean(shiftId) && draft.lines.length > 1,
  });
  useShortcut("ArrowUp", () => moveSelection(-1), {
    description: t("prevLine"),
    allowInInputs: false,
    enabled: Boolean(shiftId) && draft.lines.length > 1,
  });
  useShortcut(
    "Delete",
    () => {
      if (activeLineId) {
        setDraft((prev) => removeCartLine(prev, activeLineId));
      }
    },
    {
      description: t("removeLine"),
      allowInInputs: false,
      enabled: Boolean(shiftId) && Boolean(activeLineId),
    },
  );

  // Selling needs an open shift on this register (FR-SH-01).
  if (me?.context && !shiftId) {
    return (
      <div className="mx-auto max-w-md" data-testid="no-shift">
        <Card>
          <CardHeader>
            <CardTitle>{t("noShiftTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("noShiftHint")}</p>
            <Button asChild size="touch" className="w-full">
              <Link href="/pos/shift/open">{t("openShift")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const discountLine =
    discountTarget && discountTarget !== "bill"
      ? (draft.lines.find((line) => line.lineId === discountTarget) ?? null)
      : null;

  const warningText = (code: string, fallback: string) => {
    if (code === "LOW_STOCK") return t("warningLowStock");
    if (code === "DISCOUNT_OVER_LIMIT") return t("warningDiscountOverLimit");
    return fallback;
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      {/* Active automatic offers banner (PG-40, M11) */}
      {(activePromotions.data?.length ?? 0) > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-success-border bg-success-soft px-3 py-2 text-xs text-success-text"
          role="region"
          aria-label={t("activeOffersTitle")}
          data-testid="active-offers-banner"
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <SparklesIcon className="size-3.5 shrink-0" />
            {t("activeOffersTitle")}:
          </span>
          {activePromotions.data!.map((promo) => (
            <Badge key={promo.id} variant="success">
              {promo.name}
            </Badge>
          ))}
        </div>
      ) : null}

      {/* Top search & counter actions */}
      <div className="flex flex-wrap items-start gap-2">
        <ProductLookup
          className="min-w-64 flex-1"
          customerId={draft.customer?.id ?? null}
          onPick={handlePick}
          focusKey="F3"
          autoFocus
          size="touch"
          variantsEnabled={modules.variants}
        />
        <Button type="button" variant="outline" className="h-14" onClick={() => setChecking(true)}>
          {t("checkStock")}
          <kbd className="font-mono text-xs text-muted-foreground">{formatShortcut("F4")}</kbd>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-14"
          onClick={() => setRecallOpen(true)}
          data-testid="recall-btn"
        >
          <RotateCcwIcon className="size-4" />
          {t("recallBill")}
          {heldCount > 0 ? <Badge variant="inverse">{format.number(heldCount, 0)}</Badge> : null}
          <kbd className="font-mono text-xs text-muted-foreground">{formatShortcut("F7")}</kbd>
        </Button>
      </div>

      {/* Quick terminal navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {draft.heldSaleId ? (
            <Badge variant="warning" data-testid="recalled-badge">
              {t("editingHeldBill")}
            </Badge>
          ) : null}
          {hasBuyerDetails(draft.buyer) ? (
            <Badge variant="default" data-testid="buyer-badge">
              {t("buyerBadge", {
                label: draft.buyer.name.trim() || draft.buyer.bin.trim(),
              })}
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setCashOpen(true)}>
            {t("cashInOut")}
            <kbd className="font-mono text-xs text-muted-foreground">{formatShortcut("F8")}</kbd>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/pos/customers">
              <UsersIcon className="size-4" />
              {t("customersLink")}
            </Link>
          </Button>
          {can(me, "return.create") ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/pos/returns">
                <RotateCcwIcon className="size-4" />
                {t("returnsLink")}
              </Link>
            </Button>
          ) : null}
          {can(me, "purchase.receive") ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/pos/receive">
                <PackagePlusIcon className="size-4" />
                {t("receiveLink")}
              </Link>
            </Button>
          ) : null}
          {can(me, "expense.manage") ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/pos/expenses">
                <WalletIcon className="size-4" />
                {t("expensesLink")}
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href="/pos/sales">
              <ReceiptTextIcon className="size-4" />
              {t("todaySales")}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/pos/summary">{tShift("shiftSummaryLink")}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/pos/settings/hardware">
              <SettingsIcon className="size-4" />
              {tHw("navLabel")}
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/pos/shift/close">{t("closeShift")}</Link>
          </Button>
        </div>
      </div>

      {statusMessage ? (
        <Alert role="status" data-testid="pos-status">
          {statusMessage}
        </Alert>
      ) : null}

      {holdMutation.isError && !isApprovalCancelled(holdMutation.error) ? (
        <ErrorAlert error={holdMutation.error} />
      ) : null}

      {/* Main two-column POS layout */}
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        {/* Left: Cart */}
        <Card data-testid="pos-cart">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">
              {t("cartTitle")}{" "}
              {draft.lines.length > 0 ? (
                <span className="text-sm font-normal text-muted-foreground">
                  ({format.number(draft.lines.length, 0)})
                </span>
              ) : null}
            </CardTitle>
            {draft.lines.length > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setClearConfirm(true)}>
                {t("clearCart")}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {draft.lines.length === 0 ? (
              <p className="py-10 text-center text-muted-foreground" data-testid="cart-empty">
                {t("nothing")}
              </p>
            ) : (
              <ul className="divide-y" data-testid="cart-lines">
                {draft.lines.map((line, index) => {
                  const unit = lineUnitInfo(line.item, line.unitId);
                  const units = lineUnits(line.item);
                  const previewLine = previewData?.lines[index];
                  const isSelected = line.lineId === activeLineId;
                  const unitPrice = previewLine?.unit_price ?? line.unitPriceOverride ?? unit.price;

                  return (
                    <li
                      key={line.lineId}
                      data-testid="cart-line"
                      onClick={() => setSelectedLineId(line.lineId)}
                      className={cn(
                        "space-y-2.5 py-3 transition-colors",
                        isSelected && "-mx-3 rounded-lg bg-muted/40 px-3",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-base font-semibold">
                              {displayName(line.item, locale)}
                            </span>
                            {variantLabel(line.item) ? (
                              <span className="text-sm text-muted-foreground">
                                · {variantLabel(line.item)}
                              </span>
                            ) : null}
                            {line.item.scale_quantity ? (
                              <Badge variant="default">{t("scale")}</Badge>
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-mono">{line.item.sku}</span>
                            <span className="tabular">
                              {format.quantity(line.quantity)} {unit.code} ×{" "}
                              {format.money(unitPrice)}
                            </span>
                            {line.discount ? (
                              <Badge variant="success">
                                {line.discount.type === "percent"
                                  ? `${format.number(line.discount.value, 2)}%`
                                  : `−${format.money(line.discount.value)}`}
                              </Badge>
                            ) : null}
                            {line.unitPriceOverride ? (
                              <Badge variant="warning">{t("priceOverridden")}</Badge>
                            ) : null}
                            {(previewLine?.promotions?.length ?? 0) > 0 ? (
                              <span
                                className="flex flex-wrap items-center gap-1"
                                data-testid="line-promotions"
                              >
                                {previewLine!.promotions.map((promo) => (
                                  <Badge key={promo.promotion_id} variant="success">
                                    {promo.name} −{format.money(promo.discount_amount)}
                                  </Badge>
                                ))}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="tabular text-base font-bold" data-testid="line-total">
                            {previewLine ? format.money(previewLine.line_total) : "…"}
                          </div>
                          {previewLine &&
                          isPositiveDecimal(previewLine.discount_amount, MONEY_PLACES) ? (
                            <div className="tabular text-xs text-success-text">
                              −{format.money(previewLine.discount_amount)}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Quantity, unit, line discount & remove */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-touch"
                            aria-label={t("decreaseQty")}
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = subQuantity(line.quantity, "1");
                              if (!isPositiveDecimal(next, QUANTITY_PLACES)) {
                                setDraft((prev) => removeCartLine(prev, line.lineId));
                              } else {
                                setDraft((prev) =>
                                  updateCartLine(prev, line.lineId, { quantity: next }),
                                );
                              }
                            }}
                          >
                            <MinusIcon className="size-4" />
                          </Button>
                          <DecimalInput
                            aria-label={t("quantity")}
                            places={unit.allowsDecimal ? QUANTITY_PLACES : 0}
                            className="h-touch w-24 text-base"
                            value={line.quantity}
                            onClick={(e) => e.stopPropagation()}
                            onValueChange={(val) => {
                              if (val && isPositiveDecimal(val, QUANTITY_PLACES)) {
                                setDraft((prev) =>
                                  updateCartLine(prev, line.lineId, { quantity: val }),
                                );
                              }
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-touch"
                            aria-label={t("increaseQty")}
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = addQuantity(line.quantity, "1");
                              setDraft((prev) =>
                                updateCartLine(prev, line.lineId, { quantity: next }),
                              );
                            }}
                          >
                            <PlusIcon className="size-4" />
                          </Button>
                        </div>

                        {units.length > 1 ? (
                          <NativeSelect
                            aria-label={t("unit")}
                            className="h-10 w-auto min-w-28"
                            value={line.unitId}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setDraft((prev) =>
                                updateCartLine(prev, line.lineId, {
                                  unitId: e.target.value,
                                  unitPriceOverride: null,
                                }),
                              )
                            }
                          >
                            {units.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code} ({format.money(u.price)})
                              </option>
                            ))}
                          </NativeSelect>
                        ) : (
                          <span className="text-sm text-muted-foreground">{unit.code}</span>
                        )}

                        <div className="ml-auto flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDiscountTarget(line.lineId);
                            }}
                          >
                            <PercentIcon className="size-3.5" />
                            {t("lineDiscount")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-touch"
                            aria-label={t("removeLine")}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDraft((prev) => removeCartLine(prev, line.lineId));
                            }}
                          >
                            <Trash2Icon className="size-4" />
                          </Button>
                        </div>
                      </div>

                      {/* Stock and batch hint (F1-03) */}
                      <div className="border-t pt-2" onClick={(e) => e.stopPropagation()}>
                        <StockHint
                          item={line.item}
                          unitId={line.unitId}
                          quantity={line.quantity}
                          batchId={line.batchId}
                          batchExpiryEnabled={modules.batchExpiry}
                          onBatchChange={(batchId) =>
                            setDraft((prev) => updateCartLine(prev, line.lineId, { batchId }))
                          }
                          onDefaultBatchResolved={(batchId) =>
                            setDraft((prev) => updateCartLine(prev, line.lineId, { batchId }))
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Right: Customer, Totals & Payment Actions */}
        <div className="flex flex-col gap-3">
          <Card>
            <CardContent className="p-3">
              {draft.customer ? (
                <div className="space-y-2" data-testid="attached-customer">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <UserIcon className="size-4 shrink-0 text-primary" />
                        <span className="truncate font-semibold">{draft.customer.name}</span>
                        {draft.customer.group ? <Badge>{draft.customer.group.name}</Badge> : null}
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">
                        {draft.customer.phone}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setCustomerOpen(true)}
                      >
                        {t("changeCustomer")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("removeCustomer")}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            heldDirty: prev.heldSaleId ? true : prev.heldDirty,
                            customer: null,
                          }))
                        }
                      >
                        <XIcon className="size-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 tabular text-xs text-muted-foreground">
                    {loyaltyOn ? (
                      <span>
                        {t("customerPoints", {
                          points: format.number(draft.customer.loyalty_points, 0),
                        })}
                      </span>
                    ) : null}
                    {isPositiveDecimal(draft.customer.due_balance, MONEY_PLACES) ? (
                      <span className="font-semibold text-destructive">
                        {t("customerDue", { amount: format.money(draft.customer.due_balance) })}
                      </span>
                    ) : null}
                    {isPositiveDecimal(draft.customer.store_credit_balance, MONEY_PLACES) ? (
                      <span className="text-success-text">
                        {t("customerStoreCredit", {
                          amount: format.money(draft.customer.store_credit_balance),
                        })}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between"
                  onClick={() => setCustomerOpen(true)}
                  data-testid="attach-customer-btn"
                >
                  <span className="flex items-center gap-2">
                    <UserIcon className="size-4" />
                    {t("attachCustomer")}
                  </span>
                  <kbd className="font-mono text-xs text-muted-foreground">
                    {formatShortcut("Alt+C")}
                  </kbd>
                </Button>
              )}
            </CardContent>
          </Card>

          <Card data-testid="coupon-box">
            <CardContent className="space-y-2 p-3">
              {draft.couponCode ? (
                <div className="space-y-1">
                  <div
                    className="flex items-center justify-between gap-2 rounded-md border border-success-border bg-success-soft px-2.5 py-1.5 text-xs text-success-text"
                    data-testid="applied-coupon"
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <TagIcon className="size-3.5 shrink-0" />
                      <span className="font-mono">{draft.couponCode}</span>
                      {couponNotice ? <span>· {couponNotice.promotionName}</span> : null}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label={t("removeCoupon")}
                      data-testid="remove-coupon-btn"
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          heldDirty: prev.heldSaleId ? true : prev.heldDirty,
                          couponCode: null,
                        }));
                        setCouponNotice(null);
                        setCouponError(null);
                      }}
                    >
                      <XIcon className="size-3.5" />
                    </Button>
                  </div>
                  {couponNotice?.estimatedDiscount ? (
                    <p className="text-xs text-success-text" data-testid="coupon-estimate">
                      {t("couponEstimatedDiscount", {
                        amount: format.money(couponNotice.estimatedDiscount),
                      })}
                    </p>
                  ) : null}
                </div>
              ) : (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const normalized = normalizeCouponCode(couponInput);
                    if (!normalized || validateCoupon.isPending) return;
                    setCouponError(null);
                    validateCoupon.mutate(normalized);
                  }}
                >
                  <Input
                    aria-label={t("couponLabel")}
                    placeholder={t("couponPlaceholder")}
                    maxLength={50}
                    className="h-9 flex-1 font-mono text-xs uppercase"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value);
                      setCouponError(null);
                    }}
                    data-testid="coupon-input"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={!couponInput.trim() || validateCoupon.isPending}
                    data-testid="apply-coupon-btn"
                  >
                    {t("apply")}
                  </Button>
                </form>
              )}
              {couponError ? (
                <p
                  className="text-xs font-medium text-destructive"
                  role="alert"
                  data-testid="coupon-error"
                >
                  {couponError}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card data-testid="pos-totals">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("totalsTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t("subtotal")}</dt>
                  <dd className="tabular">
                    {previewData ? format.money(previewData.subtotal) : format.money("0.00")}
                  </dd>
                </div>
                {previewData && isPositiveDecimal(previewData.discount_total, MONEY_PLACES) ? (
                  <div className="flex justify-between text-success-text">
                    <dt>{t("discount")}</dt>
                    <dd className="tabular">−{format.money(previewData.discount_total)}</dd>
                  </div>
                ) : null}
                {(previewData?.promotions?.length ?? 0) > 0 ? (
                  <div
                    className="space-y-1 rounded-md bg-success-soft/60 px-2.5 py-2 text-xs text-success-text"
                    data-testid="applied-promotions"
                  >
                    <div className="font-semibold">{t("appliedOffersLabel")}</div>
                    {previewData!.promotions.map((promo) => (
                      <div key={promo.promotion_id} className="flex justify-between gap-2">
                        <span className="truncate">{promo.name}</span>
                        <span className="tabular font-medium">
                          −{format.money(promo.discount_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {previewData && isPositiveDecimal(previewData.sd_total, MONEY_PLACES) ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("sd")}</dt>
                    <dd className="tabular">{format.money(previewData.sd_total)}</dd>
                  </div>
                ) : null}
                {previewData && isPositiveDecimal(previewData.tax_total, MONEY_PLACES) ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("vat")}</dt>
                    <dd className="tabular">{format.money(previewData.tax_total)}</dd>
                  </div>
                ) : null}
                {previewData && isPositiveDecimal(previewData.service_charge, MONEY_PLACES) ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("serviceCharge")}</dt>
                    <dd className="tabular">{format.money(previewData.service_charge)}</dd>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between border-t pt-2.5">
                  <dt className="text-base font-bold">{t("grandTotal")}</dt>
                  <dd className="tabular text-2xl font-bold" data-testid="pos-grand-total">
                    {previewData ? format.money(previewData.grand_total) : format.money("0.00")}
                  </dd>
                </div>
              </dl>

              {preview.isError ? (
                <ErrorAlert error={preview.error} onRetry={() => preview.refetch()} />
              ) : null}

              {(previewData?.warnings?.length ?? 0) > 0 ? (
                <ul className="space-y-1.5" data-testid="preview-warnings">
                  {previewData!.warnings.map((w, idx) => (
                    <li
                      key={`${w.code}-${idx}`}
                      role="status"
                      className="flex items-start gap-2 rounded-md bg-warning-soft px-2.5 py-2 text-xs font-medium text-warning-text"
                    >
                      <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <span>{warningText(w.code, w.message)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={draft.lines.length === 0}
                  onClick={() => setDiscountTarget("bill")}
                >
                  <PercentIcon className="size-3.5" />
                  {t("billDiscount")}
                  <kbd className="font-mono text-[10px] text-muted-foreground">
                    {formatShortcut("Alt+D")}
                  </kbd>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBuyerOpen(true)}
                >
                  <FileTextIcon className="size-3.5" />
                  {t("buyerDetails")}
                  <kbd className="font-mono text-[10px] text-muted-foreground">
                    {formatShortcut("Alt+B")}
                  </kbd>
                </Button>
              </div>

              <div className="grid grid-cols-[auto_1fr] gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="touch"
                  disabled={draft.lines.length === 0 || holdMutation.isPending}
                  onClick={triggerHold}
                  data-testid="hold-btn"
                >
                  <PauseCircleIcon className="size-4" />
                  {t("holdBill")}
                  <kbd className="font-mono text-xs text-muted-foreground">
                    {formatShortcut("F6")}
                  </kbd>
                </Button>
                <Button
                  type="button"
                  size="touch"
                  disabled={!canPay}
                  onClick={openPay}
                  data-testid="pay-btn"
                >
                  {t("pay")}
                  <kbd className="font-mono text-xs opacity-80">{formatShortcut("F9")}</kbd>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Dialogs */}
      {checking ? <StockCheckDialog onClose={() => setChecking(false)} /> : null}
      {cashOpen && shiftId ? (
        <CashDialog shiftId={shiftId} onClose={() => setCashOpen(false)} />
      ) : null}

      {pendingWeighted ? (
        <WeightPromptDialog
          item={pendingWeighted.item}
          unitCode={lineUnitInfo(pendingWeighted.item, pendingWeighted.unitId).code}
          onConfirm={handleWeightedConfirm}
          onClose={() => setPendingWeighted(null)}
        />
      ) : null}

      {discountTarget === "bill" ? (
        <DiscountDialog
          scope="bill"
          initialDiscount={draft.billDiscount}
          maxDiscountPercent={maxDiscountPercent}
          onSave={({ discount }) => {
            setDraft((prev) => ({
              ...prev,
              heldDirty: prev.heldSaleId ? true : prev.heldDirty,
              billDiscount: discount,
            }));
            setDiscountTarget(null);
          }}
          onClose={() => setDiscountTarget(null)}
        />
      ) : discountLine ? (
        <DiscountDialog
          scope="line"
          subject={displayName(discountLine.item, locale)}
          initialDiscount={discountLine.discount}
          maxDiscountPercent={maxDiscountPercent}
          canPriceOverride={allowPriceOverride}
          currentPrice={lineUnitInfo(discountLine.item, discountLine.unitId).price}
          initialPriceOverride={discountLine.unitPriceOverride}
          onSave={({ discount, priceOverride }) => {
            setDraft((prev) =>
              updateCartLine(prev, discountLine.lineId, {
                discount,
                unitPriceOverride: priceOverride,
              }),
            );
            setDiscountTarget(null);
          }}
          onClose={() => setDiscountTarget(null)}
        />
      ) : null}

      {customerOpen ? (
        <CustomerAttachDialog
          selectedId={draft.customer?.id ?? null}
          onSelect={(customer) => {
            setDraft((prev) => ({
              ...withRequestId(prev),
              heldDirty: prev.heldSaleId ? true : prev.heldDirty,
              customer,
            }));
            setCustomerOpen(false);
          }}
          onClose={() => setCustomerOpen(false)}
        />
      ) : null}

      {buyerOpen ? (
        <BuyerDetailsDialog
          initialBuyer={draft.buyer}
          initialNote={draft.note}
          onSave={(buyer, note) => {
            setDraft((prev) => ({
              ...withRequestId(prev),
              heldDirty: prev.heldSaleId ? true : prev.heldDirty,
              buyer,
              note,
            }));
            setBuyerOpen(false);
          }}
          onClose={() => setBuyerOpen(false)}
        />
      ) : null}

      {recallOpen ? (
        <RecallDialog
          onRecall={(sale) => {
            const loaded = draftFromHeldSale(sale);
            setDraft(loaded);
            setSelectedLineId(loaded.lines[0]?.lineId ?? null);
            setStatusMessage(t("billRecalled"));
            setRecallOpen(false);
          }}
          onClose={() => setRecallOpen(false)}
        />
      ) : null}

      {payOpen && previewData ? (
        <PaymentDialog
          draft={withRequestId(draft)}
          grandTotal={previewData.grand_total}
          enabledModules={enabledModules}
          onCompleted={async (sale) => {
            setPayOpen(false);
            await clearDraft();
            setSelectedLineId(null);
            setCouponNotice(null);
            setCouponError(null);
            setCompletedSale(sale);
            printReceiptMutation.reset();
            openDrawerMutation.reset();
            const hw = loadHardwareSettings();
            if (hw.autoPrint && isServiceConfigured(hw)) {
              printReceiptMutation.mutate(sale.id);
            }
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: salesKeys.all }),
              queryClient.invalidateQueries({ queryKey: customerKeys.all }),
              queryClient.invalidateQueries({ queryKey: ["stock", "lookup"] }),
            ]);
          }}
          onShiftRequired={refreshMe}
          onClose={() => setPayOpen(false)}
        />
      ) : null}

      <ConfirmDialog
        open={clearConfirm}
        onOpenChange={setClearConfirm}
        title={t("clearCartTitle")}
        description={t("clearCartConfirm")}
        confirmLabel={t("clearCart")}
        destructive
        onConfirm={async () => {
          setClearConfirm(false);
          await clearDraft();
          setSelectedLineId(null);
          setCouponNotice(null);
          setCouponError(null);
          setStatusMessage(null);
        }}
      />

      {completedSale ? (
        <Dialog open onOpenChange={(open) => !open && setCompletedSale(null)}>
          <DialogContent
            closeLabel={common("close")}
            className="sm:max-w-md"
            data-testid="sale-completed"
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-success-text">
                <CheckCircle2Icon className="size-5" />
                {t("saleCompletedTitle")}
              </DialogTitle>
              <DialogDescription>
                {t("billNumberLabel", { billNo: completedSale.bill_no ?? "—" })}
              </DialogDescription>
            </DialogHeader>
            <dl className="space-y-1.5 rounded-md border p-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("grandTotal")}</dt>
                <dd className="tabular font-bold">{format.money(completedSale.grand_total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("paidTotal")}</dt>
                <dd className="tabular">{format.money(completedSale.paid_total)}</dd>
              </div>
              {isPositiveDecimal(completedSale.change_given, MONEY_PLACES) ? (
                <div className="flex justify-between text-base font-bold text-success-text">
                  <dt>{t("change")}</dt>
                  <dd className="tabular">{format.money(completedSale.change_given)}</dd>
                </div>
              ) : null}
            </dl>
            {printReceiptMutation.isError ? (
              <ErrorAlert error={printReceiptMutation.error} />
            ) : null}
            {openDrawerMutation.isError ? <ErrorAlert error={openDrawerMutation.error} /> : null}
            <DialogFooter className="flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={printReceiptMutation.isPending}
                onClick={() => printReceiptMutation.mutate(completedSale.id)}
                data-testid="print-receipt-btn"
              >
                <PrinterIcon className="size-4" />
                {printReceiptMutation.isPending ? tHw("printing") : tHw("printReceipt")}
              </Button>
              {isServiceConfigured(loadHardwareSettings()) ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={openDrawerMutation.isPending}
                  onClick={() => openDrawerMutation.mutate()}
                >
                  {tHw("openDrawer")}
                </Button>
              ) : null}
              <Button asChild variant="outline">
                <Link href="/pos/sales">{t("todaySales")}</Link>
              </Button>
              <Button type="button" autoFocus size="touch" onClick={() => setCompletedSale(null)}>
                {t("newSale")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {printPreview ? (
        <ReceiptPreviewDialog result={printPreview} onClose={() => setPrintPreview(null)} />
      ) : null}

      {holdApproval.dialog}
    </div>
  );
}
