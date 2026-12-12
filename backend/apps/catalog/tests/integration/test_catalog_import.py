"""Product import and export (FR-PR-04, D-035, D-086) as CSV and Excel."""

import csv
import io
import time

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import tag
from openpyxl import Workbook, load_workbook

from apps.audit.models import AuditLog
from apps.catalog.models import AttributeDefinition, Brand, Category, Product, ProductVariant
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase

HEADER = (
    "sku,product_name,product_name_bn,product_type,variant_name,option_values,category,brand,"
    "base_unit,cost_price,sale_price,barcodes"
)


def csv_file(*lines: str, header: str = HEADER) -> bytes:
    return ("\n".join([header, *lines]) + "\n").encode()


def xlsx_file(rows: list[list[object]]) -> bytes:
    book = Workbook()
    for row in rows:
        book.active.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


@tag("integration")
class ImportTests(CatalogApiTestCase):
    def send(self, content: bytes, mode: str = "dry_run", name: str = "p.csv", client=None):
        return (client or self.owner).post(
            "/api/v1/products/import",
            {"file": SimpleUploadedFile(name, content), "mode": mode},
            format="multipart",
        )

    def test_check_then_apply_creates_products(self) -> None:
        content = csv_file(
            "RICE-5,Miniket Rice,মিনিকেট চাল,simple,,,Rice,ACI,kg,60.00,72.50,2000000000107",
            "TS-M,T-shirt,,variable,Medium,size=M; color=Red,Clothes,,pcs,,450,",
            "TS-L,T-shirt,,variable,Large,size=L; color=Red,Clothes,,pcs,,480,",
        )
        checked = self.send(content)
        self.assertEqual(checked.status_code, 200)
        self.assertEqual(checked.data, {"rows_total": 3, "rows_ok": 3, "errors": []})
        self.assertEqual(Product.objects.count(), 0)  # a check writes nothing

        applied = self.send(content, "apply")
        self.assertEqual(
            applied.data, {"rows_total": 3, "rows_created": 3, "rows_updated": 0, "errors": []}
        )
        rice = ProductVariant.objects.get(sku="RICE-5")
        self.assertEqual((rice.product.name_bn, str(rice.sale_price)), ("মিনিকেট চাল", "72.50"))
        self.assertEqual(list(rice.barcodes.values_list("barcode", flat=True)), ["2000000000107"])
        shirt = Product.objects.get(name="T-shirt")
        self.assertEqual(
            sorted(shirt.variants.values_list("sku", "option_values")),
            [("TS-L", {"size": "L", "color": "Red"}), ("TS-M", {"size": "M", "color": "Red"})],
        )
        self.assertEqual(
            sorted(Category.objects.values_list("name", flat=True)), ["Clothes", "Rice"]
        )
        self.assertEqual(list(Brand.objects.values_list("name", flat=True)), ["ACI"])
        audit = AuditLog.objects.get(action="product.import")
        self.assertEqual(audit.new_data, {"created": 3, "updated": 0})

    def test_errors_by_row_and_nothing_written(self) -> None:
        self.product()  # TEA-1 with barcode 8901234567890
        content = csv_file(
            "A-1,Apple,,simple,,,,,box,,abc,",
            "A-2,Apple 2,,simple,,,,,litre,,10,",
            "A-3,Apple 3,,simple,,,,,pcs,,10,8901234567890",
            "A-4,Apple 4,,simple,,,,,pcs,,10,",
            "A-4,Apple 5,,simple,,,,,pcs,,10,",
            "A-6,Apple 6,,combo,,,,,pcs,,10,",
            "A-7,Good,,simple,,,,,pcs,,10,",
        )
        result = self.send(content, "apply").data
        self.assertEqual(
            [(e["row"], e["field"]) for e in result["errors"]],
            [(2, "sale_price"), (3, "base_unit"), (4, "barcodes"), (6, "sku"), (7, "product_type")],
        )
        self.assertEqual((result["rows_created"], Product.objects.count()), (0, 1))
        self.assertEqual(self.send(content).data["rows_ok"], 2)

        header = self.send(csv_file("X,Y,1", header="sku,product_name,colour")).data
        self.assertEqual(
            [(e["row"], e["field"]) for e in header["errors"]],
            [(1, "colour"), (1, "base_unit"), (1, "sale_price")],
        )
        self.assertEqual(header["rows_ok"], 0)

    def test_update_by_sku_keeps_blank_cells(self) -> None:
        self.product()
        content = csv_file("TEA-1,,চা,,,,,,,,55.00,8901234567890|2000000000206")
        result = self.send(content, "apply").data
        self.assertEqual((result["rows_created"], result["rows_updated"]), (0, 1))
        tea = ProductVariant.objects.get(sku="TEA-1")
        self.assertEqual((tea.product.name, tea.product.name_bn), ("Tea", "চা"))
        self.assertEqual((str(tea.sale_price), str(tea.cost_price)), ("55.00", "40.00"))
        self.assertEqual(tea.barcodes.count(), 2)
        unit_change = self.send(csv_file("TEA-1,,,,,,,,kg,,,"), "apply").data
        self.assertEqual(unit_change["errors"][0]["field"], "base_unit")

    def test_excel_custom_fields_and_limits(self) -> None:
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="strength", label="Strength", data_type="text"
        )
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="otc", label="OTC", data_type="bool"
        )
        content = xlsx_file(
            [
                [
                    "sku",
                    "product_name",
                    "base_unit",
                    "sale_price",
                    "barcodes",
                    "attr:strength",
                    "attr:otc",
                ],
                ["NAPA", "Napa", "pcs", 12, 8941100500017, "500 mg", "yes"],
            ]
        )
        result = self.send(content, "apply", "p.xlsx").data
        self.assertEqual((result["rows_created"], result["errors"]), (1, []))
        napa = ProductVariant.objects.get(sku="NAPA")
        self.assertEqual(napa.product.attributes, {"strength": "500 mg", "otc": True})
        self.assertEqual(napa.barcodes.get().barcode, "8941100500017")  # not 8.9411005e12

        too_many = csv_file(*(f"S{i},P{i},,simple,,,,,pcs,,1," for i in range(5001)))
        response = self.send(too_many)
        self.assertEqual(
            (response.status_code, self.error_code(response)), (400, "VALIDATION_ERROR")
        )
        not_excel = self.send(b"hello", name="p.xlsx")
        self.assertEqual(self.error_code(not_excel), "VALIDATION_ERROR")

    def test_permissions(self) -> None:
        cashier = self.cashier("catalog.view")
        self.assertEqual(self.send(csv_file(), client=cashier).status_code, 403)
        template = cashier.get("/api/v1/products/import-template", {"format": "csv"})
        self.assertEqual(template.status_code, 403)

    def test_5000_rows_in_one_request(self) -> None:
        content = csv_file(
            *(
                f"S{i},Product {i},পণ্য {i},simple,,,,,pcs,5,10,{2000000100000 + i}"
                for i in range(5000)
            )
        )
        start = time.perf_counter()
        result = self.send(content, "apply").data
        elapsed = time.perf_counter() - start
        self.assertEqual((result["rows_created"], result["errors"]), (5000, []))
        self.assertLess(elapsed, 30, f"5,000 rows took {elapsed:.1f} s")


