"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderIcon, PencilIcon, PlusIcon, Trash2Icon, WalletIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useBranches } from "@/components/admin/branches-page";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { MoneyInput } from "@/components/shared/decimal-input";
import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { api, call, results } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import {
  expenseCategoryLabel,
  expenseKeys,
  expenseListQuery,
  findMethodByCode,
  sumExpenses,
  toAdminExpenseBody,
  validateAdminExpense,
  type ExpenseCategoryOut,
  type ExpenseOut,
  type PaymentMethodOut,
} from "@/lib/expenses/expenses";
import { useNumberFormat } from "@/lib/number-format";
import { useMe } from "@/lib/session/me";
import { todayInTimeZone } from "@/lib/terminal/pos-cart";
import { useUrlFilters } from "@/lib/use-url-filters";

const FILTERS = ["branch_id", "expense_category_id", "date_from", "date_to"] as const;

/**
 * PG-67 · Expenses (`/admin/expenses`, F2-12, FR-SH-04):
 * Filterable expense ledger by branch, category and date range with totals,
 * create/edit/delete dialogs (`expenses.get/create/update/delete`), and
 * expense category management (`expense_categories.create/update/delete`).
 */
export function ExpensesPage() {
  const t = useTranslations("expenses");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const { data: me } = useMe();

  const [filters, setFilters] = useUrlFilters(FILTERS);
  const query = useMemo(() => expenseListQuery(filters), [filters]);

  const [expenseDialog, setExpenseDialog] = useState<{ open: boolean; expenseId: string | null }>({
    open: false,
    expenseId: null,
  });
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [deleting, setDeleting] = useState<ExpenseOut | null>(null);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const branches = useBranches();
  const categoriesQuery = useQuery({
    queryKey: expenseKeys.categories,
    queryFn: () => call(api.GET("/api/v1/expense-categories")).then(results),
    staleTime: 60_000,
  });

  const listQuery = useInfiniteQuery({
    queryKey: expenseKeys.list(query),
    queryFn: ({ pageParam }) =>
      call(
        api.GET("/api/v1/expenses", {
          params: {
            query: {
              ...query,
              cursor: pageParam || undefined,
              limit: 50,
            },
          },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
  });

  const rows = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.results) ?? [],
    [listQuery.data],
  );
  const totalAmount = useMemo(() => sumExpenses(rows), [rows]);

  const deleteExpense = useMutation({
    mutationFn: (id: string) =>
      call(
        api.DELETE("/api/v1/expenses/{expense_id}", {
          params: { path: { expense_id: id } },
        }),
      ),
    onSuccess: async () => {
      setDeleting(null);
      setDeleteError(null);
      await queryClient.invalidateQueries({ queryKey: expenseKeys.all });
    },
    onError: (err) => {
      setDeleteError(err);
    },
  });

  const columns: DataTableColumn<ExpenseOut>[] = [
    {
      id: "date",
      header: t("date"),
      cell: (row) => <span className="tabular whitespace-nowrap">{row.expense_date}</span>,
    },
    {
      id: "category",
      header: t("category"),
      cell: (row) => <span className="font-medium">{row.category.name}</span>,
    },
    {
      id: "branch",
      header: t("branch"),
      cell: (row) => row.branch.name,
    },
    {
      id: "payment",
      header: t("paymentMethod"),
      cell: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="uppercase">{row.payment_method}</span>
          {row.from_drawer ? (
            <Badge variant="default">
              <WalletIcon className="size-3" />
              {t("fromDrawerShort")}
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      id: "note",
      header: t("note"),
      cell: (row) => (
        <span className="block max-w-xs truncate text-muted-foreground">{row.note || "—"}</span>
      ),
    },
    {
      id: "amount",
      header: t("amount"),
      align: "right",
      cell: (row) => <span className="font-semibold">{format.money(row.amount)}</span>,
    },
    {
      id: "actions",
      header: common("actions"),
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${common("edit")} ${row.category.name}`}
            onClick={() => setExpenseDialog({ open: true, expenseId: row.id })}
          >
            <PencilIcon className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`${common("delete")} ${row.category.name}`}
            onClick={() => {
              setDeleteError(null);
              setDeleting(row);
            }}
          >
            <Trash2Icon className="size-4 text-destructive-text" />
          </Button>
        </div>
      ),
    },
  ];

  const categories = categoriesQuery.data ?? [];
  const defaultBranchId =
    filters.branch_id || me?.context?.branch?.id || branches.data?.[0]?.id || "";
  const defaultDate = todayInTimeZone(me?.context?.shop.timezone);

  const deleteConflict =
    isApiError(deleteError) && deleteError.code === "CONFLICT" ? t("closedShiftLocked") : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCategoriesOpen(true)}
              data-testid="manage-categories-btn"
            >
              <FolderIcon className="size-4" />
              {t("manageCategories")}
            </Button>
            <Button
              type="button"
              onClick={() => setExpenseDialog({ open: true, expenseId: null })}
              data-testid="new-expense-btn"
            >
              <PlusIcon className="size-4" />
              {t("newExpense")}
            </Button>
          </div>
        }
      />

      {/* Filter bar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        <Field label={t("category")}>
          {(props) => (
            <NativeSelect
              {...props}
              value={filters.expense_category_id}
              onChange={(e) => setFilters({ expense_category_id: e.target.value })}
            >
              <option value="">{t("allCategories")}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {expenseCategoryLabel(cat, locale)}
                </option>
              ))}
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

      {/* Total strip */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span className="text-sm text-muted-foreground">
            {t("rowsSummary", { count: format.number(rows.length, 0) })}
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-medium text-muted-foreground uppercase">
              {t("totalExpenses")}
            </span>
            <span className="tabular text-lg font-bold" data-testid="expenses-total">
              {format.money(totalAmount)}
            </span>
          </div>
        </CardContent>
      </Card>

      {listQuery.isError ? <ErrorAlert error={listQuery.error} /> : null}
      {deleteConflict ? (
        <Alert variant="warning">{deleteConflict}</Alert>
      ) : deleteError ? (
        <ErrorAlert error={deleteError} />
      ) : null}

      <DataTable
        caption={t("title")}
        columns={columns}
        rows={rows}
        getRowId={(row) => row.id}
        isLoading={listQuery.isLoading}
        emptyText={t("empty")}
        hasMore={Boolean(listQuery.hasNextPage)}
        isLoadingMore={listQuery.isFetchingNextPage}
        onLoadMore={() => void listQuery.fetchNextPage()}
      />

      {expenseDialog.open ? (
        <ExpenseDialog
          expenseId={expenseDialog.expenseId}
          defaultBranchId={defaultBranchId}
          defaultDate={defaultDate}
          onClose={() => setExpenseDialog({ open: false, expenseId: null })}
        />
      ) : null}

      {categoriesOpen ? <ExpenseCategoriesDialog onClose={() => setCategoriesOpen(false)} /> : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("deleteTitle")}
        description={
          deleting
            ? t("deleteText", {
                category: deleting.category.name,
                amount: format.money(deleting.amount),
              })
            : ""
        }
        confirmLabel={common("delete")}
        destructive
        pending={deleteExpense.isPending}
        onConfirm={() => {
          if (deleting) deleteExpense.mutate(deleting.id);
        }}
      />
    </div>
  );
}

function ExpenseDialog({
  expenseId,
  defaultBranchId,
  defaultDate,
  onClose,
}: {
  expenseId: string | null;
  defaultBranchId: string;
  defaultDate: string;
  onClose: () => void;
}) {
  const t = useTranslations("expenses");
  const common = useTranslations("common");

  const branches = useBranches();
  const categoriesQuery = useQuery({
    queryKey: expenseKeys.categories,
    queryFn: () => call(api.GET("/api/v1/expense-categories")).then(results),
  });
  const methodsQuery = useQuery({
    queryKey: ["payment-methods", "for-expenses"],
    queryFn: () =>
      call(api.GET("/api/v1/payment-methods", { params: { query: { is_active: true } } })).then(
        results,
      ),
  });
  const detailQuery = useQuery({
    queryKey: expenseKeys.detail(expenseId ?? ""),
    queryFn: () =>
      call(
        api.GET("/api/v1/expenses/{expense_id}", {
          params: { path: { expense_id: expenseId! } },
        }),
      ),
    enabled: Boolean(expenseId),
  });

  const loading =
    categoriesQuery.isLoading ||
    methodsQuery.isLoading ||
    (Boolean(expenseId) && detailQuery.isLoading);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{expenseId ? t("editExpense") : t("newExpense")}</DialogTitle>
          <DialogDescription>{t("dialogHint")}</DialogDescription>
        </DialogHeader>

        {detailQuery.isError ? <ErrorAlert error={detailQuery.error} /> : null}
        {categoriesQuery.isError ? <ErrorAlert error={categoriesQuery.error} /> : null}
        {methodsQuery.isError ? <ErrorAlert error={methodsQuery.error} /> : null}

        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{common("loading")}</p>
        ) : (
          <ExpenseForm
            key={detailQuery.data?.id ?? "new"}
            initial={detailQuery.data ?? null}
            defaultBranchId={defaultBranchId}
            defaultDate={defaultDate}
            branches={branches.data ?? []}
            categories={categoriesQuery.data ?? []}
            methods={methodsQuery.data ?? []}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExpenseForm({
  initial,
  defaultBranchId,
  defaultDate,
  branches,
  categories,
  methods,
  onClose,
}: {
  initial: ExpenseOut | null;
  defaultBranchId: string;
  defaultDate: string;
  branches: { id: string; name: string }[];
  categories: ExpenseCategoryOut[];
  methods: PaymentMethodOut[];
  onClose: () => void;
}) {
  const t = useTranslations("expenses");
  const common = useTranslations("common");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const initialMethodId = initial
    ? (findMethodByCode(methods, initial.payment_method)?.id ?? methods[0]?.id ?? "")
    : (findMethodByCode(methods, "cash")?.id ?? methods[0]?.id ?? "");

  const [branchId, setBranchId] = useState(initial?.branch.id ?? defaultBranchId);
  const [categoryId, setCategoryId] = useState(initial?.category.id ?? "");
  const [amount, setAmount] = useState<string | null>(initial?.amount ?? null);
  const [expenseDate, setExpenseDate] = useState(initial?.expense_date ?? defaultDate);
  const [paymentMethodId, setPaymentMethodId] = useState(initialMethodId);
  const [fromDrawer, setFromDrawer] = useState(initial?.from_drawer ?? false);
  const [note, setNote] = useState(initial?.note ?? "");
  const [tried, setTried] = useState(false);

  const selectedMethod = methods.find((m) => m.id === paymentMethodId) ?? null;
  const isCash = selectedMethod?.code.trim().toLowerCase() === "cash";

  const errors = useMemo(
    () =>
      validateAdminExpense({
        branchId,
        categoryId,
        amount,
        expenseDate,
        paymentMethodId,
      }),
    [branchId, categoryId, amount, expenseDate, paymentMethodId],
  );

  const save = useMutation({
    mutationFn: () => {
      const body = toAdminExpenseBody({
        branchId,
        categoryId,
        amount: amount ?? "0.00",
        expenseDate,
        paymentMethodId,
        fromDrawer: isCash && fromDrawer,
        note,
      });
      if (initial) {
        return call(
          api.PATCH("/api/v1/expenses/{expense_id}", {
            params: { path: { expense_id: initial.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/expenses", { body }));
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: expenseKeys.all });
      onClose();
    },
  });

  const saveErr: unknown = save.error;
  const customError = isApiError(saveErr)
    ? saveErr.code === "CONFLICT"
      ? t("closedShiftLocked")
      : saveErr.code === "SHIFT_REQUIRED"
        ? t("shiftRequired")
        : null
    : null;

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(errors).length > 0) return;
        save.mutate();
      }}
    >
      {customError ? (
        <Alert variant="warning">{customError}</Alert>
      ) : save.isError ? (
        <ErrorAlert error={save.error} />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={t("branch")}
          required
          error={tried && errors.branch ? t("branchRequired") : undefined}
        >
          {(control) => (
            <NativeSelect
              {...control}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
            >
              <option value="">{t("chooseBranch")}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        <Field
          label={t("category")}
          required
          error={tried && errors.category ? t("categoryRequired") : undefined}
        >
          {(control) => (
            <NativeSelect
              {...control}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">{t("chooseCategory")}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {expenseCategoryLabel(cat, locale)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        <Field
          label={t("amount")}
          required
          error={tried && errors.amount ? t("amountPositive") : undefined}
        >
          {(control) => (
            <MoneyInput {...control} value={amount} onValueChange={setAmount} placeholder="0.00" />
          )}
        </Field>

        <Field
          label={t("date")}
          required
          error={tried && errors.date ? t("dateRequired") : undefined}
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          )}
        </Field>
      </div>

      <Field
        label={t("paymentMethod")}
        required
        error={tried && errors.paymentMethod ? t("paymentMethodRequired") : undefined}
      >
        {(control) => (
          <NativeSelect
            {...control}
            value={paymentMethodId}
            onChange={(e) => {
              const nextId = e.target.value;
              setPaymentMethodId(nextId);
              const next = methods.find((m) => m.id === nextId);
              if (!next || next.code.trim().toLowerCase() !== "cash") {
                setFromDrawer(false);
              }
            }}
          >
            <option value="">{t("choosePaymentMethod")}</option>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>
                {locale === "bn" && m.name_bn ? m.name_bn : m.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>

      {isCash ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id="expense-from-drawer"
            checked={fromDrawer}
            onCheckedChange={(checked) => setFromDrawer(checked === true)}
          />
          <Label htmlFor="expense-from-drawer" className="cursor-pointer text-sm">
            {t("fromDrawerLabel")}
          </Label>
        </div>
      ) : null}

      <Field label={t("note")}>
        {(control) => (
          <Input
            {...control}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("notePlaceholder")}
          />
        )}
      </Field>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button type="submit" disabled={save.isPending} data-testid="expense-dialog-save">
          {save.isPending ? t("saving") : common("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ExpenseCategoriesDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("expenses");
  const common = useTranslations("common");
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [nameBn, setNameBn] = useState("");
  const [editing, setEditing] = useState<ExpenseCategoryOut | null>(null);
  const [tried, setTried] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: expenseKeys.categories,
    queryFn: () => call(api.GET("/api/v1/expense-categories")).then(results),
  });

  const saveCategory = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), name_bn: nameBn.trim() };
      if (editing) {
        return call(
          api.PATCH("/api/v1/expense-categories/{category_id}", {
            params: { path: { category_id: editing.id } },
            body,
          }),
        );
      }
      return call(api.POST("/api/v1/expense-categories", { body }));
    },
    onSuccess: async () => {
      setName("");
      setNameBn("");
      setEditing(null);
      setTried(false);
      await queryClient.invalidateQueries({ queryKey: expenseKeys.categories });
    },
  });

  const deleteCategory = useMutation({
    mutationFn: (id: string) =>
      call(
        api.DELETE("/api/v1/expense-categories/{category_id}", {
          params: { path: { category_id: id } },
        }),
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: expenseKeys.categories });
    },
  });

  const delErr: unknown = deleteCategory.error;
  const inUseError = isApiError(delErr) && delErr.code === "CONFLICT" ? t("categoryInUse") : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("categoriesTitle")}</DialogTitle>
          <DialogDescription>{t("categoriesHint")}</DialogDescription>
        </DialogHeader>

        <form
          noValidate
          className="space-y-3 rounded-lg border border-border bg-secondary/30 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!name.trim()) return;
            saveCategory.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={common("name")}
              required
              error={tried && !name.trim() ? t("categoryNameRequired") : undefined}
            >
              {(control) => (
                <Input {...control} value={name} onChange={(e) => setName(e.target.value)} />
              )}
            </Field>
            <Field label={common("nameBn")}>
              {(control) => (
                <Input {...control} value={nameBn} onChange={(e) => setNameBn(e.target.value)} />
              )}
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            {editing ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setName("");
                  setNameBn("");
                  setTried(false);
                }}
              >
                {common("cancel")}
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              disabled={saveCategory.isPending}
              data-testid="category-save-btn"
            >
              {editing ? common("save") : common("add")}
            </Button>
          </div>
        </form>

        {saveCategory.isError ? <ErrorAlert error={saveCategory.error} /> : null}
        {inUseError ? (
          <Alert variant="warning">{inUseError}</Alert>
        ) : deleteCategory.isError ? (
          <ErrorAlert error={deleteCategory.error} />
        ) : null}

        <div className="max-h-72 divide-y overflow-y-auto rounded-lg border border-border">
          {categoriesQuery.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{common("loading")}</p>
          ) : (categoriesQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("noCategories")}</p>
          ) : (
            (categoriesQuery.data ?? []).map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                data-testid="expense-category-row"
              >
                <div className="min-w-0">
                  <div className="font-medium">{cat.name}</div>
                  {cat.name_bn ? (
                    <div className="text-xs text-muted-foreground">{cat.name_bn}</div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${common("edit")} ${cat.name}`}
                    onClick={() => {
                      setEditing(cat);
                      setName(cat.name);
                      setNameBn(cat.name_bn);
                      setTried(false);
                    }}
                  >
                    <PencilIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${common("delete")} ${cat.name}`}
                    disabled={deleteCategory.isPending}
                    onClick={() => deleteCategory.mutate(cat.id)}
                  >
                    <Trash2Icon className="size-4 text-destructive-text" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
