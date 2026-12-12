"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, DownloadIcon, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useNumberFormat } from "@/lib/number-format";

import { catalogKeys } from "./catalog-api";
import { CatalogTabs } from "./catalog-tabs";
import {
  canApply,
  IMPORT_MAX_ROWS,
  isImportFile,
  sortedErrors,
  uploadImport,
  type ImportResult,
} from "./import-logic";

type ErrorRow = ImportResult["errors"][number];

/** PG-24 Import products (FR-PR-04): template, check the file, then import (D-035). */
export function ImportPage() {
  const t = useTranslations("catalog");
  const format = useNumberFormat();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [wrongType, setWrongType] = useState(false);

  const check = useMutation({ mutationFn: (f: File) => uploadImport(f, "dry_run") });
  const apply = useMutation({
    mutationFn: (f: File) => uploadImport(f, "apply"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.all }),
  });
  const result = check.data ?? null;
  const number = (value: number) => format.quantity(String(value));

  const columns: DataTableColumn<ErrorRow>[] = [
    { id: "row", header: t("row"), align: "right", cell: (e) => number(e.row) },
    {
      id: "field",
      header: t("field"),
      cell: (e) => <span className="font-mono text-xs">{e.field}</span>,
    },
    { id: "message", header: t("problem"), cell: (e) => e.message },
  ];

  return (
    <div>
      <CatalogTabs />
      <PageHeader
        title={t("importTitle")}
        description={t("importSubtitle", { max: number(IMPORT_MAX_ROWS) })}
      />
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("step1")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <a href="/api/v1/products/import-template?format=csv" download>
                <DownloadIcon />
                {t("templateCsv")}
              </a>
            </Button>
            <Button variant="outline" asChild>
              <a href="/api/v1/products/import-template?format=xlsx" download>
                <DownloadIcon />
                {t("templateExcel")}
              </a>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("step2")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block max-w-md space-y-1.5 text-sm font-medium">
              {t("chooseFile")}
              <Input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={check.isPending || apply.isPending}
                onChange={(event) => {
                  const chosen = event.target.files?.[0] ?? null;
                  check.reset();
                  apply.reset();
                  setFile(null);
                  setWrongType(false);
                  if (!chosen) return;
                  if (!isImportFile(chosen.name)) {
                    setWrongType(true);
                    return;
                  }
                  setFile(chosen);
                  check.mutate(chosen);
                }}
              />
            </label>
            {wrongType ? <Alert variant="destructive">{t("wrongFileType")}</Alert> : null}
            {check.isPending ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2Icon className="size-4 animate-spin" />
                {t("checking")}
              </p>
            ) : null}
            {check.isError ? <ErrorAlert error={check.error} /> : null}
            {result ? (
              <div className="space-y-3" data-testid="check-result">
                <p className="text-sm">
                  {t("checkSummary", {
                    total: number(result.rows_total),
                    ok: number(
                      result.rows_ok ??
                        result.rows_total - new Set(result.errors.map((e) => e.row)).size,
                    ),
                    errors: number(result.errors.length),
                  })}
                </p>
                {result.errors.length > 0 ? (
                  <>
                    <Alert variant="destructive">{t("fixAndRetry")}</Alert>
                    <DataTable
                      columns={columns}
                      rows={sortedErrors(result)}
                      getRowId={(e) => `${e.row}-${e.field}-${e.message}`}
                      caption={t("errorsCaption")}
                    />
                  </>
                ) : result.rows_total === 0 ? (
                  <Alert variant="destructive">{t("emptyFile")}</Alert>
                ) : (
                  <Alert>{t("readyToImport")}</Alert>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("step3")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button
              disabled={!file || !canApply(result) || apply.isPending || apply.isSuccess}
              onClick={() => file && apply.mutate(file)}
            >
              {apply.isPending ? <Loader2Icon className="animate-spin" /> : null}
              {apply.isPending ? t("importing") : t("importButton")}
            </Button>
            {apply.isError ? <ErrorAlert error={apply.error} /> : null}
            {apply.data ? (
              <Alert data-testid="import-summary">
                <span className="flex items-center gap-2">
                  <CheckCircle2Icon className="size-4" />
                  {t("importSummary", {
                    created: number(apply.data.rows_created ?? 0),
                    updated: number(apply.data.rows_updated ?? 0),
                    errors: number(apply.data.errors.length),
                  })}
                </span>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
