import type { ReactNode } from "react";
import { AppHeader } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";

/** Sign-in, context choice and account pages (/login, /select-context, /account; M1). */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader action={<LanguageToggle />} />
      <main className="flex flex-1 items-center justify-center p-4">{children}</main>
    </div>
  );
}
