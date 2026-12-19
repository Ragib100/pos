"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { toAsciiDigits } from "@/lib/decimal";
import { adminCustomerKeys, type DueOut } from "@/lib/customers/admin-customers";
import { useNumberFormat } from "@/lib/number-format";
import { useUrlFilters } from "@/lib/use-url-filters";

import { CustomersTabs } from "./customers-tabs";

const FILTER_KEYS = ["overdue_days", "min_amount"] as const;

/** PG-53 · Overdue dues (`/admin/customers/dues`, F2-08). */
export function OverdueDuesPage() {
  const t = useTranslations("adminCustomers");
  const router = useRouter();
  const format = useNumberFormat();
  const dates = useFormatter();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [daysInput, setDaysInput] = useState(filters.overdue_days);
  const [minInput, setMinInput] = useState(filters.min_amount);

  const overdueDaysNum =
    filters.overdue_days && /^\d+$/.test(filters.overdue_days)
      ? Number(filters.overdue_days)
      : undefined;

  const duesQuery = useQuery({
    queryKey: adminCustomerKeys.overdue(filters),
    queryFn: () =>
      call(
        api.GET("/api/v1/customers/dues", {
          params: {
            query: {
              overdue_days: overdueDaysNum,
              min_amount: filters.min_amount || undefined,
            },
          },
        }),
      ),
  });

  const rows = duesQuery.data?.results ?? [];

  const columns = useMemo<DataTableColumn<DueOut>[]>(
    () => [
      {
        id: "customer",
        header: t("customer"),
        cell: (row) => (
          <div>
            <div className="font-semibold">{row.customer.name}</div>
            <div className="font-mono text-xs text-muted-foreground">{row.customer.phone}</div>
          </div>
        ),
      },
      {
        id: "due",
        header: t("dueBalance"),
        align: "right",
        cell: (row) => (
          <span className="font-semibold text-destructive">{format.money(row.due_balance)}</span>
        ),
      },
      {
        id: "oldest",
        header: t("oldestDueDate"),
        cell: (row) =>
          row.oldest_due_date
            ? dates.dateTime(new Date(row.oldest_due_date), { dateStyle: "medium" })
            : "—",
      },
      {
        id: "days",
        header: t("daysOverdue"),
        align: "right",
        cell: (row) => (
          <Badge variant={row.days_overdue >= 30 ? "destructive" : "warning"}>
            {t("daysCount", { days: format.number(row.days_overdue, 0) })}
          </Badge>
        ),
      },
    ],
    [dates, format, t],
  );

  return (
    <div className="space-y-4">
      <CustomersTabs />
      <PageHeader title={t("duesTitle")} description={t("duesSubtitle")} />

      <Alert variant="info" data-testid="sms-deferred-note">
        {t("smsDeferredNote")}
      </Alert>

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          const days = toAsciiDigits(daysInput).replace(/\D/g, "");
          setFilters({
            overdue_days: days || null,
            min_amount: minInput.trim() || null,
          });
        }}
      >
        <Field label={t("overdueDaysFilter")}>
          {(props) => (
            <Input
              {...props}
              inputMode="numeric"
              placeholder="0"
              value={daysInput}
              onChange={(e) => setDaysInput(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("minAmountFilter")}>
          {(props) => (
            <MoneyInput
              {...props}
              value={minInput || null}
              onValueChange={(v) => setMinInput(v ?? "")}
            />
          )}
        </Field>
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {t("applyFilters")}
          </Button>
        </div>
      </form>

      {duesQuery.isError ? (
        <ErrorAlert error={duesQuery.error} onRetry={() => duesQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.customer.id}
        isLoading={duesQuery.isPending}
        onRowClick={(row) => router.push(`/admin/customers/${row.customer.id}?tab=dues`)}
        emptyText={t("emptyDues")}
      />
    </div>
  );
}
