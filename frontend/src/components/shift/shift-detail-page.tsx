"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { shiftKeys } from "@/lib/terminal/shift";
import { cn } from "@/lib/utils";

import { DifferenceCell, ShiftStatus } from "./shifts-page";
import { ShiftTotals, ZReportView } from "./z-report";

/** PG-38 Shift detail: cash, totals, cash movements and the frozen Z-report. */
export function ShiftDetailPage({ shiftId }: { shiftId: string }) {
  const t = useTranslations("shift");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();
  const path = { params: { path: { shift_id: shiftId } } };
  const shift = useQuery({
    queryKey: ["shifts", shiftId],
    queryFn: () => call(api.GET("/api/v1/shifts/{shift_id}", path)),
  });
  const summary = useQuery({
    queryKey: shiftKeys.summary(shiftId),
    queryFn: () => call(api.GET("/api/v1/shifts/{shift_id}/summary", path)),
  });
  const moves = useQuery({
    queryKey: shiftKeys.cashMoves(shiftId),
    queryFn: () => call(api.GET("/api/v1/shifts/{shift_id}/cash-movements", path)),
  });
  const report = useMutation({
    mutationFn: () =>
      queryClient.fetchQuery({
        queryKey: shiftKeys.zReport(shiftId),
        queryFn: () => call(api.GET("/api/v1/shifts/{shift_id}/z-report", path)),
      }),
  });
  const s = shift.data;
  const when = (iso: string | null | undefined) =>
    iso ? dates.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" }) : "";
  const closed = s?.status === "closed";

  return (
    <div>
      <Link
        href="/admin/shifts"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {t("backToShifts")}
      </Link>
      {shift.isError ? <ErrorAlert error={shift.error} onRetry={() => shift.refetch()} /> : null}
      <PageHeader
        title={s ? `${s.user.full_name} · ${s.register.name}` : t("shift")}
        description={
          s
            ? `${s.branch.name} · ${when(s.opened_at)}${s.closed_at ? ` – ${when(s.closed_at)}` : ""}`
            : undefined
        }
        actions={s ? <ShiftStatus status={s.status} /> : null}
      />
      {s ? (
        <div className="mb-6 grid gap-3 sm:grid-cols-4" data-testid="shift-cash">
          {[
            [t("openingCash"), format.money(s.opening_cash)],
            [t("expectedCash"), s.expected_cash ? format.money(s.expected_cash) : "—"],
            [t("countedCash"), s.counted_cash ? format.money(s.counted_cash) : "—"],
          ].map(([label, value]) => (
            <Card key={label}>
              <CardContent className="py-3">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="tabular text-lg font-semibold">{value}</div>
              </CardContent>
            </Card>
          ))}
          <Card>
            <CardContent className="py-3">
              <div className="text-xs text-muted-foreground">{t("difference")}</div>
              <div className="text-lg">
                {closed ? <DifferenceCell value={s.cash_difference} /> : "—"}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
      {s?.close_note ? (
        <Alert className="mb-6">{t("closeNote", { note: s.close_note })}</Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("summaryTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            {summary.isError ? (
              <ErrorAlert error={summary.error} onRetry={() => summary.refetch()} />
            ) : summary.data ? (
              <ShiftTotals summary={summary.data} />
            ) : (
              <p className="text-sm text-muted-foreground">{t("checking")}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("cashMovements")}</CardTitle>
          </CardHeader>
          <CardContent>
            {moves.isError ? (
              <ErrorAlert error={moves.error} onRetry={() => moves.refetch()} />
            ) : null}
            {moves.data?.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noCashMoves")}</p>
            ) : null}
            <ul className="divide-y text-sm" data-testid="cash-moves">
              {(moves.data ?? []).map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <span>
                    <span className="text-muted-foreground">{when(m.created_at)}</span> · {m.reason}
                  </span>
                  <span
                    className={cn(
                      "tabular font-semibold",
                      m.direction === "out" ? "text-destructive" : "text-success-text",
                    )}
                  >
                    {m.direction === "out" ? "−" : "+"}
                    {format.money(m.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>{t("zReportTitle")}</CardTitle>
          {closed ? (
            <div className="flex gap-2">
              {!report.data ? (
                <Button
                  variant="outline"
                  disabled={report.isPending}
                  onClick={() => report.mutate()}
                >
                  {t("showZ")}
                </Button>
              ) : (
                <Button variant="outline" onClick={() => window.print()}>
                  <PrinterIcon />
                  {t("printZ")}
                </Button>
              )}
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {!closed ? (
            <p className="text-sm text-muted-foreground">{t("zAfterClose")}</p>
          ) : report.data ? (
            <ZReportView report={report.data} />
          ) : null}
          {report.isError ? <ErrorAlert error={report.error} /> : null}
        </CardContent>
      </Card>
      <p className="mt-6 text-xs text-muted-foreground">{t("salesLater")}</p>
    </div>
  );
}
