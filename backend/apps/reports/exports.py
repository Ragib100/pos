"""PDF and Excel files of the reports (`reports.export`, FR-RP-07, B2-12, D-106). Each report is
laid out as a title, a few heading lines (shop, filters) and sections of rows; the Excel file
keeps numbers as numbers, the PDF is a plain table on A4 landscape pages.

The PDF is written here, without a library: one standard font (Helvetica), so text outside
Latin-1 (Bangla names) prints as "?". The Excel file has every character."""

import io
import zlib
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from openpyxl import Workbook
from openpyxl.styles import Font

Cell = str | int | Decimal | date | None


@dataclass
class Section:
    header: list[str]
    rows: list[list[Cell]]
    title: str = ""


@dataclass
class Document:
    title: str
    lines: list[str] = field(default_factory=list)
    sections: list[Section] = field(default_factory=list)


def text(value: Cell) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


# ---- Excel -------------------------------------------------------------------------------------


def xlsx_bytes(doc: Document) -> bytes:
    book = Workbook()
    sheet = book.active
    sheet.title = doc.title[:31]
    bold = Font(bold=True)
    sheet.append([doc.title])
    sheet.cell(row=1, column=1).font = Font(bold=True, size=13)
    for line in doc.lines:
        sheet.append([line])
    for section in doc.sections:
        sheet.append([])
        if section.title:
            sheet.append([section.title])
            sheet.cell(row=sheet.max_row, column=1).font = bold
        sheet.append(section.header)
        for column in range(1, len(section.header) + 1):
            sheet.cell(row=sheet.max_row, column=column).font = bold
        for row in section.rows:
            sheet.append([_excel(v) for v in row])
    for column in sheet.columns:
        width = max((len(text(c.value)) for c in column if c.row > len(doc.lines) + 1), default=8)
        sheet.column_dimensions[column[0].column_letter].width = min(max(width + 2, 8), 50)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _excel(value: Cell) -> Any:
    if isinstance(value, datetime):
        return value.replace(tzinfo=None)  # Excel has no time zones; the shop's time is shown
    return "" if value is None else value


# ---- PDF ---------------------------------------------------------------------------------------

PAGE_W, PAGE_H = 842, 595  # A4 landscape, points
MARGIN = 36
SIZE = 8
LEAD = 12
CHAR_W = 0.5  # average Helvetica width per point of size, enough to size columns


def _pdf_text(value: str) -> str:
    raw = value.encode("latin-1", "replace").decode("latin-1")
    return raw.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _fit(value: str, width: float) -> str:
    most = max(int(width / (SIZE * CHAR_W)), 1)
    return value if len(value) <= most else value[: max(most - 1, 1)] + "~"


def _widths(section: Section) -> list[float]:
    """Each column as wide as its longest text (up to 40 characters), shrunk to the page if the
    whole row is wider."""
    longest = [max(len(h), 6) for h in section.header]
    for row in section.rows:
        for i, v in enumerate(row):
            longest[i] = max(longest[i], min(len(text(v)), 40))
    natural = [n * SIZE * CHAR_W + 14 for n in longest]
    room = PAGE_W - 2 * MARGIN
    total = sum(natural)
    return natural if total <= room else [room * w / total for w in natural]


def pdf_bytes(doc: Document) -> bytes:
    pages: list[list[str]] = [[]]
    y = PAGE_H - MARGIN

    def put(
        x: float, value: str, size: int = SIZE, bold: bool = False, right: bool = False
    ) -> None:
        font = "F2" if bold else "F1"
        if right:
            x -= len(value) * size * CHAR_W
        pages[-1].append(f"BT /{font} {size} Tf {x:.1f} {y:.1f} Td ({_pdf_text(value)}) Tj ET")

    def new_line(height: float = LEAD) -> None:
        nonlocal y
        y -= height
        if y < MARGIN:
            pages.append([])
            y = PAGE_H - MARGIN - LEAD

    put(MARGIN, doc.title, size=14, bold=True)
    new_line(18)
    for line in doc.lines:
        put(MARGIN, line)
        new_line()
    for section in doc.sections:
        new_line(6)
        if section.title:
            put(MARGIN, section.title, size=10, bold=True)
            new_line(14)
        widths = _widths(section)
        numeric = [
            all(isinstance(r[i], int | Decimal) or r[i] is None for r in section.rows)
            and any(r[i] is not None for r in section.rows)
            for i in range(len(section.header))
        ]

        def row_out(
            values: list[str],
            bold: bool = False,
            widths: list[float] = widths,
            numeric: list[bool] = numeric,
        ) -> None:
            x = MARGIN
            for i, value in enumerate(values):
                cell = _fit(value, widths[i] - 10)
                if numeric[i]:
                    put(x + widths[i] - 10, cell, bold=bold, right=True)
                else:
                    put(x, cell, bold=bold)
                x += widths[i]
            new_line()

        row_out(section.header, bold=True)
        for row in section.rows:
            if y - LEAD < MARGIN:  # repeat the header on a new page
                new_line(PAGE_H)
                row_out(section.header, bold=True)
            row_out([text(v) for v in row])
        if not section.rows:
            put(MARGIN, "Nothing for these filters.")
            new_line()
    return _assemble(pages)


