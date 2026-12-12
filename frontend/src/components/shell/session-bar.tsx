"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOutIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api, call } from "@/lib/api/client";
import { can, useMe } from "@/lib/session/me";
import { LOGIN_PATH } from "@/lib/session/routing";

import { UserBadge } from "./app-header";

/** Left side of the toolbar: shop, branch, register and BIN from auth.me (PAGES.md section 2). */
export function ContextSummary() {
  const { data: me } = useMe();
  const locale = useLocale();
  const t = useTranslations("shell");
  const context = me?.context;
  if (!context) return null;
  const shopName =
    locale === "bn" && context.shop.name_bn ? context.shop.name_bn : context.shop.name;
  return (
    <>
      <span className="font-semibold text-foreground" data-testid="context-shop">
        {shopName}
      </span>
      {context.branch ? (
        <span>
          {t("branch")}: {context.branch.name}
        </span>
      ) : null}
      {context.register ? (
        <span>
          {t("register")}: {context.register.name}
        </span>
      ) : null}
      {context.shop.bin_number ? (
        <span className="tabular">
          {t("bin")} {context.shop.bin_number}
        </span>
      ) : null}
    </>
  );
}

/** Terminal pages: open-shift state from auth.me (shifts.current replaces it in F1-04). */
export function ShiftChip() {
  const { data: me } = useMe();
  const t = useTranslations("shell");
  if (!me?.context) return null;
  return me.context.open_shift_id ? (
    <Badge variant="success">{t("shiftOpen")}</Badge>
  ) : (
    <Badge variant="warning">{t("noShift")}</Badge>
  );
}

/** Name and role, and log out (auth.logout). */
export function UserControls({
  size = "sm",
  afterLogout = LOGIN_PATH,
}: {
  size?: ButtonProps["size"];
  /** Where to go after logging out: /login, or PIN sign-in on a terminal. */
  afterLogout?: string;
}) {
  const { data: me } = useMe();
  const t = useTranslations("shell");
  const router = useRouter();
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => call(api.POST("/api/v1/auth/logout")),
    // Signed out either way: an already ended session is fine here, so no global redirect.
    meta: { skipGlobalErrors: true },
    onSettled: () => {
      queryClient.clear();
      router.replace(afterLogout);
    },
  });
  if (!me) return null;
  return (
    <>
      <UserBadge name={me.user.full_name} role={me.context?.role.name} />
      <Button
        variant="destructive-soft"
        size={size}
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
      >
        <LogOutIcon />
        {logout.isPending ? t("loggingOut") : t("logOut")}
      </Button>
    </>
  );
}

/** Header action in the back office: open the sales counter, for roles that sell. */
export function PosLink() {
  const { data: me } = useMe();
  const t = useTranslations("nav");
  if (!can(me, "sale.create")) return null;
  return (
    <Button asChild>
      <Link href="/pos">{t("pos")}</Link>
    </Button>
  );
}
