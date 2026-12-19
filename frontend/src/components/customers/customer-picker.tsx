"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, call } from "@/lib/api/client";
import { MONEY_PLACES, toAsciiDigits } from "@/lib/decimal";
import { useNumberFormat } from "@/lib/number-format";
import {
  customerKeys,
  looksLikePhone,
  toCustomerLookup,
  useCustomerLookup,
  type CustomerLookup,
} from "@/lib/terminal/customers";
import { isPositiveDecimal } from "@/lib/terminal/pos-cart";

/**
 * Shared customer picker (PAGES.md section 19, reused by PG-40, PG-54 and PG-55):
 * Search by phone number or name (`customers.lookup`) with optional quick-create (`customers.create`).
 */
export function CustomerPicker({
  onPick,
  allowCreate = true,
  autoFocus = false,
  selectedId,
}: {
  onPick: (customer: CustomerLookup) => void;
  allowCreate?: boolean;
  autoFocus?: boolean;
  selectedId?: string | null;
}) {
  const t = useTranslations("counterCustomers");
  const common = useTranslations("common");
  const formT = useTranslations("form");
  const format = useNumberFormat();
  const queryClient = useQueryClient();

  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [triedCreate, setTriedCreate] = useState(false);

  const lookup = useCustomerLookup(query);

  const createCustomer = useMutation({
    mutationFn: () =>
      call(
        api.POST("/api/v1/customers", {
          body: {
            name: newName.trim(),
            phone: toAsciiDigits(newPhone).trim(),
          },
        }),
      ),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: customerKeys.all });
      setCreating(false);
      setNewName("");
      setNewPhone("");
      setTriedCreate(false);
      onPick(toCustomerLookup(created));
    },
  });

  const openCreate = () => {
    const trimmed = query.trim();
    if (looksLikePhone(trimmed)) {
      setNewPhone(toAsciiDigits(trimmed));
      setNewName("");
    } else {
      setNewName(trimmed);
      setNewPhone("");
    }
    setTriedCreate(false);
    createCustomer.reset();
    setCreating(true);
  };

  if (creating) {
    const nameError = triedCreate && !newName.trim() ? formT("required") : undefined;
    const phoneError = triedCreate && !newPhone.trim() ? formT("required") : undefined;

    return (
      <form
        noValidate
        className="space-y-3 rounded-lg border bg-muted/20 p-4"
        data-testid="new-customer-form"
        onSubmit={(event) => {
          event.preventDefault();
          setTriedCreate(true);
          if (!newName.trim() || !newPhone.trim()) return;
          createCustomer.mutate();
        }}
      >
        <h3 className="text-sm font-semibold">{t("newCustomerTitle")}</h3>
        <Field label={common("name")} required error={nameError}>
          {(props) => (
            <Input
              {...props}
              autoFocus
              maxLength={150}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          )}
        </Field>
        <Field label={common("phone")} required error={phoneError}>
          {(props) => (
            <Input
              {...props}
              maxLength={30}
              placeholder="017..."
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
            />
          )}
        </Field>
        {createCustomer.isError ? <ErrorAlert error={createCustomer.error} /> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setCreating(false)}>
            {common("cancel")}
          </Button>
          <Button type="submit" size="sm" disabled={createCustomer.isPending}>
            {t("createAndSelect")}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Input
          type="search"
          autoFocus={autoFocus}
          className="h-11 flex-1"
          aria-label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {allowCreate ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 shrink-0"
            onClick={openCreate}
            data-testid="new-customer-btn"
          >
            <UserPlusIcon className="size-4" />
            {t("newCustomer")}
          </Button>
        ) : null}
      </div>

      {lookup.isError ? <ErrorAlert error={lookup.error} onRetry={() => lookup.refetch()} /> : null}

      {query.trim().length < 2 ? (
        <p className="text-xs text-muted-foreground">{t("searchHint")}</p>
      ) : lookup.isPending ? (
        <p className="text-sm text-muted-foreground">{common("loading")}</p>
      ) : (lookup.data?.length ?? 0) === 0 ? (
        <div className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
          <p>{t("noMatch")}</p>
          {allowCreate ? (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={openCreate}>
              <UserPlusIcon className="size-4" />
              {t("newCustomer")}
            </Button>
          ) : null}
        </div>
      ) : (
        <ul
          className="max-h-72 divide-y overflow-y-auto rounded-md border"
          data-testid="customer-lookup-list"
        >
          {(lookup.data ?? []).map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onClick={() => onPick(customer)}
                className={
                  selectedId === customer.id
                    ? "flex w-full items-center justify-between gap-3 bg-primary/10 px-3 py-2.5 text-left"
                    : "flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted/50"
                }
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{customer.name}</span>
                    {customer.group ? <Badge>{customer.group.name}</Badge> : null}
                  </div>
                  <p className="font-mono text-xs text-muted-foreground">{customer.phone}</p>
                </div>
                <div className="shrink-0 space-y-0.5 text-right tabular text-xs">
                  <div>
                    {t("pointsLabel", { points: format.number(customer.loyalty_points, 0) })}
                  </div>
                  {isPositiveDecimal(customer.due_balance, MONEY_PLACES) ? (
                    <div className="font-semibold text-destructive">
                      {t("dueLabel", { amount: format.money(customer.due_balance) })}
                    </div>
                  ) : null}
                  {isPositiveDecimal(customer.store_credit_balance, MONEY_PLACES) ? (
                    <div className="text-success-text">
                      {t("storeCreditLabel", {
                        amount: format.money(customer.store_credit_balance),
                      })}
                    </div>
                  ) : null}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
