"""The PDF and Excel writers of the report exports (B2-12, FR-RP-07, D-106)."""

import io
import re
import zlib
from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase, tag
from openpyxl import load_workbook

from apps.reports.exports import Document, Section, pdf_bytes, xlsx_bytes

D = Decimal


def doc(rows: int = 3) -> Document:
    return Document(
        "Sales by product",
        ["Shop A", "From 2026-12-01 to 2026-12-15"],
        [
            Section(
                ["Product", "Quantity", "Sales", "Day"],
                [[f"Tea {i} (green)", i, D("12.50") * i, date(2026, 12, 1)] for i in range(rows)],
            )
        ],
    )


def pages_text(pdf: bytes) -> str:
    streams = re.findall(rb"stream\n(.*?)\nendstream", pdf, re.S)
    return "\n".join(zlib.decompress(s).decode("latin-1") for s in streams)


@tag("unit")
class PdfTests(SimpleTestCase):
    def test_a_valid_file_with_its_rows(self) -> None:
        pdf = pdf_bytes(doc())
        self.assertTrue(pdf.startswith(b"%PDF-1.4\n"))
        # every offset in the cross-reference table points at its object
        xref = int(re.search(rb"startxref\n(\d+)", pdf).group(1))  # type: ignore[union-attr]
        self.assertTrue(pdf[xref:].startswith(b"xref"))
        offsets = re.findall(rb"(\d{10}) 00000 n", pdf)
        for number, offset in enumerate(offsets, start=1):
            self.assertTrue(pdf[int(offset) :].startswith(f"{number} 0 obj".encode()))
        text = pages_text(pdf)
        self.assertIn("(Tea 2 \\(green\\)) Tj", text)  # brackets are escaped
        self.assertIn("(25.00) Tj", text)
        self.assertIn("(Page 1 of 1) Tj", text)

    def test_long_reports_run_onto_more_pages(self) -> None:
        pdf = pdf_bytes(doc(rows=120))
        self.assertIn(b"/Count 3", pdf)
        text = pages_text(pdf)
        self.assertEqual(text.count("(Product) Tj"), 3)  # the header repeats on each page
        self.assertIn("(Tea 119 \\(green\\)) Tj", text)

    def test_text_outside_latin_1_prints_as_a_question_mark(self) -> None:
        bangla = Document("Dues", [], [Section(["Customer"], [["রহিম"]])])
        self.assertIn("(????) Tj", pages_text(pdf_bytes(bangla)))

    def test_an_empty_section_says_so(self) -> None:
        empty = Document("Dues", [], [Section(["Customer", "Balance"], [])])
        self.assertIn("Nothing for these filters.", pages_text(pdf_bytes(empty)))


@tag("unit")
class ExcelTests(SimpleTestCase):
    def test_numbers_stay_numbers(self) -> None:
        sheet = load_workbook(io.BytesIO(xlsx_bytes(doc()))).active
        rows = list(sheet.iter_rows(values_only=True))
        self.assertEqual(rows[0][0], "Sales by product")
        self.assertEqual(rows[4], ("Product", "Quantity", "Sales", "Day"))
        name, quantity, sales, day = rows[7]
        self.assertEqual((name, quantity, D(str(sales))), ("Tea 2 (green)", 2, D("25.00")))
        self.assertEqual(day.date(), date(2026, 12, 1))

    def test_bangla_is_kept(self) -> None:
        bangla = Document("Dues", [], [Section(["Customer"], [["রহিম"]])])
        sheet = load_workbook(io.BytesIO(xlsx_bytes(bangla))).active
        self.assertIn("রহিম", [c for row in sheet.iter_rows(values_only=True) for c in row])
