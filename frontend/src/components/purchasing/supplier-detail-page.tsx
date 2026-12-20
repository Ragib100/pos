"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import {
  ApprovalCancelled,
  ApprovalDialog,
  isApprovalCancelled,
} from "@/components/approvals/approval-dialog";
import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { SupplierDialog } from "@/components/purchasing/suppliers-page";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { MONEY_PLACES, toFixedPlaces } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useNumberFormat } from "@/lib/number-format";
import {
  isSupplierOverpay,
  purchasingKeys,
  type GROut,
  type POOut,
  type SupplierLedgerOut,
  type SupplierOut,
  type SupplierPaymentOut,
} from "@/lib/purchasing/goods-receipt";
import { useMe } from "@/lib/session/me";
import {
  counterPaymentMethods,
  isPositiveDecimal,
  type PaymentMethodOut,
} from "@/lib/terminal/pos-cart";
import { useActivePaymentMethods } from "@/lib/terminal/sales-api";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const TAB_KEYS = ["tab"] as const;
type SupplierTab = "ledger" | "payments" | "orders" | "receipts";

function methodDisplayName(method: PaymentMethodOut, locale: string): string {
  return locale === "bn" && method.name_bn ? method.name_bn : method.name;
}

/** PG-58 · Supplier detail (`/admin/suppliers/[supplierId]`, F2-10). */
export function SupplierDetailPage({ supplierId }: { supplierId: string }) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const shiftId = me?.context?.open_shift_id ?? null;
  const [urlFilters, setUrlFilters] = useUrlFilters(TAB_KEYS);
  const [editOpen, setEditOpen] = useState(false);

  const activeTab: SupplierTab =
    urlFilters.tab === "payments" || urlFilters.tab === "orders" || urlFilters.tab === "receipts"
      ? urlFilters.tab
      : "ledger";

  const supplierQuery = useQuery({
    queryKey: purchasingKeys.supplierDetail(supplierId),
    queryFn: () =>
      call(
        api.GET("/api/v1/suppliers/{supplier_id}", {
          params: { path: { supplier_id: supplierId } },
        }),
      ),
  });

  const supplier = supplierQuery.data;

  const tabs: { id: SupplierTab; label: string }[] = [
    { id: "ledger", label: t("supplierTabLedger") },
    { id: "payments", label: t("supplierTabPayments") },
    { id: "orders", label: t("supplierTabOrders") },
    { id: "receipts", label: t("supplierTabReceipts") },
  ];

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/suppliers">
            <ArrowLeftIcon className="size-4" />
            {t("backToSuppliers")}
          </Link>
        </Button>
      </div>

      {supplierQuery.isError ? (
        <ErrorAlert error={supplierQuery.error} onRetry={() => supplierQuery.refetch()} />
      ) : supplierQuery.isPending || !supplier ? (
        <p className="text-sm text-muted-foreground">{common("loading")}</p>
      ) : (
        <>
          <PageHeader
            title={supplier.name}
            description={[supplier.contact_person, supplier.phone, supplier.address]
              .filter(Boolean)
              .join(" · ")}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                <PencilIcon className="size-3.5" />
                {common("edit")}
              </Button>
            }
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{t("payableBalance")}</p>
                <p
                  data-testid="supplier-payable"
                  className={cn(
                    "mt-1 tabular text-2xl font-bold",
                    isPositiveDecimal(supplier.payable_balance, MONEY_PLACES) && "text-destructive",
                  )}
                >
                  {format.money(supplier.payable_balance)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{common("bin")}</p>
                <p className="mt-1 font-mono text-base font-semibold">
                  {supplier.bin_number || "—"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{common("status")}</p>
                <div className="mt-1">
                  <Badge variant={supplier.status === "active" ? "success" : "warning"}>
                    {supplier.status === "active" ? t("status_active") : t("status_inactive")}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          </div>

          <div
            role="tablist"
            aria-label={t("supplierTabsLabel")}
            className="flex gap-1 overflow-x-auto border-b border-border"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setUrlFilters({ tab: tab.id === "ledger" ? null : tab.id })}
                className={cn(
                  "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
                  activeTab === tab.id
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "ledger" ? <SupplierLedgerTab supplierId={supplier.id} /> : null}
          {activeTab === "payments" ? (
            <SupplierPaymentsTab supplier={supplier} shiftId={shiftId} />
          ) : null}
          {activeTab === "orders" ? <SupplierOrdersTab supplierId={supplier.id} /> : null}
          {activeTab === "receipts" ? <SupplierReceiptsTab supplierId={supplier.id} /> : null}

          {editOpen ? (
            <SupplierDialog
              supplier={supplier}
              onSaved={async () => {
                setEditOpen(false);
                await queryClient.invalidateQueries({ queryKey: purchasingKeys.suppliers });
              }}
              onClose={() => setEditOpen(false)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function SupplierLedgerTab({ supplierId }: { supplierId: string }) {
  const t = useTranslations("purchasing");
  const format = useNumberFormat();
  const dates = useFormatter();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [applied, setApplied] = useState<{ date_from?: string; date_to?: string }>({});

  const ledgerQuery = useInfiniteQuery({
    queryKey: [...purchasingKeys.supplierLedger(supplierId), applied],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/suppliers/{supplier_id}/ledger", {
          params: {
            path: { supplier_id: supplierId },
            query: {
              date_from: applied.date_from,
              date_to: applied.date_to,
              cursor: pageParam,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => ledgerQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [ledgerQuery.data],
  );

  const columns = useMemo<DataTableColumn<SupplierLedgerOut>[]>(
    () => [
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          dates.dateTime(new Date(row.created_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "type",
        header: t("entryType"),
        cell: (row) => <Badge>{row.entry_type}</Badge>,
      },
      {
        id: "amount",
        header: t("amount"),
        align: "right",
        cell: (row) => format.money(row.amount),
      },
      {
        id: "balance",
        header: t("balanceAfter"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.balance_after)}</span>,
      },
    ],
    [dates, format, t],
  );

  return (
    <div className="space-y-3">
      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ date_from: dateFrom || undefined, date_to: dateTo || undefined });
        }}
      >
        <Field label={t("dateFrom")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("dateTo")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          )}
        </Field>
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {t("applyFilters")}
          </Button>
        </div>
      </form>
      {ledgerQuery.isError ? (
        <ErrorAlert error={ledgerQuery.error} onRetry={() => ledgerQuery.refetch()} />
      ) : null}
      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={ledgerQuery.isPending}
        hasMore={Boolean(ledgerQuery.hasNextPage)}
        isLoadingMore={ledgerQuery.isFetchingNextPage}
        onLoadMore={() => void ledgerQuery.fetchNextPage()}
        emptyText={t("emptyLedger")}
      />
    </div>
  );
}

function SupplierPaymentsTab({
  supplier,
  shiftId,
}: {
  supplier: SupplierOut;
  shiftId: string | null;
}) {
  const t = useTranslations("purchasing");
  const tSale = useTranslations("posSale");
  const locale = useLocale();
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(
    isPositiveDecimal(supplier.payable_balance, MONEY_PLACES) ? supplier.payable_balance : "",
  );
  const [methodId, setMethodId] = useState("");
  const [reference, setReference] = useState("");
  const [fromDrawer, setFromDrawer] = useState(false);
  const [requestId, setRequestId] = useState(() => newClientRequestId());
  const [tried, setTried] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const approvalWaiting = useRef<{
    resolve: (id: string) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const [approvalAction, setApprovalAction] = useState<
    "supplier_payment" | "supplier_overpay" | null
  >(null);

  const methodsQuery = useActivePaymentMethods(true);
  const methods = useMemo(
    () => counterPaymentMethods(methodsQuery.data ?? []),
    [methodsQuery.data],
  );
  const activeMethodId =
    methodId || (methods.find((m) => m.code === "cash")?.id ?? methods[0]?.id ?? "");
  const activeMethod = methods.find((m) => m.id === activeMethodId) ?? null;
  const canUseDrawer = Boolean(shiftId) && activeMethod?.code === "cash";

  const paymentsQuery = useInfiniteQuery({
    queryKey: purchasingKeys.supplierPayments(supplier.id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/suppliers/{supplier_id}/payments", {
          params: { path: { supplier_id: supplier.id }, query: { cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const payMutation = useMutation({
    mutationFn: async () => {
      const normalized = toFixedPlaces(amount, MONEY_PLACES);
      const execute = (approvalId?: string) =>
        call(
          api.POST("/api/v1/suppliers/{supplier_id}/payments", {
            params: { path: { supplier_id: supplier.id } },
            body: {
              client_request_id: requestId,
              amount: normalized,
              payment_method_id: activeMethodId,
              reference: reference.trim(),
              from_drawer: canUseDrawer && fromDrawer,
              ...(approvalId ? { approval_id: approvalId } : {}),
            },
          }),
        );

      try {
        return await execute();
      } catch (error) {
        if (!isApiError(error, "APPROVAL_REQUIRED")) throw error;
        const action = isSupplierOverpay(supplier.payable_balance, normalized)
          ? "supplier_overpay"
          : "supplier_payment";
        const approvalId = await new Promise<string>((resolve, reject) => {
          approvalWaiting.current = { resolve, reject };
          setApprovalAction(action);
        });
        return execute(approvalId);
      }
    },
    onSuccess: async (res) => {
      setAmount(
        isPositiveDecimal(res.payable_balance_after, MONEY_PLACES) ? res.payable_balance_after : "",
      );
      setReference("");
      setFromDrawer(false);
      setRequestId(newClientRequestId());
      setTried(false);
      setBanner(
        t("supplierPaid", {
          amount: format.money(res.amount),
          balance: format.money(res.payable_balance_after),
        }),
      );
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.suppliers });
    },
  });

  const rows = useMemo(
    () => paymentsQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [paymentsQuery.data],
  );

  const columns = useMemo<DataTableColumn<SupplierPaymentOut>[]>(
    () => [
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          dates.dateTime(new Date(row.paid_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "method",
        header: tSale("paymentMethod"),
        cell: (row) => <Badge>{row.method}</Badge>,
      },
      {
        id: "ref",
        header: t("reference"),
        cell: (row) => <span className="font-mono text-xs">{row.reference || "—"}</span>,
      },
      {
        id: "amount",
        header: t("amount"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.amount)}</span>,
      },
    ],
    [dates, format, t, tSale],
  );

  const validAmount = isPositiveDecimal(amount, MONEY_PLACES);
  const overpayWarning = validAmount && isSupplierOverpay(supplier.payable_balance, amount);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("paySupplierTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {banner ? (
            <Alert variant="success" data-testid="supplier-paid-alert">
              {banner}
            </Alert>
          ) : null}
          <form
            noValidate
            className="space-y-3"
            data-testid="supplier-pay-form"
            onSubmit={(event) => {
              event.preventDefault();
              setTried(true);
              setBanner(null);
              if (!validAmount || !activeMethodId || payMutation.isPending) return;
              payMutation.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <Field
                label={t("amount")}
                required
                error={tried && !validAmount ? tSale("paymentAmountPositive") : undefined}
              >
                {(props) => (
                  <MoneyInput
                    {...props}
                    value={amount || null}
                    onValueChange={(v) => setAmount(v ?? "")}
                  />
                )}
              </Field>
              <Field label={tSale("paymentMethod")} required>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={activeMethodId}
                    onChange={(e) => {
                      setMethodId(e.target.value);
                      setFromDrawer(false);
                    }}
                  >
                    {methods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {methodDisplayName(m, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
              <Field label={t("reference")}>
                {(props) => (
                  <Input
                    {...props}
                    maxLength={100}
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                )}
              </Field>
            </div>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="supplier-from-drawer"
                disabled={!canUseDrawer}
                checked={canUseDrawer && fromDrawer}
                onCheckedChange={(v) => setFromDrawer(v === true)}
              />
              <label htmlFor="supplier-from-drawer" className="cursor-pointer text-sm leading-5">
                {t("fromDrawerLabel")}
                {!shiftId ? (
                  <span className="ml-1 text-xs text-muted-foreground">
                    ({t("fromDrawerNeedsShift")})
                  </span>
                ) : null}
              </label>
            </div>

            {overpayWarning ? <Alert variant="warning">{t("overpayWarning")}</Alert> : null}
            {payMutation.isError && !isApprovalCancelled(payMutation.error) ? (
              <ErrorAlert error={payMutation.error} />
            ) : null}

            <div className="flex justify-end">
              <Button type="submit" disabled={payMutation.isPending}>
                {t("paySupplierAction")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {paymentsQuery.isError ? (
        <ErrorAlert error={paymentsQuery.error} onRetry={() => paymentsQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={paymentsQuery.isPending}
        hasMore={Boolean(paymentsQuery.hasNextPage)}
        isLoadingMore={paymentsQuery.isFetchingNextPage}
        onLoadMore={() => void paymentsQuery.fetchNextPage()}
        emptyText={t("emptySupplierPayments")}
      />

      {approvalAction ? (
        <ApprovalDialog
          action={approvalAction}
          entity={{ type: "supplier", id: supplier.id }}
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
    </div>
  );
}

function SupplierOrdersTab({ supplierId }: { supplierId: string }) {
  const t = useTranslations("purchasing");
  const router = useRouter();
  const format = useNumberFormat();
  const dates = useFormatter();

  const ordersQuery = useInfiniteQuery({
    queryKey: purchasingKeys.poList({ supplier_id: supplierId }),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/purchase-orders", {
          params: { query: { supplier_id: supplierId, cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => ordersQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [ordersQuery.data],
  );

  const columns = useMemo<DataTableColumn<POOut>[]>(
    () => [
      {
        id: "po",
        header: t("poNo"),
        cell: (r) => <span className="font-mono font-semibold">{r.po_no}</span>,
      },
      {
        id: "date",
        header: t("orderDate"),
        cell: (r) => dates.dateTime(new Date(r.order_date), { dateStyle: "medium" }),
      },
      { id: "status", header: t("status"), cell: (r) => <Badge>{r.status}</Badge> },
      { id: "total", header: t("total"), align: "right", cell: (r) => format.money(r.total) },
    ],
    [dates, format, t],
  );

  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      isLoading={ordersQuery.isPending}
      hasMore={Boolean(ordersQuery.hasNextPage)}
      isLoadingMore={ordersQuery.isFetchingNextPage}
      onLoadMore={() => void ordersQuery.fetchNextPage()}
      onRowClick={(r) => router.push(`/admin/purchase-orders/${r.id}`)}
      emptyText={t("emptyOrders")}
    />
  );
}

function SupplierReceiptsTab({ supplierId }: { supplierId: string }) {
  const t = useTranslations("purchasing");
  const format = useNumberFormat();
  const dates = useFormatter();

  const receiptsQuery = useInfiniteQuery({
    queryKey: purchasingKeys.receiptList({ supplier_id: supplierId }),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/goods-receipts", {
          params: { query: { supplier_id: supplierId, cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => receiptsQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [receiptsQuery.data],
  );

  const columns = useMemo<DataTableColumn<GROut>[]>(
    () => [
      {
        id: "gr",
        header: t("receiptNo"),
        cell: (r) => <span className="font-mono font-semibold">{r.receipt_no}</span>,
      },
      {
        id: "date",
        header: t("date"),
        cell: (r) =>
          dates.dateTime(new Date(r.received_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      { id: "inv", header: t("invoiceNo"), cell: (r) => r.supplier_invoice_no || "—" },
      { id: "total", header: t("total"), align: "right", cell: (r) => format.money(r.total) },
    ],
    [dates, format, t],
  );

  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowId={(r) => r.id}
      isLoading={receiptsQuery.isPending}
      hasMore={Boolean(receiptsQuery.hasNextPage)}
      isLoadingMore={receiptsQuery.isFetchingNextPage}
      onLoadMore={() => void receiptsQuery.fetchNextPage()}
      emptyText={t("emptyReceipts")}
    />
  );
}
