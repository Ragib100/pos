import { useTranslations } from "next-intl";

import { Card, CardContent } from "@/components/ui/card";

/** Placeholder for PG-40, so the terminal landing page exists. Replaced by F1-05. */
export default function PosPage() {
  const t = useTranslations("placeholder");
  return (
    <Card>
      <CardContent className="py-10 text-center text-muted-foreground">{t("pos")}</CardContent>
    </Card>
  );
}
