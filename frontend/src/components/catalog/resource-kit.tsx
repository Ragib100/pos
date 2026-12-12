"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ErrorAlert } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isApiError } from "@/lib/api/errors";

import { catalogKeys } from "./catalog-api";

/** Edit and delete buttons for one row of a catalog table. */
export function RowActions({
  label,
  onEdit,
  onDelete,
}: {
  label: string;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const common = useTranslations("common");
  return (
    <div className="flex justify-end gap-1">
      {onEdit ? (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${common("edit")} ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onEdit();
          }}
        >
          <PencilIcon />
        </Button>
      ) : null}
      {onDelete ? (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${common("delete")} ${label}`}
          onClick={(event) => {
            event.stopPropagation();
            onDelete();
          }}
        >
          <Trash2Icon />
        </Button>
      ) : null}
    </div>
  );
}

export function NewButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <PlusIcon />
      {label}
    </Button>
  );
}

/** Dialog shell for a catalog form: title, fields, a non-field error, Cancel and Save. */
export function FormDialog({
  title,
  onClose,
  onSubmit,
  pending,
  error,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  pending: boolean;
  error: unknown;
  children: ReactNode;
  wide?: boolean;
}) {
  const common = useTranslations("common");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={common("close")} className={wide ? "sm:max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
          {error && !isApiError(error, "VALIDATION_ERROR") ? <ErrorAlert error={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {common("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {common("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Delete X?" with the server call; the catalog lists refresh afterwards. `hint` says what
 * deleting does for this kind of row (D-085: refused when in use, or set inactive instead).
 */
export function useDeleteConfirm<T>({
  remove,
  nameOf,
  hint,
}: {
  remove: (row: T) => Promise<unknown>;
  nameOf: (row: T) => string;
  hint: string;
}) {
  const t = useTranslations("catalog");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<T | null>(null);
  const mutation = useMutation({
    mutationFn: remove,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: catalogKeys.all });
      setTarget(null);
    },
  });
  const dialog = target ? (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          setTarget(null);
          mutation.reset();
        }
      }}
      title={t("deleteTitle", { name: nameOf(target) })}
      description={hint}
      confirmLabel={common("delete")}
      destructive
      pending={mutation.isPending}
      error={mutation.error}
      onConfirm={() => mutation.mutate(target)}
    />
  ) : null;
  return { ask: setTarget, dialog };
}
