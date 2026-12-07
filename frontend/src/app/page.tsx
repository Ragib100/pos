import Link from "next/link";
import { useTranslations } from "next-intl";

import { AppHeader } from "@/components/shell/app-header";
import { LanguageToggle } from "@/components/shell/language-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Temporary landing page. F1-00 replaces it with the redirect to each role's landing page. */
export default function HomePage() {
  const t = useTranslations("home");
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader action={<LanguageToggle />} />
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="w-full max-w-md rounded-2xl">
          <CardContent className="space-y-4 p-8">
            <h1 className="text-xl font-bold">{t("title")}</h1>
            <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
            <Button asChild size="lg" className="w-full">
              <Link href="/design-system">{t("designSystem")}</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
