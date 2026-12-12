"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("status");
  const known = status === "active" || status === "inactive" || status === "suspended";
  return (
    <Badge
      variant={status === "active" ? "success" : status === "suspended" ? "destructive" : "default"}
    >
      {known ? t(status) : status}
    </Badge>
  );
}