@tag("integration")
class ExportTests(CatalogApiTestCase):
    def test_template_export_and_round_trip(self) -> None:
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="maker", label="Maker", data_type="text"
        )
        template = self.owner.get("/api/v1/products/import-template", {"format": "csv"})
        header = next(
            csv.reader(io.StringIO(b"".join(template.streaming_content).decode("utf-8-sig")))
        )
        self.assertEqual((header[0], header[-1]), ("sku", "attr:maker"))
        book = self.owner.get("/api/v1/products/import-template", {"format": "xlsx"})
        sheet = load_workbook(io.BytesIO(book.content)).worksheets[0]
        self.assertEqual([c.value for c in sheet[1]], header)

        self.product(name_bn="চা", attributes={"maker": "Ispahani"})
        exported = self.owner.get("/api/v1/products/export", {"format": "csv"})
        self.assertIn("attachment", exported["Content-Disposition"])
        text = b"".join(exported.streaming_content).decode("utf-8-sig")
        rows = list(csv.DictReader(io.StringIO(text)))
        self.assertEqual(
            (
                rows[0]["sku"],
                rows[0]["product_name_bn"],
                rows[0]["cost_price"],
                rows[0]["attr:maker"],
            ),
            ("TEA-1", "চা", "40.00", "Ispahani"),
        )
        again = self.owner.post(
            "/api/v1/products/import",
            {"file": SimpleUploadedFile("p.csv", text.encode()), "mode": "dry_run"},
            format="multipart",
        )
        self.assertEqual((again.data["rows_ok"], again.data["errors"]), (1, []))

        cashier = self.cashier("catalog.view")
        hidden = cashier.get("/api/v1/products/export", {"format": "xlsx", "q": "tea"})
        sheet = load_workbook(io.BytesIO(hidden.content)).worksheets[0]
        values = {c.value: sheet.cell(row=2, column=i + 1).value for i, c in enumerate(sheet[1])}
        self.assertEqual((values["sku"], values["cost_price"]), ("TEA-1", None))
