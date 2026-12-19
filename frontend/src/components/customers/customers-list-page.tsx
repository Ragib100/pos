"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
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
import { MONEY_PLACES } from "@/lib/decimal";
import {
  adminCustomerKeys,
  emptyCustomerForm,
  toCustomerCreateBody,
  type CustomerFormValues,
  type CustomerGroupOut,
  type CustomerOut,
} from "@/lib/customers/admin-customers";
import { useNumberFormat } from "@/lib/number-format";
import { can, useMe } from "@/lib/session/me";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

import { CustomersTabs } from "./customers-tabs";

const FILTER_KEYS = ["q", "group_id", "has_due", "status"] as const;

/** PG-49 · Customers (`/admin/customers`, F2-08). */
export function CustomersListPage() {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const router = useRouter();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const canManage = can(me, "customer.manage");
  const loyaltyOn = me?.context?.shop.enabled_modules?.loyalty === true;

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [createOpen, setCreateOpen] = useState(false);

  const groupsQuery = useQuery({
    queryKey: adminCustomerKeys.groups,
    queryFn: () => call(api.GET("/api/v1/customer-groups", { params: { query: { page: 1 } } })),
    staleTime: 60_000,
  });
  const groups = groupsQuery.data?.results ?? [];

  const listQuery = useInfiniteQuery({
    queryKey: adminCustomerKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/customers", {
          params: {
            query: {
              q: filters.q || undefined,
              group_id: filters.group_id || undefined,
              has_due:
                filters.has_due === "true" ? true : filters.has_due === "false" ? false : undefined,
              status:
                filters.status === "active" ||
                filters.status === "inactive" ||
                filters.status === "deleted"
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
    () => listQuery.data?.pages.flatMap((p) => p.results) ?? [],
    [listQuery.data],
  );

  const columns = useMemo<DataTableColumn<CustomerOut>[]>(() => {
    const base: DataTableColumn<CustomerOut>[] = [
      {
        id: "name",
        header: common("name"),
        cell: (row) => (
          <div className="flex items-center gap-2">
            <span className="font-semibold">
              {row.status === "deleted" ? t("deletedCustomer") : row.name}
            </span>
            {row.status === "inactive" ? (
              <Badge variant="warning">{t("status_inactive")}</Badge>
            ) : null}
            {row.status === "deleted" ? (
              <Badge variant="destructive">{t("status_deleted")}</Badge>
            ) : null}
          </div>
        ),
      },
      {
        id: "phone",
        header: common("phone"),
        cell: (row) => <span className="font-mono text-xs">{row.phone || "—"}</span>,
      },
      {
        id: "group",
        header: t("group"),
        cell: (row) => (row.group ? <Badge>{row.group.name}</Badge> : "—"),
      },
      {
        id: "due",
        header: t("dueBalance"),
        align: "right",
        cell: (row) => (
          <span
            className={
              isPositiveDecimal(row.due_balance, MONEY_PLACES)
                ? "font-semibold text-destructive"
                : undefined
            }
          >
            {format.money(row.due_balance)}
          </span>
        ),
      },
    ];
    if (loyaltyOn) {
      base.push({
        id: "points",
        header: t("points"),
        align: "right",
        cell: (row) => format.number(row.loyalty_points, 0),
      });
    }
    return base;
  }, [common, format, loyaltyOn, t]);

  return (
    <div className="space-y-4">
      <CustomersTabs />
      <PageHeader
        title={t("listTitle")}
        description={t("listSubtitle")}
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => setCreateOpen(true)}
              data-testid="add-customer-btn"
            >
              <PlusIcon className="size-4" />
              {t("newCustomer")}
            </Button>
          ) : null
        }
      />

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_auto]"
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
              placeholder={t("searchPlaceholder")}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          )}
        </Field>
        <Field label={t("group")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.group_id}
              onChange={(e) => setFilters({ group_id: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label={t("dueFilter")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.has_due}
              onChange={(e) => setFilters({ has_due: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              <option value="true">{t("hasDueOnly")}</option>
              <option value="false">{t("noDueOnly")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={common("status")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.status}
              onChange={(e) => setFilters({ status: e.target.value || null })}
            >
              <option value="">{t("statusDefault")}</option>
              <option value="active">{t("status_active")}</option>
              <option value="inactive">{t("status_inactive")}</option>
              <option value="deleted">{t("status_deleted")}</option>
            </NativeSelect>
          )}
        </Field>
        <div className="flex items-end">
          <Button type="submit" variant="outline">
            {common("search")}
          </Button>
        </div>
      </form>

      {listQuery.isError ? (
        <ErrorAlert error={listQuery.error} onRetry={() => listQuery.refetch()} />
      ) : null}

      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={listQuery.isPending}
        hasMore={Boolean(listQuery.hasNextPage)}
        isLoadingMore={listQuery.isFetchingNextPage}
        onLoadMore={() => void listQuery.fetchNextPage()}
        onRowClick={(row) => router.push(`/admin/customers/${row.id}`)}
        emptyText={t("emptyCustomers")}
      />

      {createOpen ? (
        <NewCustomerDialog
          groups={groups}
          requiredLabel={formT("required")}
          onCreated={async () => {
            setCreateOpen(false);
            await queryClient.invalidateQueries({ queryKey: adminCustomerKeys.all });
          }}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}
    </div>
  );
}

function NewCustomerDialog({
  groups,
  requiredLabel,
  onCreated,
  onClose,
}: {
  groups: CustomerGroupOut[];
  requiredLabel: string;
  onCreated: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("adminCustomers");
  const common = useTranslations("common");
  const [values, setValues] = useState<CustomerFormValues>(() => emptyCustomerForm());
  const [tried, setTried] = useState(false);

  const create = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/customers", {
          body: toCustomerCreateBody(values),
        }),
      ),
    onSuccess: () => onCreated(),
  });

  const nameError = tried && !values.name.trim() ? requiredLabel : undefined;
  const phoneError = tried && !values.phone.trim() ? requiredLabel : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t("newCustomerTitle")}</DialogTitle>
          <DialogDescription>{t("newCustomerHint")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!values.name.trim() || !values.phone.trim() || create.isPending) return;
            create.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={common("name")} required error={nameError}>
              {(props) => (
                <Input
                  {...props}
                  autoFocus
                  maxLength={150}
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                />
              )}
            </Field>
            <Field label={common("phone")} required error={phoneError}>
              {(props) => (
                <Input
                  {...props}
                  maxLength={30}
                  placeholder="017..."
                  value={values.phone}
                  onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
                />
              )}
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={common("email")}>
              {(props) => (
                <Input
                  {...props}
                  type="email"
                  value={values.email}
                  onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
                />
              )}
            </Field>
            <Field label={t("birthday")}>
              {(props) => (
                <Input
                  {...props}
                  type="date"
                  value={values.birthday}
                  onChange={(e) => setValues((v) => ({ ...v, birthday: e.target.value }))}
                />
              )}
            </Field>
          </div>
          <Field label={common("address")}>
            {(props) => (
              <Input
                {...props}
                maxLength={255}
                value={values.address}
                onChange={(e) => setValues((v) => ({ ...v, address: e.target.value }))}
              />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("group")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={values.customerGroupId}
                  onChange={(e) => setValues((v) => ({ ...v, customerGroupId: e.target.value }))}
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
                  value={values.creditLimit || null}
                  onValueChange={(val) => setValues((v) => ({ ...v, creditLimit: val ?? "0.00" }))}
                />
              )}
            </Field>
          </div>

          {create.isError ? <ErrorAlert error={create.error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
