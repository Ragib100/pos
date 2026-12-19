"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { adminCustomerKeys, type GiftCardOut } from "@/lib/customers/admin-customers";
import { MONEY_PLACES, toAsciiDigits, toFixedPlaces } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import type { CustomerLookup } from "@/lib/terminal/customers";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

import { CustomerPicker } from "./customer-picker";
import { CustomersTabs } from "./customers-tabs";

const FILTER_KEYS = ["q", "status"] as const;

/** PG-52 · Gift cards (`/admin/gift-cards`, F2-08). */
export function GiftCardsPage() {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [issueOpen, setIssueOpen] = useState(false);
  const [issuedCard, setIssuedCard] = useState<GiftCardOut | null>(null);
  const [detailCardId, setDetailCardId] = useState<string | null>(null);

  const cardsQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.giftCardList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/gift-cards", {
          params: {
            query: {
              q: filters.q || undefined,
              status:
                filters.status === "active" ||
                filters.status === "used" ||
                filters.status === "expired" ||
                filters.status === "cancelled"
                  ? filters.status
                  : undefined,
              cursor: pageParam,
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next ?? undefined,
  });

  const rows = useMemo(
    () => cardsQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [cardsQuery.data],
  );

  const statusLabel = (status: string) => {
    if (status === "active") return t("giftCard_active");
    if (status === "used") return t("giftCard_used");
    if (status === "expired") return t("giftCard_expired");
    if (status === "cancelled") return t("giftCard_cancelled");
    return status;
  };

  const statusVariant = (status: string) => {
    if (status === "active") return "success" as const;
    if (status === "expired") return "warning" as const;
    if (status === "cancelled") return "destructive" as const;
    return "default" as const;
  };

  const columns = useMemo<DataTableColumn<GiftCardOut>[]>(
    () => [
      {
        id: "code",
        header: common("code"),
        cell: (row) => <span className="font-mono font-semibold">{row.code}</span>,
      },
      {
        id: "customer",
        header: t("customer"),
        cell: (row) => row.customer?.name ?? "—",
      },
      {
        id: "initial",
        header: t("giftCardInitialValue"),
        align: "right",
        cell: (row) => format.money(row.initial_value),
      },
      {
        id: "balance",
        header: t("giftCardBalance"),
        align: "right",
        cell: (row) => <span className="font-semibold">{format.money(row.balance)}</span>,
      },
      {
        id: "expiry",
        header: t("giftCardExpiry"),
        cell: (row) =>
          row.expires_at
            ? dates.dateTime(new Date(row.expires_at), { dateStyle: "medium" })
            : t("noExpiry"),
      },
      {
        id: "status",
        header: common("status"),
        cell: (row) => <Badge variant={statusVariant(row.status)}>{statusLabel(row.status)}</Badge>,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [common, dates, format, t],
  );

  return (
    <div className="space-y-4">
      <CustomersTabs />
      <PageHeader
        title={t("giftCardsTitle")}
        description={t("giftCardsSubtitle")}
        actions={
          <Button type="button" onClick={() => setIssueOpen(true)} data-testid="issue-card-btn">
            <PlusIcon className="size-4" />
            {t("issueGiftCard")}
          </Button>
        }
      />

      {issuedCard ? (
        <Alert variant="success" data-testid="issued-card-banner">
          {t("giftCardIssued", {
            code: issuedCard.code,
            value: format.money(issuedCard.initial_value),
          })}
        </Alert>
      ) : null}

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1.5fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ q: searchInput.trim() || null });
        }}
      >
        <Field label={common("search")}>
          {(props) => (
            <Input
              {...props}
              type="search"
              placeholder={t("giftCardSearchPlaceholder")}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          )}
        </Field>
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              <option value="active">{t("giftCard_active")}</option>
              <option value="used">{t("giftCard_used")}</option>
              <option value="expired">{t("giftCard_expired")}</option>
              <option value="cancelled">{t("giftCard_cancelled")}</option>
            </NativeSelect>
          )}
        </Field>
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {common("search")}
          </Button>
        </div>
      </form>

      {cardsQuery.isError ? (
        <ErrorAlert error={cardsQuery.error} onRetry={() => cardsQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        isLoading={cardsQuery.isPending}
        hasMore={Boolean(cardsQuery.hasNextPage)}
        isLoadingMore={cardsQuery.isFetchingNextPage}
        onLoadMore={() => void cardsQuery.fetchNextPage()}
        onRowClick={(r) => setDetailCardId(r.id)}
        emptyText={t("emptyGiftCards")}
      />

      {issueOpen ? (
        <IssueGiftCardDialog
          onIssued={async (card) => {
            setIssueOpen(false);
            setIssuedCard(card);
            await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.giftCards });
          }}
          onClose={() => setIssueOpen(false)}
        />
      ) : null}

      {detailCardId ? (
        <GiftCardDetailDialog
          cardId={detailCardId}
          statusLabel={statusLabel}
          statusVariant={statusVariant}
          onUpdated={async () => {
            await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.giftCards });
          }}
          onClose={() => setDetailCardId(null)}
        />
      ) : null}
    </div>
  );
}

