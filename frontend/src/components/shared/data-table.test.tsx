import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithIntl } from "@/test/render";

import { DataTable, type DataTableColumn } from "./data-table";

type Row = { id: string; name: string; total: string };
const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", cell: (row) => row.name },
  { id: "total", header: "Total", align: "right", cell: (row) => row.total },
];
const rows: Row[] = [
  { id: "1", name: "Rice", total: "450.00" },
  { id: "2", name: "Oil", total: "290.00" },
];

describe("DataTable", () => {
  it("renders rows and calls onLoadMore", async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    renderWithIntl(
      <DataTable
        columns={columns}
        rows={rows}
        getRowId={(r) => r.id}
        hasMore
        onLoadMore={onLoadMore}
      />,
    );
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(onLoadMore).toHaveBeenCalledOnce();
  });

  it("shows the empty message and hides Load more when there is nothing", () => {
    renderWithIntl(<DataTable columns={columns} rows={[]} getRowId={(r) => r.id} />);
    expect(screen.getByText("Nothing to show yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("shows skeleton rows while loading", () => {
    renderWithIntl(<DataTable columns={columns} rows={[]} getRowId={(r) => r.id} isLoading />);
    expect(screen.getAllByTestId("data-table-skeleton")).toHaveLength(3);
    expect(screen.queryByText("Nothing to show yet.")).not.toBeInTheDocument();
  });

  it("opens a row by click or Enter", async () => {
    const user = userEvent.setup();
    const onRowClick = vi.fn();
    renderWithIntl(
      <DataTable columns={columns} rows={rows} getRowId={(r) => r.id} onRowClick={onRowClick} />,
    );
    await user.click(screen.getByText("Rice"));
    screen.getByText("Oil").closest("tr")!.focus();
    await user.keyboard("{Enter}");
    expect(onRowClick.mock.calls.map(([row]) => row.id)).toEqual(["1", "2"]);
  });
});
