"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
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
import { api, call, results } from "@/lib/api/client";
import { useUrlFilters } from "@/lib/use-url-filters";
import type { components } from "@contracts/schema";

import { useBranches } from "./branches-page";
import { ShopAdminTabs } from "./shop-admin-tabs";

type Entry = components["schemas"]["AuditLogOut"];

const FILTERS = [
  "actor_user_id",
  "action",
  "entity_type",
  "branch_id",
  "date_from",
  "date_to",
] as const;
const PAGE_SIZE = 50;

/** Old and new values as rows, with every key that appears in either (PG-16 row detail). */
export function diffRows(oldData: unknown, newData: unknown) {
  const asRecord = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const before = asRecord(oldData);
  const after = asRecord(newData);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const show = (value: unknown) =>
    value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value);
  return keys.map((key) => ({
    key,
    before: show(before[key]),
    after: show(after[key]),
    changed: JSON.stringify(before[key]) !== JSON.stringify(after[key]),
  }));
}

/** PG-16 Audit log (FR-ST-05, NFR-17): who changed what, newest first, cursor paging. */
export function AuditLogPage() {
  const t = useTranslations("admin");
  const table = useTranslations("table");
  const format = useFormatter();
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const [open, setOpen] = useState<string | null>(null);
  const branches = useBranches();
  const members = useQuery({
    queryKey: ["members", "actors"],
    queryFn: () => call(api.GET("/api/v1/members")).then(results),
  });

  const log = useInfiniteQuery({
    queryKey: ["audit-logs", filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/audit-logs", {
          params: {
            query: {
              actor_user_id: filters.actor_user_id || undefined,
              action: filters.action || undefined,
              entity_type: filters.entity_type || undefined,
              branch_id: filters.branch_id || undefined,
              date_from: filters.date_from || undefined,
              date_to: filters.date_to || undefined,
              cursor: pageParam,
              limit: PAGE_SIZE,
            },
          },
        }),
      ),
    getNextPageParam: (page) => page.next ?? undefined,
  });
  const rows = log.data?.pages.flatMap((page) => page.results) ?? [];

  const textFilter = (key: "action" | "entity_type", label: string) => (
    <Input
      aria-label={label}
      placeholder={label}
      className="w-40"
      defaultValue={filters[key]}
      onKeyDown={(e) => e.key === "Enter" && setFilters({ [key]: e.currentTarget.value.trim() })}
      onBlur={(e) =>
        e.currentTarget.value.trim() !== filters[key] &&
        setFilters({ [key]: e.currentTarget.value.trim() })
      }
    />
  );

  return (
    <div className="space-y-4">
      <div>
        <ShopAdminTabs />
        <PageHeader title={t("auditTitle")} description={t("auditSubtitle")} />
      </div>
      <div className="flex flex-wrap items-end gap-2" role="search">
        <NativeSelect
          aria-label={t("actor")}
          className="w-auto"
          value={filters.actor_user_id}
          onChange={(e) => setFilters({ actor_user_id: e.target.value })}
        >
          <option value="">{t("anyone")}</option>
          {members.data?.map((m) => (
            <option key={m.user.id} value={m.user.id}>
              {m.user.full_name}
            </option>
          ))}
        </NativeSelect>
        {textFilter("action", t("action"))}
        {textFilter("entity_type", t("entity"))}
        <NativeSelect
          aria-label={t("branchesLabel")}
          className="w-auto"
          value={filters.branch_id}
          onChange={(e) => setFilters({ branch_id: e.target.value })}
        >
          <option value="">{t("anyBranch")}</option>
          {branches.data?.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </NativeSelect>
        <Input
          aria-label={t("dateFrom")}
          type="date"
          className="w-auto"
          value={filters.date_from}
          onChange={(e) => setFilters({ date_from: e.target.value })}
        />
        <Input
          aria-label={t("dateTo")}
          type="date"
          className="w-auto"
          value={filters.date_to}
          onChange={(e) => setFilters({ date_to: e.target.value })}
        />
      </div>

      {log.isError ? (
        <ErrorAlert error={log.error} onRetry={() => log.refetch()} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-8" />
                <TableHead>{t("time")}</TableHead>
                <TableHead>{t("actor")}</TableHead>
                <TableHead>{t("action")}</TableHead>
                <TableHead>{t("entity")}</TableHead>
                <TableHead>{t("ip")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {log.isPending ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    {table("empty")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((entry) => (
                  <AuditRow
                    key={entry.id}
                    entry={entry}
                    open={open === entry.id}
                    onToggle={() => setOpen(open === entry.id ? null : entry.id)}
                    time={format.dateTime(new Date(entry.created_at), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  />
                ))
              )}
            </TableBody>
          </Table>
          {log.hasNextPage ? (
            <div className="flex justify-center border-t border-border p-3">
              <Button
                variant="outline"
                disabled={log.isFetchingNextPage}
                onClick={() => log.fetchNextPage()}
              >
                {log.isFetchingNextPage ? table("loadingMore") : table("loadMore")}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AuditRow({
  entry,
  open,
  onToggle,
  time,
}: {
  entry: Entry;
  open: boolean;
  onToggle: () => void;
  time: string;
}) {
  const t = useTranslations("admin");
  const actor = entry.actor as { full_name?: string; phone?: string } | null;
  const rows = diffRows(entry.old_data, entry.new_data);
  return (
    <Fragment>
      <TableRow className="cursor-pointer" onClick={onToggle} aria-expanded={open}>
        <TableCell>
          {open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}
        </TableCell>
        <TableCell className="tabular whitespace-nowrap">{time}</TableCell>
        <TableCell>{actor?.full_name ?? "—"}</TableCell>
        <TableCell>
          <code className="text-xs">{entry.action}</code>
        </TableCell>
        <TableCell>{entry.entity_type}</TableCell>
        <TableCell className="tabular text-xs">{entry.ip_address}</TableCell>
      </TableRow>
      {open ? (
        <TableRow className="bg-secondary/40 hover:bg-secondary/40">
          <TableCell />
          <TableCell colSpan={5}>
            {rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noChanges")}</p>
            ) : (
              <table className="w-full text-xs" data-testid="audit-diff">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-3" />
                    <th className="py-1 pr-3">{t("oldValues")}</th>
                    <th className="py-1">{t("newValues")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.key}
                      className={row.changed ? "font-semibold" : "text-muted-foreground"}
                    >
                      <td className="py-1 pr-3 align-top">
                        <code>{row.key}</code>
                      </td>
                      <td className="py-1 pr-3 align-top tabular break-all">{row.before}</td>
                      <td className="py-1 align-top tabular break-all">{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TableCell>
        </TableRow>
      ) : null}
    </Fragment>
  );
}
