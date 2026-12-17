"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { ReceiptPreviewDialog } from "@/components/sales/receipt-print-view";
import { SaleDetailPanel, saleStatusVariant } from "@/components/sales/sale-detail-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { ApiError, isApiError } from "@/lib/api/errors";
import { printSaleReceipt, type PrintSaleResult } from "@/lib/hardware/print-client";
import { useNumberFormat } from "@/lib/number-format";
import { useMe } from "@/lib/session/me";
import { todayInTimeZone, type PaymentOut, type SaleOut } from "@/lib/terminal/pos-cart";
import {
  salesKeys,
  useSaleDetail,
  useSalesList,
  type SaleStatusFilter,
} from "@/lib/terminal/sales-api";
import { cn } from "@/lib/utils";

/**
 * PG-41 · Today's sales (`/pos/sales`, F1-05):
 * Cashier's bills for today, bill detail, void (while shift open, with approval) and mark a
 * card/MFS payment failed (with approval, D-042).
 */
export function TodaySalesPage() {
  const t = useTranslations("posSales");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const openShiftId = me?.context?.open_shift_id ?? null;
  const today = useMemo(
    () => todayInTimeZone(me?.context?.shop.timezone),
    [me?.context?.shop.timezone],
  );

  const [queryText, setQueryText] = useState("");
  const [status, setStatus] = useState<"" | SaleStatusFilter>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<SaleOut | null>(null);
  const [failTarget, setFailTarget] = useState<PaymentOut | null>(null);
  const [printPreview, setPrintPreview] = useState<PrintSaleResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const sales = useSalesList(
    {
      mine: true,
      date_from: today,
      status: status || undefined,
      q: queryText.trim() || undefined,
    },
    Boolean(me?.context),
  );

  const rows = useMemo(() => sales.data?.pages.flatMap((page) => page.results) ?? [], [sales.data]);

  const activeId = selectedId ?? rows[0]?.id ?? null;
  const detail = useSaleDetail(activeId);

  const voidApproval = useApproval(
    "void_sale",
    voidTarget ? { type: "sale", id: voidTarget.id } : undefined,
  );
  const voidMutation = useMutation({
    mutationFn: ({ saleId, reason }: { saleId: string; reason: string }) =>
      voidApproval.run((approvalId) =>
        call(
          api.POST("/api/v1/sales/{sale_id}/void", {
            params: { path: { sale_id: saleId } },
            body: { reason, approval_id: approvalId ?? null },
          }),
        ),
      ),
    onSuccess: async () => {
      setVoidTarget(null);
      setFeedback(t("saleVoided"));
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  const failApproval = useApproval(
    "payment_failed",
    failTarget ? { type: "payment", id: failTarget.id } : undefined,
  );
  const failMutation = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      failApproval.run((approvalId) =>
        call(
          api.PATCH("/api/v1/payments/{payment_id}", {
            params: { path: { payment_id: paymentId } },
            body: {
              verification_status: "failed",
              reason,
              ...(approvalId ? { approval_id: approvalId } : {}),
            },
          }),
        ),
      ),
    onSuccess: async () => {
      setFailTarget(null);
      setFeedback(t("paymentMarkedFailed"));
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  const reprintMutation = useMutation({
    mutationFn: (saleId: string) => printSaleReceipt(saleId, { allowDrawer: false }),
    onSuccess: async (result) => {
      setPrintPreview(result);
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  const statusLabel = (value: string) => {
    switch (value) {
      case "completed":
        return t("status_completed");
      case "voided":
        return t("status_voided");
      case "held":
        return t("status_held");
      case "partially_returned":
        return t("status_partially_returned");
      case "returned":
        return t("status_returned");
      default:
        return value;
    }
  };

  const rawVoidError: unknown = voidMutation.error;
  const voidError =
    voidMutation.isError && !isApprovalCancelled(rawVoidError)
      ? isApiError(rawVoidError, "SALE_NOT_VOIDABLE")
        ? new ApiError({
            status: rawVoidError.status,
            code: "SALE_NOT_VOIDABLE",
            message: t("saleNotVoidable"),
          })
        : rawVoidError
      : undefined;

  const rawFailError: unknown = failMutation.error;
  const failError =
    failMutation.isError && !isApprovalCancelled(rawFailError)
      ? isApiError(rawFailError, "CONFLICT")
        ? new ApiError({
            status: rawFailError.status,
            code: "CONFLICT",
            message: t("paymentFailConflict"),
          })
        : rawFailError
      : undefined;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader
        title={t("title")}
        description={t("subtitle", { date: today })}
        actions={
          <Button asChild variant="outline" size="touch">
            <Link href="/pos">
              <ArrowLeftIcon className="size-4" />
              {t("backToPos")}
            </Link>
          </Button>
        }
      />

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="max-w-xs"
          aria-label={t("searchBill")}
          placeholder={t("searchBillPlaceholder")}
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
        />
        <NativeSelect
          aria-label={t("statusFilter")}
          className="w-48"
          value={status}
          onChange={(e) => setStatus(e.target.value as "" | SaleStatusFilter)}
        >
          <option value="">{t("allStatuses")}</option>
          <option value="completed">{t("status_completed")}</option>
          <option value="voided">{t("status_voided")}</option>
          <option value="held">{t("status_held")}</option>
          <option value="partially_returned">{t("status_partially_returned")}</option>
          <option value="returned">{t("status_returned")}</option>
        </NativeSelect>
      </div>

      {feedback ? (
        <Alert role="status" data-testid="sales-feedback">
          {feedback}
        </Alert>
      ) : null}

      {sales.isError ? <ErrorAlert error={sales.error} onRetry={() => sales.refetch()} /> : null}
      {reprintMutation.isError ? <ErrorAlert error={reprintMutation.error} /> : null}

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        {/* Sales list */}
        <Card>
          <CardContent className="p-0">
            {sales.isPending ? (
              <p className="p-4 text-sm text-muted-foreground">{common("loading")}</p>
            ) : rows.length === 0 ? (
              <p
                className="p-6 text-center text-sm text-muted-foreground"
                data-testid="sales-empty"
              >
                {t("noSales")}
              </p>
            ) : (
              <div>
                <ul className="divide-y" data-testid="sales-list">
                  {rows.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(row.id);
                          setFeedback(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-muted/50",
                          activeId === row.id && "bg-primary/10",
                        )}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold">
                              {row.bill_no ?? t("noBillNo")}
                            </span>
                            <Badge variant={saleStatusVariant(row.status)}>
                              {statusLabel(row.status)}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {row.sold_at
                              ? dates.dateTime(new Date(row.sold_at), { timeStyle: "short" })
                              : t("notCompleted")}
                            {row.customer ? ` · ${row.customer.name}` : ""}
                          </p>
                        </div>
                        <span className="shrink-0 tabular font-semibold">
                          {format.money(row.grand_total)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {sales.hasNextPage ? (
                  <div className="border-t p-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      disabled={sales.isFetchingNextPage}
                      onClick={() => sales.fetchNextPage()}
                    >
                      {sales.isFetchingNextPage ? common("loading") : t("loadMore")}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Selected sale detail */}
        <Card>
          <CardContent className="p-4">
            {!activeId ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{t("selectSale")}</p>
            ) : detail.isPending ? (
              <p className="py-8 text-center text-sm text-muted-foreground">{common("loading")}</p>
            ) : detail.isError ? (
              <ErrorAlert error={detail.error} onRetry={() => detail.refetch()} />
            ) : (
              <SaleDetailPanel
                sale={detail.data}
                canVoid={
                  detail.data.status === "completed" &&
                  Boolean(openShiftId) &&
                  detail.data.shift_id === openShiftId
                }
                onVoid={(sale) => {
                  setFeedback(null);
                  voidMutation.reset();
                  setVoidTarget(sale);
                }}
                onMarkPaymentFailed={(payment) => {
                  setFeedback(null);
                  failMutation.reset();
                  setFailTarget(payment);
                }}
                onReprint={(sale) => {
                  setFeedback(null);
                  reprintMutation.mutate(sale.id);
                }}
                reprinting={reprintMutation.isPending}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Void confirmation + reason */}
      <ConfirmDialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setVoidTarget(null);
            voidMutation.reset();
          }
        }}
        title={t("voidTitle")}
        description={
          voidTarget
            ? t("voidConfirm", {
                billNo: voidTarget.bill_no ?? "—",
                total: format.money(voidTarget.grand_total),
              })
            : undefined
        }
        reasonLabel={t("voidReason")}
        confirmLabel={t("voidSale")}
        destructive
        pending={voidMutation.isPending}
        error={voidError}
        onConfirm={(reason) => {
          if (voidTarget) voidMutation.mutate({ saleId: voidTarget.id, reason });
        }}
      />

      {/* Mark payment failed confirmation + reason */}
      <ConfirmDialog
        open={Boolean(failTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setFailTarget(null);
            failMutation.reset();
          }
        }}
        title={t("failPaymentTitle")}
        description={
          failTarget
            ? t("failPaymentConfirm", {
                method: failTarget.method.toUpperCase(),
                amount: format.money(failTarget.amount),
              })
            : undefined
        }
        reasonLabel={t("failReason")}
        confirmLabel={t("markFailed")}
        destructive
        pending={failMutation.isPending}
        error={failError}
        onConfirm={(reason) => {
          if (failTarget) failMutation.mutate({ paymentId: failTarget.id, reason });
        }}
      />

      {printPreview ? (
        <ReceiptPreviewDialog result={printPreview} onClose={() => setPrintPreview(null)} />
      ) : null}

      {voidApproval.dialog}
      {failApproval.dialog}
    </div>
  );
}
