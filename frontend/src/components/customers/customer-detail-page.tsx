"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  adminCustomerKeys,
  canAnonymizeCustomer,
  customerFormFromOut,
  parseSignedPoints,
  toCustomerPatchBody,
  type CustomerFormValues,
  type CustomerGroupOut,
  type CustomerOut,
  type DueCollectionOut,
  type LedgerOut,
  type LoyaltyOut,
  type SaleSummaryOut,
} from "@/lib/customers/admin-customers";
import { MONEY_PLACES } from "@/lib/decimal";
import { newClientRequestId } from "@/lib/draft/draft-store";
import { useNumberFormat } from "@/lib/number-format";
import { can, meQueryKey, useMe } from "@/lib/session/me";
import {
  compareMoney,
  counterPaymentMethods,
  formatScaled,
  isPositiveDecimal,
  parseScaled,
  type PaymentMethodOut,
} from "@/lib/terminal/pos-cart";
import { useActivePaymentMethods } from "@/lib/terminal/sales-api";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

import { CustomersTabs } from "./customers-tabs";

const DETAIL_KEYS = ["tab"] as const;
type DetailTab = "profile" | "sales" | "ledger" | "loyalty" | "dues";

function methodDisplayName(method: PaymentMethodOut, locale: string): string {
  return locale === "bn" && method.name_bn ? method.name_bn : method.name;
}