def _assemble(pages: list[list[str]]) -> bytes:
    """A PDF 1.4 file: catalog, page tree, two fonts, then a page and its compressed content per
    page, with the cross-reference table."""
    objects: list[bytes] = []
    n_pages = len(pages)
    first_page = 5
    kids = " ".join(f"{first_page + 2 * i} 0 R" for i in range(n_pages))
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(f"<< /Type /Pages /Kids [{kids}] /Count {n_pages} >>".encode())
    objects.append(
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    )
    objects.append(
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
    )
    for number, content in enumerate(pages, start=1):
        page_no = f"Page {number} of {n_pages}"
        content = [
            *content,
            f"BT /F1 7 Tf {PAGE_W - MARGIN - len(page_no) * 3.5:.1f} {MARGIN / 2:.1f} Td "
            f"({page_no}) Tj ET",
        ]
        stream = zlib.compress("\n".join(content).encode("latin-1"))
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_W} {PAGE_H}] "
                f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
                f"/Contents {first_page + 2 * (number - 1) + 1} 0 R >>"
            ).encode()
        )
        objects.append(
            f"<< /Length {len(stream)} /Filter /FlateDecode >>\nstream\n".encode()
            + stream
            + b"\nendstream"
        )
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{i} 0 obj\n".encode() + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    return out.getvalue()


def render(doc: Document, file_format: str) -> bytes:
    return xlsx_bytes(doc) if file_format == "xlsx" else pdf_bytes(doc)


# ---- Layouts -----------------------------------------------------------------------------------


def _variant(v: dict[str, Any]) -> str:
    name, variant = v["product_name"], v["name"] or ""
    return f"{name} {variant}".strip() if variant and variant != name else name


def _range_line(q: dict[str, Any]) -> str:
    return f"From {q['date_from']} to {q['date_to']}"


def sales_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    head = ["Period", "Bills", "Sales", "Discount", "VAT", "Returns", "Net"]
    keys = ["sales_total", "discount_total", "tax_total", "returns_total", "net_total"]
    rows: list[list[Cell]] = [
        [r["period"], r["bills"], *(r[k] for k in keys)] for r in data["rows"]
    ]
    t = data["totals"]
    rows.append(["Total", t["bills"], *(t[k] for k in keys)])
    return Document(
        "Sales",
        [_range_line(q), f"By {q['group_by']}", _scope(data["scope"])],
        [Section(head, rows)],
    )


def _scope(scope: str) -> str:
    return "Your own sales only" if scope == "own" else "All sales"


def breakdown_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    by = data["by"].replace("_", " ")
    head = [by.capitalize(), "Code", "Bills", "Quantity", "Sales", "Discount", "Profit"]
    rows: list[list[Cell]] = [
        [
            r["label"],
            r["code"],
            r["bills"],
            r["quantity"],
            r["sales_total"],
            r["discount_total"],
            r["profit"],
        ]
        for r in data["rows"]
    ]
    t = data["totals"]
    rows.append(
        ["Total", "", None, t["quantity"], t["sales_total"], t["discount_total"], t["profit"]]
    )
    return Document(
        f"Sales by {by}", [_range_line(q), _scope(data["scope"])], [Section(head, rows)]
    )


def top_doc(data: list[dict[str, Any]], q: dict[str, Any]) -> Document:
    head = ["#", "SKU", "Product", "Unit", "Quantity sold", "Sales"]
    rows: list[list[Cell]] = [
        [
            i,
            r["variant"]["sku"],
            _variant(r["variant"]),
            r["variant"]["unit_code"],
            r["quantity_sold"],
            r["sales_total"],
        ]
        for i, r in enumerate(data, start=1)
    ]
    title = "Best sellers" if q["order"] == "best" else "Worst sellers"
    return Document(title, [_range_line(q)], [Section(head, rows)])


def profit_loss_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    summary: list[list[Cell]] = [
        ["Sales (without VAT and SD)", data["sales"]],
        ["Returns", data["returns"]],
        ["Net sales", data["net_sales"]],
        ["Cost of goods", data["cost_of_goods"]],
        ["Gross profit", data["gross_profit"]],
        ["Expenses", data["expenses_total"]],
        ["Net profit", data["net_profit"]],
    ]
    expenses: list[list[Cell]] = [
        [e["category"], e["amount"]] for e in data["expenses_by_category"]
    ]
    return Document(
        "Profit and loss",
        [_range_line(q)],
        [
            Section(["", "Amount"], summary),
            Section(["Category", "Amount"], expenses, title="Expenses by category"),
        ],
    )


