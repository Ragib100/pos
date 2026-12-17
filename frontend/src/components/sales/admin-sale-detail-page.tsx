"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { isApprovalCancelled, useApproval } from "@/components/approvals/approval-dialog";
import { ReceiptPreviewDialog } from "@/components/sales/receipt-print-view";
import { SaleDetailPanel } from "@/components/sales/sale-detail-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorAlert } from "@/components/shared/error-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { ApiError, isApiError } from "@/lib/api/errors";
import { printSaleReceipt, type PrintSaleResult } from "@/lib/hardware/print-client";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import type { PaymentOut, SaleOut } from "@/lib/terminal/pos-cart";
import { salesKeys, useSaleDetail } from "@/lib/terminal/sales-api";

/**
 * PG-47 · Bill detail (`/admin/sales/[saleId]`, F2-05):
 * Reuses `SaleDetailPanel` with manager/owner void (`void_sale`) and mark-payment-failed
 * (`payment_failed`) approval flows.
 */
export function AdminSaleDetailPage({ saleId }: { saleId: string }) {
  const t = useTranslations("adminSales");
  const tPos = useTranslations("posSales");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const detail = useSaleDetail(saleId);
  const [voidTarget, setVoidTarget] = useState<SaleOut | null>(null);
  const [failTarget, setFailTarget] = useState<PaymentOut | null>(null);
  const [printPreview, setPrintPreview] = useState<PrintSaleResult | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const voidApproval = useApproval(
    "void_sale",
    voidTarget ? { type: "sale", id: voidTarget.id } : undefined,
  );
  const voidMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      voidApproval.run((approvalId) =>
        call(
          api.POST("/api/v1/sales/{sale_id}/void", {
            params: { path: { sale_id: id } },
            body: { reason, approval_id: approvalId ?? null },
          }),
        ),
      ),
    onSuccess: async () => {
      setVoidTarget(null);
      setFeedback(tPos("saleVoided"));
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
      setFeedback(tPos("paymentMarkedFailed"));
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  const reprintMutation = useMutation({
    mutationFn: (id: string) => printSaleReceipt(id, { allowDrawer: false }),
    onSuccess: async (result) => {
      setPrintPreview(result);
      await queryClient.invalidateQueries({ queryKey: salesKeys.all });
    },
  });

  const rawVoidError: unknown = voidMutation.error;
  const voidError =
    voidMutation.isError && !isApprovalCancelled(rawVoidError)
      ? isApiError(rawVoidError, "SALE_NOT_VOIDABLE")
        ? new ApiError({
            status: rawVoidError.status,
            code: "SALE_NOT_VOIDABLE",
            message: tPos("saleNotVoidable"),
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
            message: tPos("paymentFailConflict"),
          })
        : rawFailError
      : undefined;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/sales"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          {t("backToSales")}
        </Link>
        {detail.data && can(me, "shift.view_all") ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/shifts/${detail.data.shift_id}`}>{t("viewShift")}</Link>
          </Button>
        ) : null}
      </div>

      {feedback ? (
        <Alert variant="success" role="status" data-testid="admin-sale-feedback">
          {feedback}
        </Alert>
      ) : null}
      {reprintMutation.isError ? <ErrorAlert error={reprintMutation.error} /> : null}

      {detail.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : detail.isError ? (
        <ErrorAlert error={detail.error} onRetry={() => detail.refetch()} />
      ) : (
        <Card>
          <CardContent className="p-5">
            <SaleDetailPanel
              sale={detail.data}
              canVoid={detail.data.status === "completed"}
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
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setVoidTarget(null);
            voidMutation.reset();
          }
        }}
        title={tPos("voidTitle")}
        description={
          voidTarget
            ? tPos("voidConfirm", {
                billNo: voidTarget.bill_no ?? "—",
                total: format.money(voidTarget.grand_total),
              })
            : undefined
        }
        reasonLabel={tPos("voidReason")}
        confirmLabel={tPos("voidSale")}
        destructive
        pending={voidMutation.isPending}
        error={voidError}
        onConfirm={(reason) => {
          if (voidTarget) voidMutation.mutate({ id: voidTarget.id, reason });
        }}
      />

      <ConfirmDialog
        open={Boolean(failTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setFailTarget(null);
            failMutation.reset();
          }
        }}
        title={tPos("failPaymentTitle")}
        description={
          failTarget
            ? tPos("failPaymentConfirm", {
                method: failTarget.method.toUpperCase(),
                amount: format.money(failTarget.amount),
              })
            : undefined
        }
        reasonLabel={tPos("failReason")}
        confirmLabel={tPos("markFailed")}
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
