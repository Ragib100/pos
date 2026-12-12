"use client";

import { CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Shows a secret the server returns only once: a temporary password (D-063) or a register's
 * device code (D-033). It lives only in this dialog's state and is dropped when it closes.
 */
export function SecretOnceDialog({
  title,
  secret,
  onClose,
}: {
  title: string;
  secret: string | null;
  onClose: () => void;
}) {
  const t = useTranslations("common");
  const s = useTranslations("secret");
  const [copied, setCopied] = useState(false);

  return (
    <Dialog
      open={secret !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent closeLabel={t("close")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Alert variant="warning">{s("shownOnce")}</Alert>
        <div className="flex items-center gap-2">
          <code
            data-testid="secret-value"
            className="flex-1 rounded-lg border border-border bg-secondary px-3 py-2 tabular text-lg font-bold break-all select-all"
          >
            {secret}
          </code>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(secret ?? "");
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            <CopyIcon />
            {copied ? t("copied") : t("copy")}
          </Button>
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              setCopied(false);
              onClose();
            }}
          >
            {s("done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
