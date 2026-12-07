import type { ReactNode } from "react";
import { AppHeader, AppToolbar } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";

/**
 * Cashier terminal (/pos/**, F1 tasks). Client rendered (D-023), full width, touch sizes.
 * The shift chip, the open/close shift button, Lock and the idle lock arrive with F1-00 and F1-01.
 */
export default function TerminalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader wide homeHref="/pos" />
      <AppToolbar wide>
        <LanguageToggle size="touch" />
      </AppToolbar>
      <main className="w-full flex-1 px-4 py-4">{children}</main>
    </div>
  );
}