def dues_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    who = "Customer" if data["type"] == "customer" else "Supplier"
    rows: list[list[Cell]] = [
        [r["party"]["name"], r["balance"], r["oldest_date"]] for r in data["rows"]
    ]
    rows.append(["Total", data["total"], None])
    title = "Customer dues" if data["type"] == "customer" else "Supplier dues"
    return Document(
        title,
        [f"As of the end of {data['as_of']}"],
        [Section([who, "Balance", "Oldest unpaid"], rows)],
    )


REGIMES = {
    "standard": "Standard VAT",
    "reduced_no_credit": "Reduced rate, no input credit",
    "turnover_tax": "Turnover tax",
    "exempt": "Exempt",
}


def vat_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    lines = [f"Month {data['month']}", f"Regime: {REGIMES.get(data['vat_regime'], '')}"]
    if data["register"] == "sales":
        head = ["Type", "Document", "Credit note", "Bill", "Time", "Buyer", "Buyer BIN"]
        head += ["Value", "SD", "VAT", "Total"]
        rows: list[list[Cell]] = [
            [
                r["kind"],
                r["document_no"],
                r["credit_note_no"],
                r["bill_no"],
                r["at"],
                r["buyer_name"],
                r["buyer_bin"],
                r["taxable"],
                r["sd"],
                r["vat"],
                r["total"],
            ]
            for r in data["sales"]
        ]
        return Document("Sales register (Mushak 6.2)", lines, [Section(head, rows)])
    if data["register"] == "purchases":
        head = ["Receipt", "Invoice", "Time", "Supplier", "Supplier BIN", "Value", "SD", "VAT"]
        head += ["Total"]
        rows = [
            [
                r["receipt_no"],
                r["supplier_invoice_no"],
                r["at"],
                r["supplier_name"],
                r["supplier_bin"],
                r["value"],
                r["sd"],
                r["vat"],
                r["total"],
            ]
            for r in data["purchases"]
        ]
        return Document("Purchase register (Mushak 6.1)", lines, [Section(head, rows)])
    s = data["summary"]
    summary: list[list[Cell]] = [
        ["Bills", s["bills_count"]],
        ["Sales (bill totals)", s["sales_total"]],
        ["SD on sales", s["sd_total"]],
        ["VAT on sales", s["sales_vat_total"]],
        ["Returns", s["returns_total"]],
        ["SD refunded on returns", s["returns_sd"]],
        ["VAT refunded on returns", s["returns_vat"]],
        ["Purchases (value)", s["purchase_value"]],
        ["VAT on purchases", s["purchase_vat_total"]],
        ["Input credit", s["input_credit"]],
        ["Net VAT payable", s["net_vat_payable"]],
        ["Net SD payable", s["net_sd_payable"]],
        ["Turnover", s["turnover"]],
        ["Turnover tax", s["turnover_tax"]],
    ]
    by_type: list[list[Cell]] = [
        [r["tax_type"], r["rate"], r["taxable"], r["sd"], r["vat"]] for r in s["sales_by_tax_type"]
    ]
    return Document(
        "VAT summary (Mushak 9.1 data)",
        [*lines, "Pending the accountant's check of the VAT model (D-060, gate G8)"],
        [
            Section(["", "Amount"], summary),
            Section(
                ["Tax type", "Rate %", "Value", "SD", "VAT"], by_type, title="Sales by tax type"
            ),
        ],
    )


def expiry_doc(data: list[dict[str, Any]], q: dict[str, Any], days: int) -> Document:
    head = ["SKU", "Product", "Batch", "Expiry", "Days left", "Quantity", "Value"]
    rows: list[list[Cell]] = [
        [
            r["variant"]["sku"],
            _variant(r["variant"]),
            r["batch_no"],
            r["expiry_date"],
            r["days_to_expiry"],
            r["quantity"],
            r["value"],
        ]
        for r in data
    ]
    line = f"Expiring within {days} days" + (
        ", and already expired" if q.get("include_expired", True) else ""
    )
    return Document("Expiring stock", [line], [Section(head, rows)])


def stock_doc(data: dict[str, Any], q: dict[str, Any]) -> Document:
    head = ["SKU", "Product", "Unit", "Quantity", "Average cost", "Value", "Expiry"]
    rows: list[list[Cell]] = [
        [
            r["variant"]["sku"],
            _variant(r["variant"]),
            r["variant"]["unit_code"],
            r["quantity"],
            r["avg_cost"],
            r["stock_value"],
            r["earliest_expiry"],
        ]
        for r in data["items"]
    ]
    rows.append(["Total", "", "", None, None, data["total_value"], None])
    line = f"As of the end of {data['as_of']}" if data["as_of"] else "Now"
    return Document("Stock", [line], [Section(head, rows)])
