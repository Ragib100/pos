"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ErrorAlert } from "@/components/shared/error-state";
import { Field } from "@/components/shared/field";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import {
  defaultRequiresReference,
  PAYMENT_METHOD_CODES,
  type PaymentMethodCode,
} from "@/lib/sales/admin-sales";
import type { PaymentMethodOut } from "@/lib/terminal/pos-cart";

import { ShopAdminTabs } from "./shop-admin-tabs";

const PAYMENT_METHODS_KEY = ["payment-methods"] as const;

/** PG-48 · Payment methods (`/admin/settings/payment-methods`, F2-05, FR-P-01). */
export function PaymentMethodsPage() {
  const t = useTranslations("paymentMethods");
  const common = useTranslations("common");
  const statusT = useTranslations("status");
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState<PaymentMethodOut | "new" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const methods = useQuery({
    queryKey: [...PAYMENT_METHODS_KEY, "all"],
    queryFn: () => call(api.GET("/api/v1/payment-methods")).then(results),
  });

  const toggleActive = useMutation({
    mutationFn: (method: PaymentMethodOut) =>
      call(
        api.PATCH("/api/v1/payment-methods/{method_id}", {
          params: { path: { method_id: method.id } },
          body: { is_active: !method.is_active },
        }),
      ),
    onSuccess: async () => {
      setFeedback(common("saved"));
      await queryClient.invalidateQueries({ queryKey: PAYMENT_METHODS_KEY });
    },
  });

  const codeLabel = (code: string) => {
    switch (code) {
      case "cash":
        return t("code_cash");
      case "card":
        return t("code_card");
      case "bkash":
        return t("code_bkash");
      case "nagad":
        return t("code_nagad");
      case "rocket":
        return t("code_rocket");
      case "credit":
        return t("code_credit");
      case "gift_card":
        return t("code_gift_card");
      case "loyalty":
        return t("code_loyalty");
      case "store_credit":
        return t("code_store_credit");
      default:
        return code;
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <ShopAdminTabs />
        <PageHeader
          title={t("title")}
          description={t("subtitle")}
          actions={
            <Button
              type="button"
              onClick={() => {
                setFeedback(null);
                setEditing("new");
              }}
            >
              <PlusIcon className="size-4" />
              {t("addMethod")}
            </Button>
          }
        />
      </div>

      {feedback ? (
        <Alert variant="success" role="status">
          {feedback}
        </Alert>
      ) : null}
      {toggleActive.isError ? <ErrorAlert error={toggleActive.error} /> : null}

      {methods.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : methods.isError ? (
        <ErrorAlert error={methods.error} onRetry={() => methods.refetch()} />
      ) : methods.data.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table data-testid="payment-methods-table">
            <TableHeader>
              <TableRow>
                <TableHead>{common("name")}</TableHead>
                <TableHead>{common("type")}</TableHead>
                <TableHead>{t("requiresRef")}</TableHead>
                <TableHead>{common("status")}</TableHead>
                <TableHead className="text-right">{common("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {methods.data.map((method) => (
                <TableRow key={method.id}>
                  <TableCell>
                    <div className="font-medium">{method.name}</div>
                    {method.name_bn ? (
                      <div className="text-xs text-muted-foreground">{method.name_bn}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge>{codeLabel(method.code)}</Badge>
                  </TableCell>
                  <TableCell>
                    {method.requires_reference ? (
                      <Badge variant="warning">{common("yes")}</Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">{common("no")}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={method.is_active ? "success" : "default"}>
                      {method.is_active ? statusT("active") : statusT("inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setFeedback(null);
                          setEditing(method);
                        }}
                      >
                        <PencilIcon className="size-3.5" />
                        {common("edit")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={toggleActive.isPending}
                        onClick={() => toggleActive.mutate(method)}
                      >
                        {method.is_active ? t("disable") : t("enable")}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing ? (
        <PaymentMethodDialog
          initial={editing === "new" ? null : editing}
          codeLabel={codeLabel}
          onSaved={async () => {
            setEditing(null);
            setFeedback(common("saved"));
            await queryClient.invalidateQueries({ queryKey: PAYMENT_METHODS_KEY });
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function PaymentMethodDialog({
  initial,
  codeLabel,
  onSaved,
  onClose,
}: {
  initial: PaymentMethodOut | null;
  codeLabel: (code: string) => string;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("paymentMethods");
  const common = useTranslations("common");
  const formT = useTranslations("form");

  const [code, setCode] = useState<PaymentMethodCode>(
    (initial?.code as PaymentMethodCode | undefined) ?? "bkash",
  );
  const [name, setName] = useState(initial?.name ?? "");
  const [nameBn, setNameBn] = useState(initial?.name_bn ?? "");
  const [requiresReference, setRequiresReference] = useState(
    initial ? initial.requires_reference : defaultRequiresReference("bkash"),
  );
  const [isActive, setIsActive] = useState(initial ? initial.is_active : true);
  const [tried, setTried] = useState(false);

  const save = useMutation({
    mutationFn: () => {
      const trimmedName = name.trim();
      const trimmedBn = nameBn.trim();
      if (initial) {
        return call(
          api.PATCH("/api/v1/payment-methods/{method_id}", {
            params: { path: { method_id: initial.id } },
            body: {
              name: trimmedName,
              name_bn: trimmedBn,
              requires_reference: requiresReference,
              is_active: isActive,
            },
          }),
        );
      }
      return call(
        api.POST("/api/v1/payment-methods", {
          body: {
            code,
            name: trimmedName,
            name_bn: trimmedBn,
            requires_reference: requiresReference,
            is_active: isActive,
          },
        }),
      );
    },
    onSuccess: () => onSaved(),
  });

  const nameError = tried && !name.trim() ? formT("required") : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{initial ? t("editTitle") : t("newTitle")}</DialogTitle>
          <DialogDescription>{t("dialogHint")}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!name.trim()) return;
            save.mutate();
          }}
        >
          <Field label={common("type")} required>
            {(props) => (
              <NativeSelect
                {...props}
                value={code}
                disabled={Boolean(initial)}
                onChange={(e) => {
                  const nextCode = e.target.value as PaymentMethodCode;
                  setCode(nextCode);
                  setRequiresReference(defaultRequiresReference(nextCode));
                }}
              >
                {PAYMENT_METHOD_CODES.map((c) => (
                  <option key={c} value={c}>
                    {codeLabel(c)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>

          <Field label={common("name")} required error={nameError}>
            {(props) => (
              <Input
                {...props}
                autoFocus
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>

          <Field label={common("nameBn")}>
            {(props) => (
              <Input
                {...props}
                maxLength={100}
                value={nameBn}
                onChange={(e) => setNameBn(e.target.value)}
              />
            )}
          </Field>

          <div className="space-y-2.5 pt-1">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <Checkbox
                checked={requiresReference}
                onCheckedChange={(checked) => setRequiresReference(checked === true)}
              />
              <span>
                <span className="font-medium">{t("requiresRefLabel")}</span>
                <span className="block text-xs text-muted-foreground">{t("requiresRefHint")}</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
              <Checkbox
                checked={isActive}
                onCheckedChange={(checked) => setIsActive(checked === true)}
              />
              <span className="font-medium">{t("activeLabel")}</span>
            </label>
          </div>

          {save.isError ? <ErrorAlert error={save.error} /> : null}

          <DialogFooter className="gap-2">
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
