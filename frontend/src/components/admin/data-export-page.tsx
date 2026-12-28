"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2Icon, DownloadIcon, Loader2Icon, ShieldCheckIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { ShopAdminTabs } from "@/components/admin/shop-admin-tabs";
import { ErrorAlert } from "@/components/shared/error-state";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  clampProgress,
  EXPORT_SCOPES,
  exportJobKeys,
  exportScopeKey,
  fetchExportJob,
  isJobRunning,
  jobStatusKey,
  startShopExport,
  type ExportScope,
} from "@/lib/admin/data-export";
import { useNumberFormat } from "@/lib/number-format";

/**
 * PG-75 · Export shop data (`/admin/settings/data-export`, F2-14, NFR-07):
 * Owner selects which records to include (empty = everything), starts a background archive
 * via `shop.export` (202 `{ job_id }`), polls `jobs.get` every 2 seconds showing a progress bar,
 * and presents the short-lived signed `result_url` download link when ready (D-035, D-036).
 */
export function DataExportPage() {
  const t = useTranslations("dataExport");
  const format = useNumberFormat();
  const dates = useFormatter();

  const [selected, setSelected] = useState<ExportScope[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);

  const startMutation = useMutation({
    mutationFn: () => startShopExport(selected),
    onSuccess: ({ job_id }) => {
      setJobId(job_id);
    },
  });

  const jobQuery = useQuery({
    queryKey: exportJobKeys.job(jobId ?? ""),
    queryFn: () => fetchExportJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return !status || isJobRunning(status) ? 2000 : false;
    },
  });

  const job = jobQuery.data ?? null;
  const running = Boolean(jobId) && (!job || isJobRunning(job.status));
  const progress = clampProgress(job?.progress, job?.status);
  const statusLabel = t(jobStatusKey(job?.status ?? "queued"));

  function toggleScope(scope: ExportScope, checked: boolean) {
    setSelected((prev) =>
      checked ? (prev.includes(scope) ? prev : [...prev, scope]) : prev.filter((s) => s !== scope),
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <ShopAdminTabs />
        <PageHeader title={t("title")} description={t("subtitle")} />
      </div>

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheckIcon className="size-4 text-primary" />
            {t("scopeTitle")}
          </CardTitle>
          <CardDescription>{t("scopeHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={running}
              onClick={() => setSelected([...EXPORT_SCOPES])}
            >
              {t("selectAll")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={running || selected.length === 0}
              onClick={() => setSelected([])}
            >
              {t("clearSelection")}
            </Button>
            <span className="text-xs text-muted-foreground">
              {selected.length === 0
                ? t("exportingEverything")
                : t("selectedCount", { count: format.number(selected.length, 0) })}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {EXPORT_SCOPES.map((scope) => {
              const id = `export-scope-${scope}`;
              const checked = selected.includes(scope);
              return (
                <div
                  key={scope}
                  className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5"
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    disabled={running}
                    onCheckedChange={(val) => toggleScope(scope, val === true)}
                  />
                  <Label htmlFor={id} className="cursor-pointer text-sm">
                    {t(exportScopeKey(scope))}
                  </Label>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-muted-foreground">{t("tenantIsolationNote")}</p>

          {startMutation.isError ? <ErrorAlert error={startMutation.error} /> : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              disabled={startMutation.isPending || running}
              onClick={() => startMutation.mutate()}
              data-testid="start-export-btn"
            >
              {startMutation.isPending || running ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <DownloadIcon className="size-4" />
              )}
              {running ? t("exportInProgress") : t("startExport")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {jobId ? (
        <Card className="max-w-3xl" data-testid="export-job-card">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle className="text-base">{t("jobTitle")}</CardTitle>
            <Badge
              variant={
                job?.status === "done"
                  ? "success"
                  : job?.status === "failed"
                    ? "destructive"
                    : "warning"
              }
              data-testid="export-job-status"
            >
              {statusLabel}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {jobQuery.isError ? (
              <ErrorAlert error={jobQuery.error} onRetry={() => void jobQuery.refetch()} />
            ) : null}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t("progressLabel")}</span>
                <span className="tabular font-semibold text-foreground">
                  {format.number(progress, 0)}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={t("progressLabel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="h-3 w-full overflow-hidden rounded-full bg-secondary"
              >
                <div
                  className="h-full bg-primary transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            {job?.status === "done" && job.result_url ? (
              <div className="space-y-3">
                <Alert variant="success">
                  <div className="flex items-center gap-2">
                    <CheckCircle2Icon className="size-4 shrink-0" />
                    <span>{t("readyMessage")}</span>
                  </div>
                </Alert>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button asChild data-testid="download-export-link">
                    <a href={job.result_url} download>
                      <DownloadIcon className="size-4" />
                      {t("downloadArchive")}
                    </a>
                  </Button>
                  {job.finished_at ? (
                    <span className="text-xs text-muted-foreground">
                      {t("finishedAt", {
                        time: dates.dateTime(new Date(job.finished_at), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }),
                      })}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{t("signedUrlNote")}</p>
              </div>
            ) : null}

            {job?.status === "failed" ? (
              <Alert variant="destructive" data-testid="export-job-failed">
                {t("failedMessage")}
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