/** PG-50 · Customer detail (`/admin/customers/[customerId]`, F2-08). */
export function CustomerDetailPage({ customerId }: { customerId: string }) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const { data: me } = useMe();

  const canManage = can(me, "customer.manage");
  const canAdjustLoyalty = can(me, "loyalty.adjust");
  const canCollectDue = can(me, "sale.create");
  const loyaltyOn = me?.context?.shop.enabled_modules?.loyalty === true;
  const shiftId = me?.context?.open_shift_id ?? null;

  const [urlFilters, setUrlFilters] = useUrlFilters(DETAIL_KEYS);
  const activeTab: DetailTab =
    urlFilters.tab === "sales" ||
    urlFilters.tab === "ledger" ||
    urlFilters.tab === "dues" ||
    (urlFilters.tab === "loyalty" && loyaltyOn)
      ? urlFilters.tab
      : "profile";

  const customerQuery = useQuery({
    queryKey: adminCustomerKeys.detail(customerId),
    queryFn: () =>
      call(
        api.GET("/api/v1/customers/{customer_id}", {
          params: { path: { customer_id: customerId } },
        }),
      ),
  });

  const groupsQuery = useQuery({
    queryKey: adminCustomerKeys.groups,
    queryFn: () => call(api.GET("/api/v1/customer-groups", { params: { query: { page: 1 } } })),
    staleTime: 60_000,
  });

  const customer = customerQuery.data;
  const isDeleted = customer?.status === "deleted";

  const tabs: { id: DetailTab; label: string }[] = [
    { id: "profile", label: t("detailTabProfile") },
    { id: "sales", label: t("detailTabSales") },
    { id: "ledger", label: t("detailTabLedger") },
    ...(loyaltyOn ? [{ id: "loyalty" as const, label: t("detailTabLoyalty") }] : []),
    { id: "dues", label: t("detailTabDues") },
  ];

  return (
    <div className="space-y-4">
      <CustomersTabs />

      <div className="flex items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/customers">
            <ArrowLeftIcon className="size-4" />
            {t("backToCustomers")}
          </Link>
        </Button>
      </div>

      {customerQuery.isError ? (
        <ErrorAlert error={customerQuery.error} onRetry={() => customerQuery.refetch()} />
      ) : customerQuery.isPending || !customer ? (
        <p className="text-sm text-muted-foreground">{common("loading")}</p>
      ) : (
        <>
          <PageHeader
            title={isDeleted ? t("deletedCustomer") : customer.name}
            description={customer.phone || undefined}
            actions={
              <div className="flex items-center gap-2">
                {customer.group ? <Badge>{customer.group.name}</Badge> : null}
                <Badge
                  variant={
                    customer.status === "active"
                      ? "success"
                      : customer.status === "inactive"
                        ? "warning"
                        : "destructive"
                  }
                >
                  {customer.status === "active"
                    ? t("status_active")
                    : customer.status === "inactive"
                      ? t("status_inactive")
                      : t("status_deleted")}
                </Badge>
              </div>
            }
          />

          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <dt className="text-xs text-muted-foreground">{t("dueBalance")}</dt>
                <dd
                  data-testid="detail-due-balance"
                  className={cn(
                    "mt-1 tabular text-xl font-bold",
                    isPositiveDecimal(customer.due_balance, MONEY_PLACES) && "text-destructive",
                  )}
                >
                  {format.money(customer.due_balance)}
                </dd>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <dt className="text-xs text-muted-foreground">{t("creditLimit")}</dt>
                <dd className="mt-1 tabular text-xl font-bold">
                  {format.money(customer.credit_limit)}
                </dd>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <dt className="text-xs text-muted-foreground">{t("storeCredit")}</dt>
                <dd className="mt-1 tabular text-xl font-bold">
                  {format.money(customer.store_credit_balance)}
                </dd>
              </CardContent>
            </Card>
            {loyaltyOn ? (
              <Card>
                <CardContent className="p-4">
                  <dt className="text-xs text-muted-foreground">{t("points")}</dt>
                  <dd
                    className="mt-1 tabular text-xl font-bold"
                    data-testid="detail-loyalty-points"
                  >
                    {format.number(customer.loyalty_points, 0)}
                  </dd>
                </CardContent>
              </Card>
            ) : null}
          </dl>

          <div
            role="tablist"
            aria-label={t("detailTabsLabel")}
            className="flex gap-1 overflow-x-auto border-b border-border"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setUrlFilters({ tab: tab.id === "profile" ? null : tab.id })}
                  className={cn(
                    "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
                    active
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "profile" ? (
            <CustomerProfilePanel
              key={customer.id}
              customer={customer}
              groups={groupsQuery.data?.results ?? []}
              canManage={canManage && !isDeleted}
            />
          ) : null}

          {activeTab === "sales" ? <CustomerSalesTab customerId={customer.id} /> : null}
          {activeTab === "ledger" ? <CustomerLedgerTab customerId={customer.id} /> : null}
          {activeTab === "loyalty" && loyaltyOn ? (
            <CustomerLoyaltyTab
              customerId={customer.id}
              canAdjust={canAdjustLoyalty && !isDeleted}
            />
          ) : null}
          {activeTab === "dues" ? (
            <CustomerDuesTab
              customer={customer}
              canCollect={canCollectDue && !isDeleted}
              shiftId={shiftId}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function CustomerProfilePanel({
  customer,
  groups,
  canManage,
}: {
  customer: CustomerOut;
  groups: CustomerGroupOut[];
  canManage: boolean;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const queryClient = useQueryClient();

  const [values, setValues] = useState<CustomerFormValues>(() => customerFormFromOut(customer));
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);
  const [anonymizeOpen, setAnonymizeOpen] = useState(false);

  const update = useMutation({
    mutationFn: () =>
      call(
        api.PATCH("/api/v1/customers/{customer_id}", {
          params: { path: { customer_id: customer.id } },
          body: toCustomerPatchBody(values),
        }),
      ),
    onSuccess: async () => {
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.all });
    },
  });

  const canDelete = canManage && canAnonymizeCustomer(customer);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("profileTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setTried(true);
              setSaved(false);
              if (!canManage || !values.name.trim() || !values.phone.trim() || update.isPending) {
                return;
              }
              update.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={common("name")}
                required
                error={tried && !values.name.trim() ? formT("required") : undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    disabled={!canManage}
                    value={values.name}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, name: e.target.value }));
                    }}
                  />
                )}
              </Field>
              <Field
                label={common("phone")}
                required
                error={tried && !values.phone.trim() ? formT("required") : undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    disabled={!canManage}
                    value={values.phone}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, phone: e.target.value }));
                    }}
                  />
                )}
              </Field>
              <Field label={common("email")}>
                {(props) => (
                  <Input
                    {...props}
                    type="email"
                    disabled={!canManage}
                    value={values.email}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, email: e.target.value }));
                    }}
                  />
                )}
              </Field>
              <Field label={t("birthday")}>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    disabled={!canManage}
                    value={values.birthday}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, birthday: e.target.value }));
                    }}
                  />
                )}
              </Field>
              <Field label={t("group")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    disabled={!canManage}
                    value={values.customerGroupId}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, customerGroupId: e.target.value }));
                    }}
                  >
                    <option value="">{t("noGroup")}</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
              <Field label={t("creditLimit")}>
                {(props) => (
                  <MoneyInput
                    {...props}
                    disabled={!canManage}
                    value={values.creditLimit || null}
                    onValueChange={(val) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, creditLimit: val ?? "0.00" }));
                    }}
                  />
                )}
              </Field>
              <Field label={common("status")}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    disabled={!canManage}
                    value={values.status}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({
                        ...v,
                        status: e.target.value === "inactive" ? "inactive" : "active",
                      }));
                    }}
                  >
                    <option value="active">{t("status_active")}</option>
                    <option value="inactive">{t("status_inactive")}</option>
                  </NativeSelect>
                )}
              </Field>
              <Field label={common("address")}>
                {(props) => (
                  <Input
                    {...props}
                    disabled={!canManage}
                    value={values.address}
                    onChange={(e) => {
                      setSaved(false);
                      setValues((v) => ({ ...v, address: e.target.value }));
                    }}
                  />
                )}
              </Field>
            </div>

            {saved ? (
              <Alert variant="success" data-testid="profile-saved">
                {common("saved")}
              </Alert>
            ) : null}
            {update.isError ? <ErrorAlert error={update.error} /> : null}

            {canManage ? (
              <div className="flex justify-end">
                <Button type="submit" disabled={update.isPending}>
                  {common("save")}
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {canManage ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-base text-destructive">{t("anonymizeTitle")}</CardTitle>
            <CardDescription>{t("anonymizeDescription")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            {!canDelete ? (
              <p className="text-xs text-muted-foreground" data-testid="anonymize-blocked">
                {t("anonymizeBlockedBalance")}
              </p>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="destructive"
              disabled={!canDelete}
              onClick={() => setAnonymizeOpen(true)}
              data-testid="anonymize-btn"
            >
              <Trash2Icon className="size-4" />
              {t("anonymizeAction")}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {anonymizeOpen ? (
        <AnonymizeDialog
          customerId={customer.id}
          customerName={customer.name}
          onDone={async () => {
            setAnonymizeOpen(false);
            await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.all });
          }}
          onClose={() => setAnonymizeOpen(false)}
        />
      ) : null}
    </div>
  );
}

function AnonymizeDialog({
  customerId,
  customerName,
  onDone,
  onClose,
}: {
  customerId: string;
  customerName: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);

  const anonymize = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/customers/{customer_id}/anonymize", {
          params: { path: { customer_id: customerId } },
          body: { reason: reason.trim() },
        }),
      ),
    onSuccess: () => onDone(),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("anonymizeConfirmTitle", { name: customerName })}</DialogTitle>
          <DialogDescription>{t("anonymizeConfirmText")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!reason.trim() || anonymize.isPending) return;
            anonymize.mutate();
          }}
        >
          <Field
            label={common("reason")}
            required
            error={tried && !reason.trim() ? formT("required") : undefined}
          >
            {(props) => (
              <Input
                {...props}
                autoFocus
                maxLength={255}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          {anonymize.isError ? <ErrorAlert error={anonymize.error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={anonymize.isPending}>
              {t("anonymizeAction")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CustomerSalesTab({ customerId }: { customerId: string }) {
  const t = useTranslations("adminCustomers");
  const router = useRouter();
  const format = useNumberFormat();
  const dates = useFormatter();

  const salesQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.sales(customerId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/customers/{customer_id}/sales", {
          params: { path: { customer_id: customerId }, query: { cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => salesQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [salesQuery.data],
  );

  const columns = useMemo<DataTableColumn<SaleSummaryOut>[]>(
    () => [
      {
        id: "bill",
        header: t("billNo"),
        cell: (row) => <span className="font-mono font-semibold">{row.bill_no ?? "—"}</span>,
      },
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          row.sold_at
            ? dates.dateTime(new Date(row.sold_at), { dateStyle: "medium", timeStyle: "short" })
            : "—",
      },
      {
        id: "status",
        header: t("saleStatus"),
        cell: (row) => (
          <Badge variant={row.status === "voided" ? "destructive" : "success"}>{row.status}</Badge>
        ),
      },
      {
        id: "total",
        header: t("grandTotal"),
        align: "right",
        cell: (row) => format.money(row.grand_total),
      },
      {
        id: "paid",
        header: t("paidTotal"),
        align: "right",
        cell: (row) => format.money(row.paid_total),
      },
      {
        id: "due",
        header: t("dueAmount"),
        align: "right",
        cell: (row) => format.money(row.due_amount),
      },
    ],
    [dates, format, t],
  );

  return (
    <div className="space-y-3">
      {salesQuery.isError ? (
        <ErrorAlert error={salesQuery.error} onRetry={() => salesQuery.refetch()} />
      ) : null}
      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={salesQuery.isPending}
        hasMore={Boolean(salesQuery.hasNextPage)}
        isLoadingMore={salesQuery.isFetchingNextPage}
        onLoadMore={() => void salesQuery.fetchNextPage()}
        onRowClick={(r) => router.push(`/admin/sales/${r.id}`)}
        emptyText={t("emptySales")}
      />
    </div>
  );
}

function CustomerLedgerTab({ customerId }: { customerId: string }) {
  const t = useTranslations("adminCustomers");
  const format = useNumberFormat();
  const dates = useFormatter();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [applied, setApplied] = useState<{ date_from?: string; date_to?: string }>({});

  const ledgerQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.ledger(customerId, applied),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/customers/{customer_id}/ledger", {
          params: {
            path: { customer_id: customerId },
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

  const columns = useMemo<DataTableColumn<LedgerOut>[]>(
    () => [
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          dates.dateTime(new Date(row.created_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "balanceType",
        header: t("balanceType"),
        cell: (row) => <Badge>{row.balance_type}</Badge>,
      },
      {
        id: "type",
        header: t("entryType"),
        cell: (row) => row.entry_type,
      },
      {
        id: "amount",
        header: t("amount"),
        align: "right",
        cell: (row) => format.money(row.amount),
      },
      {
        id: "after",
        header: t("balanceAfter"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.balance_after)}</span>,
      },
      {
        id: "note",
        header: t("note"),
        cell: (row) => row.note || "—",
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
          setApplied({
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
          });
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

function CustomerLoyaltyTab({ customerId, canAdjust }: { customerId: string; canAdjust: boolean }) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [deltaInput, setDeltaInput] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);

  const loyaltyQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.loyalty(customerId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/customers/{customer_id}/loyalty", {
          params: { path: { customer_id: customerId }, query: { cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const adjust = useMutation({
    mutationFn: (pointsDelta: number) =>
      call(
        api.POST("/api/v1/customers/{customer_id}/loyalty-adjustments", {
          params: { path: { customer_id: customerId } },
          body: { points_delta: pointsDelta, reason: reason.trim() },
        }),
      ),
    onSuccess: async () => {
      setDeltaInput("");
      setReason("");
      setTried(false);
      await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.all });
    },
  });

  const parsedDelta = parseSignedPoints(deltaInput);

  const rows = useMemo(
    () => loyaltyQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [loyaltyQuery.data],
  );

  const columns = useMemo<DataTableColumn<LoyaltyOut>[]>(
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
        cell: (row) => row.entry_type,
      },
      {
        id: "delta",
        header: t("pointsChange"),
        align: "right",
        cell: (row) => (
          <span className={row.points_delta >= 0 ? "text-success-text" : "text-destructive"}>
            {row.points_delta > 0
              ? `+${format.number(row.points_delta, 0)}`
              : format.number(row.points_delta, 0)}
          </span>
        ),
      },
      {
        id: "after",
        header: t("balanceAfter"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.number(row.balance_after, 0)}</span>,
      },
      {
        id: "note",
        header: t("note"),
        cell: (row) => row.note || "—",
      },
    ],
    [dates, format, t],
  );

  return (
    <div className="space-y-4">
      {canAdjust ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("adjustPointsTitle")}</CardTitle>
            <CardDescription>{t("adjustPointsHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="grid gap-3 sm:grid-cols-[1fr_2fr_auto]"
              data-testid="loyalty-adjust-form"
              onSubmit={(event) => {
                event.preventDefault();
                setTried(true);
                if (parsedDelta === null || !reason.trim() || adjust.isPending) return;
                adjust.mutate(parsedDelta);
              }}
            >
              <Field
                label={t("pointsChange")}
                required
                error={tried && parsedDelta === null ? t("pointsChangeInvalid") : undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    placeholder="+50 / -20"
                    value={deltaInput}
                    onChange={(e) => setDeltaInput(e.target.value)}
                  />
                )}
              </Field>
              <Field
                label={common("reason")}
                required
                error={tried && !reason.trim() ? formT("required") : undefined}
              >
                {(props) => (
                  <Input
                    {...props}
                    maxLength={255}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                )}
              </Field>
              <div className="flex items-end">
                <Button type="submit" disabled={adjust.isPending}>
                  {t("adjustPointsAction")}
                </Button>
              </div>
            </form>
            {adjust.isError ? (
              <div className="mt-3">
                <ErrorAlert error={adjust.error} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {loyaltyQuery.isError ? (
        <ErrorAlert error={loyaltyQuery.error} onRetry={() => loyaltyQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={loyaltyQuery.isPending}
        hasMore={Boolean(loyaltyQuery.hasNextPage)}
        isLoadingMore={loyaltyQuery.isFetchingNextPage}
        onLoadMore={() => void loyaltyQuery.fetchNextPage()}
        emptyText={t("emptyLoyalty")}
      />
    </div>
  );
}

function CustomerDuesTab({
  customer,
  canCollect,
  shiftId,
}: {
  customer: CustomerOut;
  canCollect: boolean;
  shiftId: string | null;
}) {
  const t = useTranslations("adminCustomers");
  const tCounter = useTranslations("counterCustomers");
  const tSale = useTranslations("posSale");
  const locale = useLocale();
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(
    isPositiveDecimal(customer.due_balance, MONEY_PLACES) ? customer.due_balance : "",
  );
  const [methodId, setMethodId] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [requestId, setRequestId] = useState(() => newClientRequestId());
  const [tried, setTried] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const hasDue = isPositiveDecimal(customer.due_balance, MONEY_PLACES);
  const methodsQuery = useActivePaymentMethods(canCollect && hasDue && Boolean(shiftId));
  const methods = useMemo(
    () => counterPaymentMethods(methodsQuery.data ?? []),
    [methodsQuery.data],
  );
  const activeMethodId =
    methodId || (methods.find((m) => m.code === "cash")?.id ?? methods[0]?.id ?? "");
  const activeMethod = methods.find((m) => m.id === activeMethodId) ?? null;
  const needsRef = Boolean(activeMethod?.requires_reference);

  const duesListQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.duesList(customer.id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/customers/{customer_id}/due-collections", {
          params: { path: { customer_id: customer.id }, query: { cursor: pageParam } },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const collectDue = useMutation({
    mutationFn: () => {
      const normalized = formatScaled(parseScaled(amount, MONEY_PLACES) ?? BigInt(0), MONEY_PLACES);
      return call(
        api.POST("/api/v1/customers/{customer_id}/due-collections", {
          params: { path: { customer_id: customer.id } },
          body: {
            client_request_id: requestId,
            amount: normalized,
            payment_method_id: activeMethodId,
            ...(needsRef ? { transaction_ref: transactionRef.trim() } : {}),
          },
        }),
      );
    },
    onSuccess: async (result) => {
      setAmount(
        isPositiveDecimal(result.due_balance_after, MONEY_PLACES) ? result.due_balance_after : "",
      );
      setTransactionRef("");
      setRequestId(newClientRequestId());
      setTried(false);
      setMessage(
        tCounter("dueCollected", {
          amount: format.money(result.amount),
          remaining: format.money(result.due_balance_after),
        }),
      );
      await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.all });
    },
    onError: (error) => {
      if (isApiError(error, "SHIFT_REQUIRED")) {
        void queryClient.invalidateQueries({ queryKey: meQueryKey });
      }
    },
  });

  const amountPositive = isPositiveDecimal(amount, MONEY_PLACES);
  const amountExceeds = amountPositive && compareMoney(amount, customer.due_balance) > 0;
  const refMissing = needsRef && !transactionRef.trim();

  const rows = useMemo(
    () => duesListQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [duesListQuery.data],
  );

  const columns = useMemo<DataTableColumn<DueCollectionOut>[]>(
    () => [
      {
        id: "date",
        header: t("date"),
        cell: (row) =>
          dates.dateTime(new Date(row.received_at), { dateStyle: "medium", timeStyle: "short" }),
      },
      {
        id: "method",
        header: tSale("paymentMethod"),
        cell: (row) => <Badge>{row.method}</Badge>,
      },
      {
        id: "receivedBy",
        header: t("receivedBy"),
        cell: (row) => row.received_by.name,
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

  return (
    <div className="space-y-4">
      {canCollect && hasDue ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{tCounter("collectDueTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {message ? (
              <Alert variant="success" data-testid="admin-due-collected">
                {message}
              </Alert>
            ) : null}
            {!shiftId ? (
              <Alert variant="warning">{tCounter("shiftRequiredForDue")}</Alert>
            ) : (
              <form
                noValidate
                className="space-y-3"
                data-testid="admin-collect-due-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setTried(true);
                  setMessage(null);
                  if (
                    !activeMethodId ||
                    !amountPositive ||
                    amountExceeds ||
                    refMissing ||
                    collectDue.isPending
                  ) {
                    return;
                  }
                  collectDue.mutate();
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label={tCounter("collectAmount")}
                    required
                    error={
                      tried && !amountPositive
                        ? tSale("paymentAmountPositive")
                        : tried && amountExceeds
                          ? tCounter("amountExceedsDue", {
                              due: format.money(customer.due_balance),
                            })
                          : undefined
                    }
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
                          setTransactionRef("");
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
                </div>
                {needsRef ? (
                  <Field
                    label={tSale("transactionRef")}
                    required
                    error={tried && refMissing ? tSale("transactionRefRequired") : undefined}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        maxLength={100}
                        value={transactionRef}
                        onChange={(e) => setTransactionRef(e.target.value)}
                      />
                    )}
                  </Field>
                ) : null}
                {collectDue.isError ? <ErrorAlert error={collectDue.error} /> : null}
                <div className="flex justify-end">
                  <Button type="submit" disabled={collectDue.isPending}>
                    {tCounter("collectDueSubmit")}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      {duesListQuery.isError ? (
        <ErrorAlert error={duesListQuery.error} onRetry={() => duesListQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={duesListQuery.isPending}
        hasMore={Boolean(duesListQuery.hasNextPage)}
        isLoadingMore={duesListQuery.isFetchingNextPage}
        onLoadMore={() => void duesListQuery.fetchNextPage()}
        emptyText={t("emptyDueCollections")}
      />
    </div>
  );
}
