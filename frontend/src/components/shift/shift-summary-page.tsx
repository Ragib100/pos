"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { useMe } from "@/lib/session/me";
import {
  netCashMovement,
  PAYMENT_METHODS,
  shiftKeys,
  shiftPlace,
  useCurrentShift,
  type Shift,
} from "@/lib/terminal/shift";
import { cn } from "@/lib/utils";

import { ShiftTotals } from "./z-report";

/**
 * PG-42 · Shift summary (`/pos/summary`, F1-07, FR-SH-03):
 * Cashier's live end-of-shift summary (sales count & total, totals by payment method,
 * returns, voids, cash in/out) with Refresh and a link to Close shift (PG-36).
 * Never shows profit (M7 exit criteria) or expected cash (blind cash count, D-038).
 */
export function ShiftSummaryPage() {
  const t = useTranslations("shift");
  const { data: me } = useMe();
  const current = useCurrentShift();
  const place = shiftPlace(current.data, me?.context?.register?.id);

  if (current.isPending) {
    return <p className="text-sm text-muted-foreground">{t("checking")}</p>;
  }
  if (current.isError) {
    return <ErrorAlert error={current.error} onRetry={() => current.refetch()} />;
  }
  if (place === "none" || !current.data) {
    return (
      <div className="mx-auto max-w-md space-y-4" data-testid="summary-no-shift">
        <Alert>{t("noOpenShift")}</Alert>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="touch">
            <Link href="/pos/shift/open">{t("openButton")}</Link>
          </Button>
          <Button asChild variant="outline" size="touch">
            <Link href="/pos">{t("backToPos")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <OpenShiftSummary shift={current.data} elsewhere={place === "elsewhere"} />;
}

function OpenShiftSummary({ shift, elsewhere }: { shift: Shift; elsewhere: boolean }) {
  const t = useTranslations("shift");
  const tSale = useTranslations("posSale");
  const format = useNumberFormat();
  const dates = useFormatter();

  const summary = useQuery({
    queryKey: shiftKeys.summary(shift.id),
    queryFn: () =>
      call(
        api.GET("/api/v1/shifts/{shift_id}/summary", { params: { path: { shift_id: shift.id } } }),
      ),
    staleTime: 0,
  });

  const methodLabel = (code: string) =>
    (PAYMENT_METHODS as readonly string[]).includes(code)
      ? t(`method_${code as (typeof PAYMENT_METHODS)[number]}`)
      : code;

  const openedTime = dates.dateTime(new Date(shift.opened_at), {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const data = summary.data;
  const netCash = data ? netCashMovement(data) : "0.00";

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title={t("summaryPageTitle")}
        description={t("summaryPageSubtitle", {
          register: shift.register.name,
          branch: shift.branch.name,
          time: openedTime,
        })}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="touch"
              disabled={summary.isFetching}
              onClick={() => summary.refetch()}
              data-testid="refresh-summary-btn"
            >
              <RefreshCwIcon className={cn("size-4", summary.isFetching && "animate-spin")} />
              {t("refreshSummary")}
            </Button>
            <Button asChild variant="outline" size="touch">
              <Link href="/pos">
                <ArrowLeftIcon className="size-4" />
                {t("backToPos")}
              </Link>
            </Button>
            <Button asChild size="touch" data-testid="close-shift-link">
              <Link href="/pos/shift/close">{tSale("closeShift")}</Link>
            </Button>
          </>
        }
      />

      {elsewhere ? (
        <Alert>
          {t("openElsewhere", {
            register: shift.register.name,
            branch: shift.branch.name,
            time: openedTime,
          })}
        </Alert>
      ) : null}

      {summary.isError ? (
        <ErrorAlert error={summary.error} onRetry={() => summary.refetch()} />
      ) : summary.isPending || !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            data-testid="shift-summary-cards"
          >
            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("summaryCardsSales")}</div>
                <div className="tabular text-2xl font-bold" data-testid="summary-sales-total">
                  {format.money(data.sales_total)}
                </div>
                <div className="text-xs text-muted-foreground" data-testid="summary-sales-count">
                  {t("summaryCardsBills", { count: data.sales_count })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("summaryCardsReturns")}</div>
                <div className="tabular text-2xl font-bold" data-testid="summary-returns-total">
                  {format.money(data.returns_total)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">
                  {t("voids", { count: data.voids_count })}
                </div>
                <div className="tabular text-2xl font-bold" data-testid="summary-voids-total">
                  {format.money(data.voids_total)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-1 py-4">
                <div className="text-xs text-muted-foreground">{t("summaryCardsCashFlow")}</div>
                <div className="tabular text-2xl font-bold" data-testid="summary-cash-net">
                  {netCash.startsWith("-") ? "−" : "+"}
                  {format.money(netCash.replace(/^-/, ""))}
                </div>
                <div className="tabular text-xs text-muted-foreground">
                  +{format.money(data.cash_in)} / −{format.money(data.cash_out)}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Totals by payment method */}
            <Card>
              <CardHeader>
                <CardTitle>{t("byPaymentMethod")}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.by_payment_method.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("noPaymentsYet")}</p>
                ) : (
                  <dl className="divide-y text-sm" data-testid="summary-by-method">
                    {data.by_payment_method.map((row) => (
                      <div
                        key={row.method}
                        className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
                      >
                        <dt className="font-medium">{methodLabel(row.method)}</dt>
                        <dd className="tabular font-semibold">{format.money(row.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </CardContent>
            </Card>

            {/* Complete shift breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>{t("summaryTitle")}</CardTitle>
              </CardHeader>
              <CardContent>
                <ShiftTotals summary={data} />
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button asChild variant="outline">
              <Link href="/pos/sales">{tSale("todaySales")}</Link>
            </Button>
            <Button asChild size="touch">
              <Link href="/pos/shift/close">{tSale("closeShift")}</Link>
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
