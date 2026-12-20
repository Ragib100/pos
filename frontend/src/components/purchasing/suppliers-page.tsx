"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { PurchasingTabs } from "@/components/purchasing/purchasing-tabs";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call } from "@/lib/api/client";
import { MONEY_PLACES } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import {
  emptySupplierForm,
  purchasingKeys,
  supplierFormFromOut,
  toSupplierBody,
  type SupplierFormValues,
  type SupplierOut,
} from "@/lib/purchasing/goods-receipt";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTER_KEYS = ["q", "status", "has_payable"] as const;

/** PG-57 · Suppliers (`/admin/suppliers`, F2-10). */
export function SuppliersPage() {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const router = useRouter();
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const [filters, setFilters] = useUrlFilters(FILTER_KEYS);
  const [searchInput, setSearchInput] = useState(filters.q);
  const [dialogTarget, setDialogTarget] = useState<SupplierOut | "new" | null>(null);

  const listQuery = useInfiniteQuery({
    queryKey: purchasingKeys.supplierList(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/suppliers", {
          params: {
            query: {
              q: filters.q || undefined,
              status:
                filters.status === "active" || filters.status === "inactive"
                  ? filters.status
                  : undefined,
              has_payable:
                filters.has_payable === "true"
                  ? true
                  : filters.has_payable === "false"
                    ? false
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

  const columns = useMemo<DataTableColumn<SupplierOut>[]>(
    () => [
      {
        id: "name",
        header: common("name"),
        cell: (row) => (
          <div>
            <div className="font-semibold">{row.name}</div>
            {row.contact_person ? (
              <div className="text-xs text-muted-foreground">{row.contact_person}</div>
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
        id: "bin",
        header: common("bin"),
        cell: (row) => <span className="font-mono text-xs">{row.bin_number || "—"}</span>,
      },
      {
        id: "status",
        header: common("status"),
        cell: (row) => (
          <Badge variant={row.status === "active" ? "success" : "warning"}>
            {row.status === "active" ? t("status_active") : t("status_inactive")}
          </Badge>
        ),
      },
      {
        id: "payable",
        header: t("payableBalance"),
        align: "right",
        cell: (row) => (
          <span
            className={
              isPositiveDecimal(row.payable_balance, MONEY_PLACES)
                ? "font-semibold text-destructive"
                : undefined
            }
          >
            {format.money(row.payable_balance)}
          </span>
        ),
      },
    ],
    [common, format, t],
  );

  return (
    <div className="space-y-4">
      <PurchasingTabs />
      <PageHeader
        title={t("suppliersTitle")}
        description={t("suppliersSubtitle")}
        actions={
          <Button
            type="button"
            onClick={() => setDialogTarget("new")}
            data-testid="new-supplier-btn"
          >
            <PlusIcon className="size-4" />
            {t("newSupplier")}
          </Button>
        }
      />

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_auto]"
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
              placeholder={t("supplierSearchPlaceholder")}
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
              <option value="active">{t("status_active")}</option>
              <option value="inactive">{t("status_inactive")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field label={t("payableFilter")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.has_payable}
              onChange={(e) => setFilters({ has_payable: e.target.value || null })}
            >
              <option value="">{common("all")}</option>
              <option value="true">{t("weOweMoney")}</option>
              <option value="false">{t("zeroPayable")}</option>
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
        getRowId={(r) => r.id}
        isLoading={listQuery.isPending}
        hasMore={Boolean(listQuery.hasNextPage)}
        isLoadingMore={listQuery.isFetchingNextPage}
        onLoadMore={() => void listQuery.fetchNextPage()}
        onRowClick={(r) => router.push(`/admin/suppliers/${r.id}`)}
        emptyText={t("emptySuppliers")}
      />

      {dialogTarget ? (
        <SupplierDialog
          supplier={dialogTarget === "new" ? null : dialogTarget}
          onSaved={async () => {
            setDialogTarget(null);
            await queryClient.invalidateQueries({ queryKey: purchasingKeys.suppliers });
          }}
          onClose={() => setDialogTarget(null)}
        />
      ) : null}
    </div>
  );
}

export function SupplierDialog({
  supplier,
  onSaved,
  onClose,
}: {
  supplier: SupplierOut | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("purchasing");
  const common = useTranslations("common");
  const formT = useTranslations("form");

  const [values, setValues] = useState<SupplierFormValues>(() =>
    supplier ? supplierFormFromOut(supplier) : emptySupplierForm(),
  );
  const [tried, setTried] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const body = toSupplierBody(values);
      if (supplier) {
        return call(
          api.PATCH("/api/v1/suppliers/{supplier_id}", {
            params: { path: { supplier_id: supplier.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/suppliers", { body }));
    },
    onSuccess: () => onSaved(),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={common("close")}
        className="max-h-[92vh] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{supplier ? t("editSupplier") : t("newSupplier")}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!values.name.trim() || save.isPending) return;
            save.mutate();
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
                  autoFocus
                  maxLength={150}
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                />
              )}
            </Field>
            <Field label={t("contactPerson")}>
              {(props) => (
                <Input
                  {...props}
                  maxLength={120}
                  value={values.contactPerson}
                  onChange={(e) => setValues((v) => ({ ...v, contactPerson: e.target.value }))}
                />
              )}
            </Field>
            <Field label={common("phone")}>
              {(props) => (
                <Input
                  {...props}
                  maxLength={30}
                  value={values.phone}
                  onChange={(e) => setValues((v) => ({ ...v, phone: e.target.value }))}
                />
              )}
            </Field>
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
            <Field label={common("bin")}>
              {(props) => (
                <Input
                  {...props}
                  maxLength={40}
                  value={values.binNumber}
                  onChange={(e) => setValues((v) => ({ ...v, binNumber: e.target.value }))}
                />
              )}
            </Field>
            <Field label={common("status")}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={values.status}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      status: e.target.value === "inactive" ? "inactive" : "active",
                    }))
                  }
                >
                  <option value="active">{t("status_active")}</option>
                  <option value="inactive">{t("status_inactive")}</option>
                </NativeSelect>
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
          {save.isError ? <ErrorAlert error={save.error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
