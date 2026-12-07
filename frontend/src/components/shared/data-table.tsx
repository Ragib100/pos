"use client";

import { useTranslations } from "next-intl";
import type { Key, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type DataTableColumn<TRow> = {
  id: string;
  header: ReactNode;
  cell: (row: TRow) => ReactNode;
  /** Numbers and money align right and use tabular digits. */
  align?: "left" | "right" | "center";
  className?: string;
};

/**
 * List table for the back office. Paging is cursor based with a "Load more" button (D-045,
 * PAGES.md section 2): the caller passes the rows loaded so far and whether more exist.
 */
export function DataTable<TRow>({
  columns,
  rows,
  getRowId,
  isLoading = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  onRowClick,
  emptyText,
  caption,
}: {
  columns: DataTableColumn<TRow>[];
  rows: TRow[];
  getRowId: (row: TRow) => Key;
  isLoading?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  onRowClick?: (row: TRow) => void;
  emptyText?: ReactNode;
  caption?: string;
}) {
  const t = useTranslations("table");
  const alignClass = (align: DataTableColumn<TRow>["align"]) =>
    align === "right" ? "text-right tabular" : align === "center" ? "text-center" : undefined;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Table aria-busy={isLoading || undefined}>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.id}
                className={cn(column.align === "right" && "text-right", column.className)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? Array.from({ length: 3 }, (_, index) => (
                <TableRow key={`skeleton-${index}`} data-testid="data-table-skeleton">
                  {columns.map((column) => (
                    <TableCell key={column.id}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map((row) => (
                <TableRow
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (event) => {
                          if (event.key === "Enter") onRowClick(row);
                        }
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cn(onRowClick && "cursor-pointer")}
                >
                  {columns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn(alignClass(column.align), column.className)}
                    >
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
          {!isLoading && rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="py-10 text-center text-muted-foreground"
              >
                {emptyText ?? t("empty")}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
      {hasMore && !isLoading ? (
        <div className="flex justify-center border-t border-border p-3">
          <Button variant="outline" onClick={onLoadMore} disabled={isLoadingMore}>
            {isLoadingMore ? t("loadingMore") : t("loadMore")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
