import { useTranslations } from "next-intl";

import { Card, CardContent } from "@/components/ui/card";

/** Placeholder for PG-45, so the back-office landing page exists. Replaced by F2-07. */
export default function DashboardPage() {
  const t = useTranslations("placeholder");
  return (
    <Card>
      <CardContent className="py-10 text-center text-muted-foreground">
        {t("dashboard")}
      </CardContent>
    </Card>
  );
}
