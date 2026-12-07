import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Three-zone top bar from the reference design: brand, one line of navigation, and a single
 * primary action. Below it, a toolbar with the context (shop, branch, register) and user controls.
 */
export function AppHeader({
  nav,
  action,
  homeHref = "/",
  wide = false,
}: {
  nav?: ReactNode;
  action?: ReactNode;
  homeHref?: string;
  /** Terminal pages use the full screen width. */
  wide?: boolean;
}) {
  const t = useTranslations("app");
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card">
      <div
        className={cn(
          "mx-auto flex h-16 items-center justify-between gap-4 px-4",
          !wide && "max-w-7xl",
        )}
      >
        <Link
          href={homeHref}
          className="shrink-0 text-lg font-bold tracking-tight whitespace-nowrap text-foreground"
        >
          {t("name")}
        </Link>
        <div className="flex min-w-0 flex-1 justify-center">{nav}</div>
        <div className="flex shrink-0 items-center gap-2">{action}</div>
      </div>
    </header>
  );
}

export function AppToolbar({
  context,
  children,
  wide = false,
}: {
  /** Left side: shop, branch, register, BIN. */
  context?: ReactNode;
  /** Right side: user badge, language, lock and log out. */
  children?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="border-b border-border bg-card">
      <div
        className={cn(
          "mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs",
          !wide && "max-w-7xl",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-3 text-muted-foreground">
          {context}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">{children}</div>
      </div>
    </div>
  );
}

/** Name and role chip shown in the toolbar. */
export function UserBadge({ name, role }: { name: string; role?: string }) {
  return (
    <div className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 font-semibold text-foreground">
      <span>{name}</span>
      {role ? (
        <span className="rounded bg-inverse px-1.5 py-0.5 text-[10px] text-inverse-foreground uppercase">
          {role}
        </span>
      ) : null}
    </div>
  );
}
