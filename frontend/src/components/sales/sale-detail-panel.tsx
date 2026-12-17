"use client";

import { PrinterIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useNumberFormat } from "@/lib/number-format";
import { isPositiveDecimal, type PaymentOut, type SaleOut } from "@/lib/terminal/pos-cart";
import { MONEY_PLACES } from "@/lib/decimal";

export function saleStatusVariant(
  status: string,
): "default" | "success" | "warning" | "destructive" {
  switch (status) {
    case "completed":
      return "success";
    case "voided":
      return "destructive";
    case "held":
    case "partially_returned":
    case "returned":
      return "warning";
    default:
      return "default";
  }
}

export function paymentStatusVariant(
  status: string,
): "default" | "success" | "warning" | "destructive" {
  switch (status) {
    case "verified":
      return "success";
    case "failed":
      return "destructive";
    case "pending":
      return "warning";
    default:
      return "default";
  }
}

/** True when a payment line can be marked failed at the counter (D-042). */
export function canMarkPaymentFailed(payment: PaymentOut): boolean {
  return (
    payment.direction === "in" &&
    payment.verification_status === "verified" &&
    payment.method !== "cash"
  );
}

/**
 * Shared bill detail view (reused by PG-41 Today's sales and future F2-05 PG-47).
 */
export function SaleDetailPanel({
  sale,
  canVoid = false,
  onVoid,
  onMarkPaymentFailed,
  onReprint,
  reprinting = false,
}: {
  sale: SaleOut;
  canVoid?: boolean;
  onVoid?: (sale: SaleOut) => void;
  onMarkPaymentFailed?: (payment: PaymentOut) => void;
  onReprint?: (sale: SaleOut) => void;
  reprinting?: boolean;
}) {
  const t = useTranslations("posSales");
  const tSale = useTranslations("posSale");
  const tHw = useTranslations("hardware");
  const locale = useLocale();
  const format = useNumberFormat();
  const dates = useFormatter();

  const statusLabel = (status: string) => {
    switch (status) {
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
        return status;
    }
  };

  const verificationLabel = (status: string) => {
    switch (status) {
      case "verified":
        return t("payment_verified");
      case "failed":
        return t("payment_failed");
      case "pending":
        return t("payment_pending");
      default:
        return t("payment_none");
    }
  };

  return (
    <div className="space-y-4" data-testid="sale-detail">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-lg font-bold">{sale.bill_no ?? t("noBillNo")}</h2>
            <Badge variant={saleStatusVariant(sale.status)}>{statusLabel(sale.status)}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {sale.sold_at
              ? dates.dateTime(new Date(sale.sold_at), { dateStyle: "medium", timeStyle: "short" })
              : t("notCompleted")}
            {" · "}
            {sale.branch.name}
            {" · "}
            {sale.register.name}
            {" · "}
            {sale.cashier.name}
            {sale.customer ? ` · ${sale.customer.name}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onReprint && sale.status !== "held" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reprinting}
              onClick={() => onReprint(sale)}
            >
              <PrinterIcon className="size-3.5" />
              {reprinting ? tHw("printing") : tHw("reprintReceipt")}
            </Button>
          ) : null}
          {canVoid && onVoid ? (
            <Button type="button" variant="destructive" size="sm" onClick={() => onVoid(sale)}>
              {t("voidSale")}
            </Button>
          ) : null}
        </div>
      </div>

      {sale.promotions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {sale.promotions.map((offer) => (
            <Badge key={offer.promotion_id} variant="success">
              {offer.name} (−{format.money(offer.discount_amount)})
            </Badge>
          ))}
        </div>
      ) : null}

      {sale.status === "voided" ? (
        <div className="rounded-md border border-destructive-border bg-destructive-soft px-3 py-2 text-sm text-destructive-text">
          <p className="font-semibold">
            {t("voidedBy", {
              name: sale.voided_by?.name ?? "—",
              time: sale.voided_at
                ? dates.dateTime(new Date(sale.voided_at), {
                    dateStyle: "short",
                    timeStyle: "short",
                  })
                : "",
            })}
          </p>
          {sale.void_reason ? <p className="text-xs">{sale.void_reason}</p> : null}
        </div>
      ) : null}

      {sale.buyer ? (
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <p className="font-semibold text-foreground">{tSale("buyerTitle")}</p>
          <p>
            {[sale.buyer.name, sale.buyer.bin ? `${tSale("buyerBin")}: ${sale.buyer.bin}` : ""]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {sale.buyer.address ? (
            <p className="text-muted-foreground">{sale.buyer.address}</p>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tSale("item")}</TableHead>
              <TableHead className="text-right">{tSale("quantity")}</TableHead>
              <TableHead className="text-right">{tSale("price")}</TableHead>
              <TableHead className="text-right">{tSale("lineTotal")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sale.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  <div className="font-medium">
                    {locale === "bn" && line.name_bn ? line.name_bn : line.name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {line.sku}
                    {line.batch ? ` · ${t("batchLabel", { batch: line.batch.batch_no })}` : ""}
                    {isPositiveDecimal(line.discount_amount, MONEY_PLACES)
                      ? ` · ${tSale("discount")}: −${format.money(line.discount_amount)}`
                      : ""}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular">
                  {format.quantity(line.quantity)} {line.unit.code}
                </TableCell>
                <TableCell className="text-right tabular">
                  {format.money(line.unit_price)}
                </TableCell>
                <TableCell className="text-right tabular font-medium">
                  {format.money(line.line_total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <dl className="space-y-1 rounded-md border p-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">{tSale("subtotal")}</dt>
          <dd className="tabular">{format.money(sale.subtotal)}</dd>
        </div>
        {isPositiveDecimal(sale.discount_total, MONEY_PLACES) ? (
          <div className="flex justify-between text-success-text">
            <dt>{tSale("discount")}</dt>
            <dd className="tabular">−{format.money(sale.discount_total)}</dd>
          </div>
        ) : null}
        {isPositiveDecimal(sale.sd_total, MONEY_PLACES) ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{tSale("sd")}</dt>
            <dd className="tabular">{format.money(sale.sd_total)}</dd>
          </div>
        ) : null}
        {isPositiveDecimal(sale.tax_total, MONEY_PLACES) ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{tSale("vat")}</dt>
            <dd className="tabular">{format.money(sale.tax_total)}</dd>
          </div>
        ) : null}
        {isPositiveDecimal(sale.service_charge, MONEY_PLACES) ? (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{tSale("serviceCharge")}</dt>
            <dd className="tabular">{format.money(sale.service_charge)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between border-t pt-2 text-base font-bold">
          <dt>{tSale("grandTotal")}</dt>
          <dd className="tabular">{format.money(sale.grand_total)}</dd>
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <dt>{tSale("paidTotal")}</dt>
          <dd className="tabular">{format.money(sale.paid_total)}</dd>
        </div>
        {isPositiveDecimal(sale.change_given, MONEY_PLACES) ? (
          <div className="flex justify-between text-xs text-muted-foreground">
            <dt>{tSale("change")}</dt>
            <dd className="tabular">{format.money(sale.change_given)}</dd>
          </div>
        ) : null}
      </dl>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t("payments")}</h3>
        {sale.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noPayments")}</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm" data-testid="sale-payments">
            {sale.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium uppercase">{payment.method}</span>
                    {payment.direction === "out" ? (
                      <Badge variant="destructive">{t("directionOut")}</Badge>
                    ) : null}
                    {payment.verification_status !== "none" ? (
                      <Badge variant={paymentStatusVariant(payment.verification_status)}>
                        {verificationLabel(payment.verification_status)}
                      </Badge>
                    ) : null}
                  </div>
                  {payment.transaction_ref ? (
                    <p className="font-mono text-xs text-muted-foreground">
                      {t("trxRef", { ref: payment.transaction_ref })}
                    </p>
                  ) : null}
                  {payment.tendered ? (
                    <p className="text-xs text-muted-foreground">
                      {t("tenderedLabel", { amount: format.money(payment.tendered) })}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <span className="tabular font-semibold">{format.money(payment.amount)}</span>
                  {onMarkPaymentFailed && canMarkPaymentFailed(payment) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onMarkPaymentFailed(payment)}
                    >
                      {t("markFailed")}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {sale.note ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium">{tSale("note")}:</span> {sale.note}
        </p>
      ) : null}
    </div>
  );
}
