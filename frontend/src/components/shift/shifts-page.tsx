"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";

import { useBranches } from "@/components/admin/branches-page";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { differenceKind, shiftListQuery, totalDifference, type Shift } from "@/lib/terminal/shift";
import { useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";

const FILTERS = ["branch_id", "register_id", "user_id", "status", "date_from", "date_to"] as const;

/** Difference with "short" or "over" colouring; empty while the shift is open. */
export function DifferenceCell({ value }: { value: string | null | undefined }) {
  const t = useTranslations("shift");
  const format = useNumberFormat();
  const kind = differenceKind(value);
  if (!kind) return null;
  return (
    <span
      className={cn(
        "tabular font-semibold",
        kind === "short" && "text-destructive",
        kind === "over" && "text-warning-text",
        kind === "exact" && "text-success-text",
      )}
    >
      {kind === "exact"
        ? t("exact")
        : `${t(`difference_${kind}`)} ${format.money((value ?? "0").replace(/^-/, ""))}`}
    </span>
  );
}

export function ShiftStatus({ status }: { status: string }) {
  const t = useTranslations("shift");
  return status === "closed" ? (
    <Badge>{t("statusClosed")}</Badge>
  ) : (
    <Badge variant="success">{t("statusOpen")}</Badge>
  );
}

/** PG-37 Shifts (FR-SH-03): every shift with its cash difference, for managers and owners. */
export function ShiftsPage() {
  const t = useTranslations("shift");
  const common = useTranslations("common");
  const dates = useFormatter();
  const format = useNumberFormat();
  const router = useRouter();
  const { data: me } = useMe();
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = shiftListQuery(filters);
  const shifts = useQuery({
    queryKey: ["shifts", "list", query],
    queryFn: () => call(api.GET("/api/v1/shifts", { params: { query } })).then(results),
    placeholderData: (previous) => previous,
  });
  const branches = useBranches();
  // Dropdown sources need their own permissions; without them the filter is left out.
  const registers = useQuery({
    queryKey: ["registers", filters.branch_id],
    queryFn: () =>
      call(
        api.GET("/api/v1/registers", {
          params: { query: { branch_id: filters.branch_id || undefined } },
        }),
      ).then(results),
    enabled: can(me, "register.manage"),
  });
  const members = useQuery({
    queryKey: ["members", "for-filter"],
    queryFn: () => call(api.GET("/api/v1/members")).then(results),
    enabled: can(me, "member.manage") || can(me, "member.unlock_pin"),
  });
  const when = (iso: string | null | undefined) =>
    iso ? dates.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" }) : "";

  const columns: DataTableColumn<Shift>[] = [
    {
      id: "cashier",
      header: t("cashier"),
      cell: (s) => (
        <Link
          href={`/admin/shifts/${s.id}`}
          className="font-medium hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {s.user.full_name}
        </Link>
      ),
    },
    { id: "register", header: t("register"), cell: (s) => `${s.register.name} · ${s.branch.name}` },
    { id: "opened", header: t("opened"), cell: (s) => when(s.opened_at) },
    {
      id: "closed",
      header: t("closed"),
      cell: (s) => (s.closed_at ? when(s.closed_at) : <ShiftStatus status={s.status} />),
    },
    {
      id: "counted",
      header: t("countedCash"),
      align: "right",
      cell: (s) => (s.counted_cash ? format.money(s.counted_cash) : ""),
    },
    {
      id: "difference",
      header: t("difference"),
      align: "right",
      cell: (s) => <DifferenceCell value={s.cash_difference} />,
    },
  ];
  const rows = shifts.data ?? [];

  return (
    <div>
      <PageHeader title={t("historyTitle")} description={t("historySubtitle")} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Field label={t("branch")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.branch_id}
              onChange={(e) => setFilters({ branch_id: e.target.value, register_id: "" })}
            >
              <option value="">{common("all")}</option>
              {(branches.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {registers.data ? (
          <Field label={t("register")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={filters.register_id}
                onChange={(e) => setFilters({ register_id: e.target.value })}
              >
                <option value="">{common("all")}</option>
                {registers.data.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        {members.data ? (
          <Field label={t("cashier")}>
            {(props) => (
              <NativeSelect
                {...props}
                value={filters.user_id}
                onChange={(e) => setFilters({ user_id: e.target.value })}
              >
                <option value="">{common("all")}</option>
                {members.data.map((m) => (
                  <option key={m.id} value={m.user.id}>
                    {m.user.full_name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value })}
            >
              <option value="">{common("all")}</option>
              <option value="open">{t("statusOpen")}</option>
              <option value="closed">{t("statusClosed")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("dateFrom")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters({ date_from: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("dateTo")}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters({ date_to: e.target.value })}
            />
          )}
        </Field>
      </div>
      {shifts.isError ? (
        <ErrorAlert error={shifts.error} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={rows}
            getRowId={(s) => s.id}
            isLoading={shifts.isPending}
            onRowClick={(s) => router.push(`/admin/shifts/${s.id}`)}
            emptyText={t("noShifts")}
            caption={t("historyTitle")}
          />
          {rows.some((s) => s.cash_difference !== null) ? (
            <p className="mt-3 flex justify-end gap-2 text-sm" data-testid="total-difference">
              <span className="text-muted-foreground">{t("totalDifference")}</span>
              <DifferenceCell value={totalDifference(rows)} />
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
