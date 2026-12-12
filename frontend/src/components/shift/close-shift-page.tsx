"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOutIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { useNumberFormat } from "@/lib/number-format";
import { meQueryKey, useMe } from "@/lib/session/me";
import { PIN_PATH } from "@/lib/session/routing";
import {
  countTotal,
  DENOMINATIONS,
  differenceKind,
  pieces,
  shiftKeys,
  shiftPlace,
  useCurrentShift,
  type Counts,
  type Shift,
  type ZReport,
} from "@/lib/terminal/shift";
import { cn } from "@/lib/utils";

import { ShiftTotals, ZReportView } from "./z-report";

/** PG-36 Close shift (FR-SH-03): summary, blind cash count, then the frozen Z-report. */
export function CloseShiftPage() {
  const t = useTranslations("shift");
  const { data: me } = useMe();
  const current = useCurrentShift();
  const [closed, setClosed] = useState<{ shift: Shift; z_report: ZReport } | null>(null);
  const place = shiftPlace(current.data, me?.context?.register?.id);

  if (closed) return <ClosedShift shift={closed.shift} report={closed.z_report} />;
  if (current.isPending) return <p className="text-sm text-muted-foreground">{t("checking")}</p>;
  if (current.isError)
    return <ErrorAlert error={current.error} onRetry={() => current.refetch()} />;
  if (place === "none" || !current.data) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <Alert>{t("noOpenShift")}</Alert>
        <Button asChild size="touch">
          <Link href="/pos/shift/open">{t("openButton")}</Link>
        </Button>
      </div>
    );
  }
  return <CloseForm shift={current.data} elsewhere={place === "elsewhere"} onClosed={setClosed} />;
}

function CloseForm({
  shift,
  elsewhere,
  onClosed,
}: {
  shift: Shift;
  elsewhere: boolean;
  onClosed: (result: { shift: Shift; z_report: ZReport }) => void;
}) {
  const t = useTranslations("shift");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const [byNotes, setByNotes] = useState(true);
  const [counts, setCounts] = useState<Counts>({});
  const [total, setTotal] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [missing, setMissing] = useState(false);
  const summary = useQuery({
    queryKey: shiftKeys.summary(shift.id),
    queryFn: () =>
      call(
        api.GET("/api/v1/shifts/{shift_id}/summary", { params: { path: { shift_id: shift.id } } }),
      ),
  });
  const counted = byNotes ? countTotal(counts) : total;
  const close = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/shifts/{shift_id}/close", {
          params: { path: { shift_id: shift.id } },
          body: { counted_cash: counted ?? "0", note: note.trim() },
        }),
      ),
    onSuccess: async (result) => {
      setConfirming(false);
      onClosed(result);
      queryClient.setQueryData(shiftKeys.current, null);
      await queryClient.invalidateQueries({ queryKey: meQueryKey });
    },
    onError: () => setConfirming(false),
  });

  return (
    <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("summaryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {elsewhere ? (
            <Alert variant="destructive" className="mb-3">
              {t("closingElsewhere", { register: shift.register.name, branch: shift.branch.name })}
            </Alert>
          ) : null}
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
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>{t("countTitle")}</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={() => setByNotes(!byNotes)}>
            {byNotes ? t("enterTotal") : t("countNotes")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("countHint")}</p>
          {byNotes ? (
            <div className="grid grid-cols-2 gap-2" data-testid="note-count">
              {DENOMINATIONS.map((note) => {
                const n = pieces(counts[note]);
                return (
                  <label key={note} className="flex items-center gap-2 text-sm">
                    <span className="w-14 text-right tabular font-semibold">
                      {format.money(String(note))}
                    </span>
                    <span aria-hidden>×</span>
                    <Input
                      inputMode="numeric"
                      aria-label={t("piecesOf", { note: format.money(String(note)) })}
                      aria-invalid={n === null}
                      className={cn("h-10 w-20", n === null && "border-destructive")}
                      value={counts[note] ?? ""}
                      onChange={(e) => {
                        setMissing(false);
                        setCounts({
                          ...counts,
                          [note]: e.target.value.replace(/[০-৯]/g, (d) =>
                            String("০১২৩৪৫৬৭৮৯".indexOf(d)),
                          ),
                        });
                      }}
                    />
                  </label>
                );
              })}
            </div>
          ) : (
            <Field label={t("countedCash")} required>
              {(props) => (
                <MoneyInput
                  {...props}
                  className="h-12 text-xl"
                  value={total}
                  onValueChange={(value) => {
                    setMissing(false);
                    setTotal(value);
                  }}
                />
              )}
            </Field>
          )}
          <div className="flex items-baseline justify-between border-t pt-3">
            <span className="font-medium">{t("countedCash")}</span>
            <span className="tabular text-2xl font-bold" data-testid="counted-total">
              {counted === null ? "—" : format.money(counted)}
            </span>
          </div>
          {byNotes && counted === null ? (
            <Alert variant="destructive">{t("wholePieces")}</Alert>
          ) : null}
          {missing ? <Alert variant="destructive">{t("countRequired")}</Alert> : null}
          <Field label={t("note")}>
            {(props) => (
              <Textarea
                {...props}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          {close.isError ? (
            isApiError(close.error, "PAYMENT_PENDING") ? (
              <Alert variant="destructive">{t("paymentPending")}</Alert>
            ) : isApiError(close.error, "CONFLICT") ? (
              <Alert variant="destructive">{t("alreadyClosed")}</Alert>
            ) : (
              <ErrorAlert error={close.error} />
            )
          ) : null}
          <Button
            size="touch"
            className="w-full"
            disabled={close.isPending || counted === null}
            onClick={() => {
              const nothingEntered = byNotes
                ? Object.values(counts).every((v) => !v?.trim())
                : total === null;
              if (nothingEntered) setMissing(true);
              else setConfirming(true);
            }}
          >
            {t("closeButton")}
          </Button>
        </CardContent>
      </Card>

      {confirming ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirming(false)}
          title={t("confirmTitle")}
          description={t("confirmHint", { amount: format.money(counted ?? "0") })}
          confirmLabel={t("closeButton")}
          pending={close.isPending}
          onConfirm={() => close.mutate()}
        />
      ) : null}
    </div>
  );
}

