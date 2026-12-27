"use client";

import { DownloadIcon, PrinterIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { reportExportHref, type ReportExportName } from "@/lib/reports/reports";
import { can, useMe } from "@/lib/session/me";

/**
 * Shared Print + PDF/Excel export toolbar for report pages (PG-33, PG-46, PG-69..PG-74).
 * Export links appear only when the user holds `report.export` (API.md 4.15).
 */
export function ReportActions({
  name,
  params,
}: {
  name: ReportExportName;
  params: Record<string, string | number | boolean | null | undefined>;
}) {
  const t = useTranslations("reports");
  const { data: me } = useMe();
  const canExport = can(me, "report.export");

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {canExport ? (
        <>
          <Button variant="outline" size="sm" asChild>
            <a href={reportExportHref(name, "pdf", params)} download data-testid="export-pdf-link">
              <DownloadIcon className="size-4" />
              {t("exportPdf")}
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a
              href={reportExportHref(name, "xlsx", params)}
              download
              data-testid="export-xlsx-link"
            >
              <DownloadIcon className="size-4" />
              {t("exportExcel")}
            </a>
          </Button>
        </>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => window.print()}
        data-testid="print-report-btn"
      >
        <PrinterIcon className="size-4" />
        {t("printReport")}
      </Button>
    </div>
  );
}
