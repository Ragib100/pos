"use client";

import { KeyboardIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatShortcut } from "@/lib/shortcuts/keys";
import { useRegisteredShortcuts, useShortcut } from "@/lib/shortcuts/shortcut-provider";

/**
 * Help & quick-start overlay (`Ctrl + /`): lists active page keyboard shortcuts and a concise
 * 4-step cashier counter training guide in Bangla and English (F2-14).
 */
export function ShortcutHelp({ size = "sm" }: { size?: ButtonProps["size"] }) {
  const t = useTranslations("shortcuts");
  const [open, setOpen] = useState(false);
  const shortcuts = useRegisteredShortcuts();
  useShortcut("ctrl+/", () => setOpen((value) => !value), { description: t("help") });

  const listed = shortcuts.filter((entry) => entry.layer === "page");

  return (
    <>
      <Button
        variant="outline"
        size={size === "touch" ? "icon-touch" : "icon"}
        aria-label={t("help")}
        title={`${t("help")} (Ctrl + /)`}
        onClick={() => setOpen(true)}
      >
        <KeyboardIcon />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("close")} className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          {listed.length ? (
            <dl className="divide-y divide-border">
              {listed.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-4 py-2 text-sm"
                >
                  <dt>{entry.description}</dt>
                  <dd>
                    <kbd className="rounded-md border border-border bg-secondary px-2 py-0.5 tabular text-xs font-semibold">
                      {formatShortcut(entry.keys)}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{t("none")}</p>
          )}

          {/* 30-minute cashier onboarding quick guide (F2-14) */}
          <section
            aria-labelledby="quick-guide-heading"
            className="space-y-2 rounded-lg border border-border bg-secondary/30 p-3"
            data-testid="cashier-quick-guide"
          >
            <h3 id="quick-guide-heading" className="text-sm font-semibold">
              {t("quickGuideTitle")}
            </h3>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
              <li>{t("quickGuideStep1")}</li>
              <li>{t("quickGuideStep2")}</li>
              <li>{t("quickGuideStep3")}</li>
              <li>{t("quickGuideStep4")}</li>
            </ol>
          </section>
        </DialogContent>
      </Dialog>
    </>
  );
}
