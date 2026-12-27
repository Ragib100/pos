"use client";

import { useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ReportActions } from "@/components/reports/report-actions";
import { ReportsTabs } from "@/components/reports/reports-tabs";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, call } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import {
  defaultMonth,
  taxTypeKey,
  vatRegimeKey,
  vatReportQuery,
  type VatRegister,
} from "@/lib/reports/reports";
import { useMe } from "@/lib/session/me";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const FILTERS = ["month", "branch_id", "register"] as const;
const REGISTER_TABS: readonly VatRegister[] = ["summary", "sales", "purchases"] as const;

/**
 * PG-73 · VAT report (`/admin/reports/vat`, F2-12, FR-RP-08, D-060):
 * Monthly Mushak 9.1 VAT summary (standard, reduced-no-credit, turnover-tax, or exempt regime),
 * Mushak 6.2 sales & credit-note register, and Mushak 6.1 purchase register with PDF/Excel export
 * and print.
 */
export function VatReportPage() {
  const t = useTranslations("reports");
  const format = useNumberFormat();
  const dates = useFormatter();
  const { data: me } = useMe();

  const defaultMonthStr = useMemo(
    () => defaultMonth(me?.context?.shop.timezone),
    [me?.context?.shop.timezone],
  );
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => vatReportQuery(filters, defaultMonthStr), [filters, defaultMonthStr]);
  const branches = useBranches();

  const report = useQuery({
    queryKey: ["reports", "vat", query],
    queryFn: () => call(api.GET("/api/v1/reports/vat", { params: { query } })),
    enabled: Boolean(me?.context),
  });

  const data = report.data;
  const summary = data?.summary ?? null;
  const salesRows = data?.sales ?? null;
  const purchaseRows = data?.purchases ?? null;

  return (
    <div className="space-y-5">
      <div>
        <ReportsTabs />
        <PageHeader
          title={t("vatReportTitle")}
          description={t("vatReportSubtitle")}
          actions={<ReportActions name="vat" params={query} />}
        />
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl print:hidden">
        <Field label={t("vatMonth")}>
          {(props) => (
            <Input
              {...props}
              type="month"
              value={query.month}
              onChange={(e) => setFilters({ month: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("branch")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.branch_id}
              onChange={(e) => setFilters({ branch_id: e.target.value })}
            >
              <option value="">{t("allBranches")}</option>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>

      {/* Register tabs: Summary (Mushak 9.1), Sales register (Mushak 6.2), Purchase register (Mushak 6.1) */}
      <div
        role="tablist"
        aria-label={t("vatRegistersLabel")}
        className="flex gap-1 border-b border-border print:hidden"
      >
        {REGISTER_TABS.map((reg) => {
          const active = query.register === reg;
          const label =
            reg === "summary"
              ? t("vatRegister_summary")
              : reg === "sales"
                ? t("vatRegister_sales")
                : t("vatRegister_purchases");
          return (
            <button
              key={reg}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilters({ register: reg === "summary" ? "" : reg })}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {data ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" data-testid="vat-regime-badge">
            {t(vatRegimeKey(data.vat_regime))}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {t("vatMonthLabel", { month: data.month })}
          </span>
        </div>
      ) : null}

      {report.isError ? <ErrorAlert error={report.error} /> : null}

      {report.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : query.register === "summary" && summary && data ? (
        <div className="space-y-4" data-testid="vat-summary-view">
          {data.vat_regime === "exempt" ? (
            <Alert>{t("vatExemptNote")}</Alert>
          ) : data.vat_regime === "reduced_no_credit" ? (
            <Alert>{t("vatNoCreditNote")}</Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <VatTile
              label={t("vatBillsCount")}
              value={format.number(summary.bills_count, 0)}
              sub={t("vatReturnsCount", { count: format.number(summary.returns_count, 0) })}
            />
            <VatTile label={t("vatTurnover")} value={format.money(summary.turnover)} />
            {data.vat_regime === "turnover_tax" ? (
              <VatTile
                label={t("vatTurnoverTax")}
                value={summary.turnover_tax !== null ? format.money(summary.turnover_tax) : "—"}
                sub={
                  summary.turnover_tax_percent !== null
                    ? `${summary.turnover_tax_percent}%`
                    : undefined
                }
                testId="vat-turnover-tax"
              />
            ) : (
              <VatTile
                label={t("vatNetPayable")}
                value={
                  summary.net_vat_payable !== null ? format.money(summary.net_vat_payable) : "—"
                }
                testId="vat-net-payable"
              />
            )}
            <VatTile label={t("vatNetSdPayable")} value={format.money(summary.net_sd_payable)} />
          </div>

          {summary.sales_by_tax_type.length > 0 ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">{t("vatSalesByTaxType")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("vatTaxType")}</TableHead>
                      <TableHead className="text-right">{t("vatRate")}</TableHead>
                      <TableHead className="text-right">{t("vatTaxable")}</TableHead>
                      <TableHead className="text-right">{t("vatSd")}</TableHead>
                      <TableHead className="text-right">{t("vatAmount")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.sales_by_tax_type.map((row, idx) => (
                      <TableRow key={`${row.tax_type}-${row.rate}-${idx}`}>
                        <TableCell className="font-medium">{t(taxTypeKey(row.tax_type))}</TableCell>
                        <TableCell className="text-right tabular">{row.rate}%</TableCell>
                        <TableCell className="text-right tabular">
                          {format.money(row.taxable)}
                        </TableCell>
                        <TableCell className="text-right tabular">{format.money(row.sd)}</TableCell>
                        <TableCell className="text-right tabular font-semibold">
                          {format.money(row.vat)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{t("vatSummaryBreakdown")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <SummaryRow label={t("vatSalesTotal")} value={format.money(summary.sales_total)} />
              <SummaryRow label={t("vatSalesVat")} value={format.money(summary.sales_vat_total)} />
              <SummaryRow
                label={t("vatRoundingDiff")}
                value={format.money(summary.vat_rounding)}
                muted
              />
              <SummaryRow
                label={t("vatReturnsVat")}
                value={`−${format.money(summary.returns_vat)}`}
                muted
              />
              <SummaryRow
                label={t("vatPurchaseValue", {
                  count: format.number(summary.receipts_count, 0),
                })}
                value={format.money(summary.purchase_value)}
                divider
              />
              <SummaryRow
                label={t("vatPurchaseVat")}
                value={format.money(summary.purchase_vat_total)}
              />
              {summary.input_credit !== null ? (
                <SummaryRow
                  label={t("vatInputCredit")}
                  value={`−${format.money(summary.input_credit)}`}
                  strong
                />
              ) : null}
              {summary.net_vat_payable !== null ? (
                <SummaryRow
                  label={t("vatNetPayable")}
                  value={format.money(summary.net_vat_payable)}
                  strong
                  divider
                />
              ) : null}
              {summary.turnover_tax !== null ? (
                <SummaryRow
                  label={t("vatTurnoverTax")}
                  value={format.money(summary.turnover_tax)}
                  strong
                  divider
                />
              ) : null}
              <SummaryRow
                label={t("vatNetSdPayable")}
                value={format.money(summary.net_sd_payable)}
                strong
              />
            </CardContent>
          </Card>
        </div>
      ) : query.register === "sales" && salesRows ? (
        <Card data-testid="vat-sales-register">
          <CardContent className="p-0">
            {salesRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t("vatEmptySales")}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("vatDocument")}</TableHead>
                    <TableHead>{t("vatDate")}</TableHead>
                    <TableHead>{t("vatBuyer")}</TableHead>
                    <TableHead>{t("vatBuyerBin")}</TableHead>
                    <TableHead className="text-right">{t("vatTaxable")}</TableHead>
                    <TableHead className="text-right">{t("vatSd")}</TableHead>
                    <TableHead className="text-right">{t("vatAmount")}</TableHead>
                    <TableHead className="text-right">{t("totals")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesRows.map((row) => (
                    <TableRow key={`${row.kind}-${row.id}`} data-testid="vat-sales-row">
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={row.kind === "return" ? "warning" : "default"}>
                            {row.kind === "return" ? t("vatKindReturn") : t("vatKindSale")}
                          </Badge>
                          <span className="font-mono text-xs">{row.document_no}</span>
                        </div>
                        {row.credit_note_no ? (
                          <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {row.credit_note_no}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {dates.dateTime(new Date(row.at), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell>{row.buyer_name || "—"}</TableCell>
                      <TableCell className="font-mono text-xs">{row.buyer_bin || "—"}</TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(row.taxable)}
                      </TableCell>
                      <TableCell className="text-right tabular">{format.money(row.sd)}</TableCell>
                      <TableCell className="text-right tabular">{format.money(row.vat)}</TableCell>
                      <TableCell className="text-right tabular font-semibold">
                        {format.money(row.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : query.register === "purchases" && purchaseRows ? (
        <Card data-testid="vat-purchases-register">
          <CardContent className="p-0">
            {purchaseRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {t("vatEmptyPurchases")}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("vatReceiptNo")}</TableHead>
                    <TableHead>{t("vatDate")}</TableHead>
                    <TableHead>{t("vatSupplier")}</TableHead>
                    <TableHead>{t("vatSupplierBin")}</TableHead>
                    <TableHead className="text-right">{t("vatValue")}</TableHead>
                    <TableHead className="text-right">{t("vatSd")}</TableHead>
                    <TableHead className="text-right">{t("vatAmount")}</TableHead>
                    <TableHead className="text-right">{t("totals")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseRows.map((row) => (
                    <TableRow key={row.id} data-testid="vat-purchase-row">
                      <TableCell>
                        <div className="font-mono text-xs font-medium">{row.receipt_no}</div>
                        {row.supplier_invoice_no ? (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {row.supplier_invoice_no}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {dates.dateTime(new Date(row.at), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell>{row.supplier_name}</TableCell>
                      <TableCell className="font-mono text-xs">{row.supplier_bin || "—"}</TableCell>
                      <TableCell className="text-right tabular">
                        {format.money(row.value)}
                      </TableCell>
                      <TableCell className="text-right tabular">{format.money(row.sd)}</TableCell>
                      <TableCell className="text-right tabular">{format.money(row.vat)}</TableCell>
                      <TableCell className="text-right tabular font-semibold">
                        {format.money(row.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function VatTile({
  label,
  value,
  sub,
  testId,
}: {
  label: string;
  value: string;
  sub?: string;
  testId?: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className="mt-1 tabular text-2xl font-bold" data-testid={testId}>
          {value}
        </div>
        {sub ? <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div> : null}
      </CardContent>
    </Card>
  );
}

function SummaryRow({
  label,
  value,
  strong = false,
  muted = false,
  divider = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
  divider?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between py-1.5",
        divider && "border-t border-border",
        strong && "font-semibold",
        muted && "text-muted-foreground",
      )}
    >
      <span>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
}