/** "Short by 50" reads better than "Short by −50". */
function absolute(value: string | null | undefined) {
  return (value ?? "0").replace(/^-/, "");
}

/** After closing: expected, counted and difference, the Z-report to print, and sign out. */
function ClosedShift({ shift, report }: { shift: Shift; report: ZReport }) {
  const t = useTranslations("shift");
  const format = useNumberFormat();
  const router = useRouter();
  const queryClient = useQueryClient();
  const kind = differenceKind(shift.cash_difference);
  const print = useMutation({
    // The frozen report from the server, so a reprint matches the first print (D-038).
    mutationFn: () =>
      queryClient.fetchQuery({
        queryKey: shiftKeys.zReport(shift.id),
        queryFn: () =>
          call(
            api.GET("/api/v1/shifts/{shift_id}/z-report", {
              params: { path: { shift_id: shift.id } },
            }),
          ),
      }),
    onSuccess: () => setTimeout(() => window.print(), 0),
  });
  const logout = useMutation({
    mutationFn: () => call(api.POST("/api/v1/auth/logout")),
    meta: { skipGlobalErrors: true },
    onSettled: () => {
      queryClient.clear();
      router.replace(PIN_PATH);
    },
  });
  const shown = print.data ?? report;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Alert
        variant={kind === "short" ? "destructive" : kind === "over" ? "warning" : "success"}
        data-testid="close-result"
        className="text-base"
      >
        {t("closedResult", {
          expected: format.money(shift.expected_cash ?? "0"),
          counted: format.money(shift.counted_cash ?? "0"),
        })}{" "}
        <strong>
          {kind ? t(`difference_${kind}`) : ""} {format.money(absolute(shift.cash_difference))}
        </strong>
      </Alert>
      <ZReportView report={shown} />
      {print.isError ? <ErrorAlert error={print.error} /> : null}
      <div className="flex flex-wrap justify-center gap-3">
        <Button
          size="touch"
          variant="outline"
          disabled={print.isPending}
          onClick={() => print.mutate()}
        >
          <PrinterIcon />
          {t("printZ")}
        </Button>
        <Button size="touch" disabled={logout.isPending} onClick={() => logout.mutate()}>
          <LogOutIcon />
          {t("signOut")}
        </Button>
      </div>
    </div>
  );
}
