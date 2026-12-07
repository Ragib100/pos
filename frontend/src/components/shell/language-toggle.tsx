"use client";

import { LanguagesIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { writeLocaleCookie } from "@/i18n/set-locale";

/** Switches between Bangla and English. Client only; the cookie is read on the next render. */
export function LanguageToggle({ size = "sm" }: { size?: ButtonProps["size"] }) {
  const locale = useLocale();
  const t = useTranslations("shell");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size={size}
      disabled={pending}
      aria-label={t("language")}
      onClick={() => {
        writeLocaleCookie(locale === "bn" ? "en" : "bn");
        startTransition(() => router.refresh());
      }}
    >
      <LanguagesIcon />
      {t("switchLanguage")}
    </Button>
  );
}
