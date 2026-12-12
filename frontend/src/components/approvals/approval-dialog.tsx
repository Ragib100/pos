"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState, type ReactNode } from "react";

import { AuthErrorAlert } from "@/components/session/auth-error";
import { ErrorAlert } from "@/components/shared/error-state";
import { PinKeypad } from "@/components/shared/pin-keypad";
import { Alert } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, call } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { cn } from "@/lib/utils";
import type { components } from "@contracts/schema";

export type ApprovalAction = components["schemas"]["ActionEnum"];

/** Thrown when the user closes the approval dialog instead of approving. */
export class ApprovalCancelled extends Error {
  constructor() {
    super("Approval cancelled");
    this.name = "ApprovalCancelled";
  }
}

export function isApprovalCancelled(error: unknown): error is ApprovalCancelled {
  return error instanceof ApprovalCancelled;
}

/**
 * Runs a request that may need a manager's approval (requirements section 3.3, D-088). The
 * first try goes without an approval; on `APPROVAL_REQUIRED` the dialog opens, and after a
 * manager approves, the same request is repeated once with the single-use `approval_id`.
 */
export function useApproval(action: ApprovalAction, entity?: { type: string; id: string }) {
  const waiting = useRef<{ resolve: (id: string) => void; reject: (error: Error) => void } | null>(
    null,
  );
  const [open, setOpen] = useState(false);

  const run = useCallback(async <T,>(request: (approvalId?: string) => Promise<T>): Promise<T> => {
    try {
      return await request();
    } catch (error) {
      if (!isApiError(error, "APPROVAL_REQUIRED")) throw error;
      const approvalId = await new Promise<string>((resolve, reject) => {
        waiting.current = { resolve, reject };
        setOpen(true);
      });
      return request(approvalId);
    }
  }, []);

  const dialog: ReactNode = open ? (
    <ApprovalDialog
      action={action}
      entity={entity}
      onApproved={(id) => {
        setOpen(false);
        waiting.current?.resolve(id);
        waiting.current = null;
      }}
      onCancel={() => {
        setOpen(false);
        waiting.current?.reject(new ApprovalCancelled());
        waiting.current = null;
      }}
    />
  ) : null;

  return { run, dialog };
}

/** PG-39 Manager approval: choose a manager of this branch, who enters their PIN. */
export function ApprovalDialog({
  action,
  entity,
  onApproved,
  onCancel,
}: {
  action: ApprovalAction;
  entity?: { type: string; id: string };
  onApproved: (approvalId: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("approval");
  const common = useTranslations("common");
  const [managerId, setManagerId] = useState("");
  const [pin, setPin] = useState("");
  const managers = useQuery({
    queryKey: ["approvals", "managers", action],
    queryFn: () => call(api.GET("/api/v1/approvals/managers", { params: { query: { action } } })),
    staleTime: 0,
  });
  const chosen = managerId || (managers.data?.length === 1 ? managers.data[0].user_id : "");
  const approve = useMutation({
    mutationFn: (value: string) =>
      call(
        api.POST("/api/v1/approvals", {
          body: {
            action,
            manager_user_id: chosen,
            pin: value,
            entity_type: entity?.type ?? "",
            entity_id: entity?.id ?? null,
            note: "",
          },
        }),
      ),
    // Wrong PIN and locks are shown here, not routed app-wide.
    meta: { skipGlobalErrors: true },
    onSuccess: (result) => onApproved(result.approval_id),
    onError: () => setPin(""),
  });

  return (
    <Dialog open onOpenChange={(next) => !next && onCancel()}>
      <DialogContent closeLabel={common("close")} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t(`action_${action}`)}</DialogDescription>
        </DialogHeader>
        {managers.isError ? (
          <ErrorAlert error={managers.error} onRetry={() => managers.refetch()} />
        ) : managers.isPending ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : managers.data.length === 0 ? (
          <Alert variant="destructive">{t("noManagers")}</Alert>
        ) : (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("manager")}</legend>
              <div className="flex flex-wrap gap-2">
                {managers.data.map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    aria-pressed={chosen === m.user_id}
                    onClick={() => {
                      setManagerId(m.user_id);
                      approve.reset();
                    }}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm font-medium",
                      chosen === m.user_id ? "border-primary bg-primary/10" : "hover:bg-muted",
                    )}
                  >
                    {m.full_name}
                  </button>
                ))}
              </div>
            </fieldset>
            {chosen ? (
              <PinKeypad
                key={chosen}
                value={pin}
                onChange={setPin}
                onSubmit={(value) => approve.mutate(value)}
                disabled={approve.isPending}
                submitLabel={t("approve")}
                autoFocus
              />
            ) : null}
            {approve.isError ? (
              isApiError(approve.error, "AUTH_INVALID_CREDENTIALS") ||
              isApiError(approve.error, "AUTH_LOCKED") ? (
                <AuthErrorAlert
                  error={approve.error}
                  wrongMessage={t("wrongPin")}
                  lockedMessage={(time) => t("locked", { time })}
                />
              ) : isApiError(approve.error, "VALIDATION_ERROR") ? (
                <Alert variant="destructive">{t("notYourself")}</Alert>
              ) : isApiError(approve.error, "PERMISSION_DENIED") ? (
                <Alert variant="destructive">{t("cannotApprove")}</Alert>
              ) : (
                <ErrorAlert error={approve.error} />
              )
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