function IssueGiftCardDialog({
  onIssued,
  onClose,
}: {
  onIssued: (card: GiftCardOut) => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const tSale = useTranslations("posSale");
  const common = useTranslations("common");

  const [initialValue, setInitialValue] = useState("");
  const [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [customer, setCustomer] = useState<CustomerLookup | null>(null);
  const [tried, setTried] = useState(false);

  const issue = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/gift-cards", {
          body: {
            initial_value: toFixedPlaces(initialValue, MONEY_PLACES),
            code: toAsciiDigits(code).trim().toUpperCase() || undefined,
            expires_at: expiresAt || null,
            customer_id: customer?.id ?? null,
          },
        }),
      ),
    onSuccess: (card) => onIssued(card),
  });

  const valueValid = isPositiveDecimal(initialValue, MONEY_PLACES);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("issueGiftCard")}</DialogTitle>
          <DialogDescription>{t("issueGiftCardHint")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!valueValid || issue.isPending) return;
            issue.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={t("giftCardInitialValue")}
              required
              error={tried && !valueValid ? tSale("paymentAmountPositive") : undefined}
            >
              {(props) => (
                <MoneyInput
                  {...props}
                  autoFocus
                  value={initialValue || null}
                  onValueChange={(v) => setInitialValue(v ?? "")}
                />
              )}
            </Field>
            <Field label={t("giftCardExpiry")}>
              {(props) => (
                <Input
                  {...props}
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              )}
            </Field>
          </div>

          <Field label={t("giftCardCodeOptional")} description={t("giftCardCodeHint")}>
            {(props) => (
              <Input
                {...props}
                maxLength={40}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            )}
          </Field>

          <div className="space-y-2">
            <p className="text-sm font-medium">{t("giftCardCustomerOptional")}</p>
            {customer ? (
              <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">{customer.name}</span>{" "}
                  <span className="font-mono text-xs text-muted-foreground">{customer.phone}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={common("remove")}
                  onClick={() => setCustomer(null)}
                >
                  <XIcon className="size-4" />
                </Button>
              </div>
            ) : (
              <CustomerPicker allowCreate={false} onPick={setCustomer} />
            )}
          </div>

          {issue.isError ? <ErrorAlert error={issue.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={issue.isPending}>
              {t("issueGiftCardSubmit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GiftCardDetailDialog({
  cardId,
  statusLabel,
  statusVariant,
  onUpdated,
  onClose,
}: {
  cardId: string;
  statusLabel: (status: string) => string;
  statusVariant: (status: string) => "success" | "warning" | "destructive" | "default";
  onUpdated: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const format = useNumberFormat();
  const dates = useFormatter();
  const [expiryDraft, setExpiryDraft] = useState<string | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const detailQuery = useQuery({
    queryKey: adminCustomerKeys.giftCardDetail(cardId),
    queryFn: () =>
      call(api.GET("/api/v1/gift-cards/{card_id}", { params: { path: { card_id: cardId } } })),
  });

  const patchCard = useMutation({
    mutationFn: (body: { status?: "cancelled"; expires_at?: string | null }) =>
      call(
        api.PATCH("/api/v1/gift-cards/{card_id}", {
          params: { path: { card_id: cardId } },
          body,
        }),
      ),
    onSuccess: () => {
      setCancelConfirm(false);
      setExpiryDraft(null);
      void detailQuery.refetch();
      onUpdated();
    },
  });

  const card = detailQuery.data;
  const currentExpiry = expiryDraft ?? card?.expires_at ?? "";

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          closeLabel={common("close")}
          className="max-h-[92vh] overflow-y-auto sm:max-w-xl"
          data-testid="gift-card-detail-dialog"
        >
          <DialogHeader>
            <DialogTitle className="font-mono">{card?.code ?? t("giftCardsTitle")}</DialogTitle>
            <DialogDescription>{t("giftCardDetailSubtitle")}</DialogDescription>
          </DialogHeader>

          {detailQuery.isError ? (
            <ErrorAlert error={detailQuery.error} onRetry={() => detailQuery.refetch()} />
          ) : detailQuery.isPending || !card ? (
            <p className="text-sm text-muted-foreground">{common("loading")}</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
                <div className="space-y-0.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge variant={statusVariant(card.status)}>{statusLabel(card.status)}</Badge>
                    {card.customer ? (
                      <span className="font-medium">{card.customer.name}</span>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("giftCardInitialValue")}: {format.money(card.initial_value)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{t("giftCardBalance")}</p>
                  <p className="tabular text-xl font-bold">{format.money(card.balance)}</p>
                </div>
              </div>

              {card.status !== "cancelled" ? (
                <div className="flex flex-wrap items-end justify-between gap-2 rounded-lg border p-3">
                  <div className="flex flex-1 items-end gap-2">
                    <Field label={t("giftCardExpiry")} className="flex-1">
                      {(props) => (
                        <Input
                          {...props}
                          type="date"
                          value={currentExpiry}
                          onChange={(e) => setExpiryDraft(e.target.value)}
                        />
                      )}
                    </Field>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={patchCard.isPending}
                      onClick={() => patchCard.mutate({ expires_at: currentExpiry || null })}
                    >
                      {t("extendExpiry")}
                    </Button>
                  </div>
                  {card.status === "active" ? (
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={patchCard.isPending}
                      onClick={() => setCancelConfirm(true)}
                      data-testid="cancel-card-btn"
                    >
                      {t("cancelGiftCard")}
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {patchCard.isError ? <ErrorAlert error={patchCard.error} /> : null}

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">{t("giftCardHistory")}</h3>
                {card.transactions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("emptyGiftCardHistory")}</p>
                ) : (
                  <ul className="divide-y rounded-lg border text-sm">
                    {card.transactions.map((txn) => (
                      <li
                        key={txn.id}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div>
                          <div className="font-medium">{txn.entry_type}</div>
                          <div className="text-xs text-muted-foreground">
                            {dates.dateTime(new Date(txn.created_at), {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </div>
                        </div>
                        <div className="text-right tabular">
                          <div className="font-semibold">{format.money(txn.amount_delta)}</div>
                          <div className="text-xs text-muted-foreground">
                            {t("balanceAfter")}: {format.money(txn.balance_after)}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelConfirm}
        onOpenChange={setCancelConfirm}
        title={t("cancelGiftCardTitle")}
        description={t("cancelGiftCardText")}
        confirmLabel={t("cancelGiftCard")}
        destructive
        onConfirm={() => patchCard.mutate({ status: "cancelled" })}
      />
    </>
  );
}
