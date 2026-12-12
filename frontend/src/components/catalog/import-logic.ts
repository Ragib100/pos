import { call } from "@/lib/api/client";
import { pendingApi, type PendingImportResult } from "@/lib/api/pending-contract";

export type ImportResult = PendingImportResult;
export type ImportMode = "dry_run" | "apply";

/** Files the import takes (D-035). */
export const IMPORT_EXTENSIONS = [".csv", ".xlsx"] as const;
/** Rows one import may hold (D-035); the server enforces it, this is for the message. */
export const IMPORT_MAX_ROWS = 5000;

export function isImportFile(name: string): boolean {
  const lower = name.toLowerCase();
  return IMPORT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** "Import" is allowed after a check of the same file that found rows and no errors. */
export function canApply(check: ImportResult | null): boolean {
  return Boolean(check && check.errors.length === 0 && check.rows_total > 0);
}

/** Errors sorted by row, then field, for the table. */
export function sortedErrors(result: ImportResult) {
  return [...result.errors].sort((a, b) => a.row - b.row || a.field.localeCompare(b.field));
}

/** Uploads the file as multipart; the browser sets the boundary. */
export function uploadImport(file: File, mode: ImportMode): Promise<ImportResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);
  return call(
    pendingApi.POST("/api/v1/products/import", {
      body: { file: "", mode },
      bodySerializer: () => form,
    }),
  );
}
