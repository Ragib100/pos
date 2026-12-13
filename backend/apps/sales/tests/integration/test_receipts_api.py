"""Receipts, reprints and receipt templates (API.md 4.9, B1-06; FR-S-08 to 11, D-040, D-099)
through APIClient as the app role, so RLS applies."""

import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings, tag

from apps.accounts.models import Membership, Shop
from apps.audit.models import AuditLog
from apps.sales.models import ReceiptTemplate, Sale
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
TEMPLATES = "/api/v1/receipt-templates"


class ReceiptTestCase(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        Shop.objects.filter(id=self.shop_a.id).update(bin_number="000111222-0101")
        self.media = tempfile.TemporaryDirectory()
        storages = {
            "default": {
                "BACKEND": "django.core.files.storage.FileSystemStorage",
                "OPTIONS": {"location": self.media.name},
            },
            "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        }
        self.storage = override_settings(STORAGES=storages, FILES_ON_R2=False)
        self.storage.enable()

    def tearDown(self) -> None:
        self.storage.disable()
        self.media.cleanup()
        super().tearDown()

    def receipt(self, sale_id, client=None):
        return (client or self.till).get(f"{SALES}/{sale_id}/receipt")

    def printed(self, sale_id, client=None):
        return (client or self.till).post(f"{SALES}/{sale_id}/receipt/printed")


@tag("integration")
class ReceiptTests(ReceiptTestCase):
    def test_receipt_has_the_tax_invoice_fields(self) -> None:
        sale = self.sell(
            buyer={"name": "Rahim Traders", "bin": "000123456-0101"},
            payments=[self.cash_pay("115.00", tendered="200.00")],
        ).data
        data = self.receipt(sale["id"]).data
        self.assertEqual(
            (data["shop"]["bin_number"], data["shop"]["vat_regime"], data["branch"]["name"]),
            ("000111222-0101", "standard", "Main"),
        )
        self.assertEqual(
            (data["bill_no"], data["cashier_name"], data["register_name"]),
            ("A1-R1-1", "Alice", "Counter 1"),
        )
        self.assertEqual(data["buyer"]["bin"], "000123456-0101")
        (line,) = data["lines"]
        self.assertEqual(
            (line["name"], line["quantity"], line["unit"], line["unit_price"], line["line_total"]),
            ("Tea", "2.000", "pcs", "50.00", "115.00"),
        )
        self.assertEqual(
            data["tax_breakdown"], [{"rate": "15.0000", "taxable": "100.00", "tax": "15.00"}]
        )
        self.assertEqual((data["totals"]["grand_total"], data["change_given"]), ("115.00", "85.00"))
        self.assertTrue(data["sold_at"].endswith("+06:00"))  # the shop's time zone
        self.assertTrue(data["qr_payload"].startswith("BIN:000111222-0101;BILL:A1-R1-1;DATE:"))
        self.assertIn(";TOTAL:115.00;VAT:15.00", data["qr_payload"])
        self.assertEqual((data["is_duplicate"], data["print_count"]), (False, 0))
        self.assertEqual(data["template"]["paper_width"], "80")

    def test_a_reprint_is_a_duplicate(self) -> None:
        sale_id = self.sell().data["id"]
        first = self.printed(sale_id).data
        self.assertEqual((first["print_count"], first["is_duplicate"]), (1, False))
        self.assertTrue(self.receipt(sale_id).data["is_duplicate"])  # any later copy
        second = self.printed(sale_id).data
        self.assertEqual((second["print_count"], second["is_duplicate"]), (2, True))
        self.assertEqual(
            AuditLog.objects.filter(action="sale.reprint", entity_id=sale_id).count(), 1
        )

    def test_held_voided_and_hidden_sales(self) -> None:
        held = self.sell(status="held").data
        self.assertEqual(self.error_code(self.receipt(held["id"])), "CONFLICT")
        sale = self.sell().data
        self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(self.receipt(sale["id"]).data["status"], "voided")
        self.assertEqual(
            self.error_code(self.receipt(sale["id"], client=self.cashier("sale.create"))),
            "NOT_FOUND",
        )
        bangla = self.till.get(f"{SALES}/{sale['id']}/receipt", {"lang": "bn"})
        self.assertEqual(self.error_code(bangla), "VALIDATION_ERROR")  # English only (D-040)

    def test_another_shop_cannot_print_it(self) -> None:
        sale_id = self.sell().data["id"]
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(self.error_code(self.receipt(sale_id, client=shop_b)), "NOT_FOUND")
        self.assertEqual(self.error_code(self.printed(sale_id, client=shop_b)), "NOT_FOUND")
        self.assertEqual(Sale.objects.count(), 0)  # RLS: shop B sees no sales


@tag("integration")
class TemplateTests(ReceiptTestCase):
    def test_shop_and_branch_levels(self) -> None:
        self.assertEqual(self.owner.get(TEMPLATES).data["level"], "default")
        shop = self.owner.put(
            TEMPLATES,
            {"paper_width": "58", "language": "en", "footer_text": "Thank you", "show_qr": False},
            format="json",
        )
        self.assertEqual((shop.status_code, shop.data["level"]), (200, "shop"))
        a1 = self.owner.get(TEMPLATES, {"branch_id": str(self.a1.id)}).data
        self.assertEqual((a1["level"], a1["paper_width"]), ("shop", "58"))
        own = self.owner.put(
            TEMPLATES,
            {"branch_id": str(self.a1.id), "paper_width": "80", "language": "en"},
            format="json",
        ).data
        self.assertEqual(
            (own["level"], own["paper_width"], own["footer_text"]), ("branch", "80", "Thank you")
        )
        # The receipt uses the branch's template; the shop's QR switch was copied (off)
        sale_id = self.sell().data["id"]
        data = self.receipt(sale_id).data
        self.assertEqual((data["template"]["paper_width"], data["qr_payload"]), ("80", None))
        self.assertEqual(ReceiptTemplate.objects.count(), 2)

    def test_bad_input_and_permission(self) -> None:
        bn = self.owner.put(TEMPLATES, {"paper_width": "80", "language": "bn"}, format="json")
        self.assertEqual(self.error_code(bn), "VALIDATION_ERROR")
        wide = self.owner.put(TEMPLATES, {"paper_width": "110", "language": "en"}, format="json")
        self.assertEqual(self.error_code(wide), "VALIDATION_ERROR")
        self.use_shops(self.shop_b)
        other = self.b1.id
        self.use_shops(self.shop_a)
        elsewhere = self.owner.get(TEMPLATES, {"branch_id": str(other)})
        self.assertEqual(self.error_code(elsewhere), "VALIDATION_ERROR")
        self.assertEqual(self.error_code(self.cashier().get(TEMPLATES)), "PERMISSION_DENIED")

    def test_logo(self) -> None:
        upload = self.owner.put(
            f"{TEMPLATES}/logo",
            {"file": SimpleUploadedFile("logo.png", PNG, content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 200, upload.data)
        self.assertTrue(upload.data["logo_url"])
        path = ReceiptTemplate.objects.get(branch__isnull=True).logo_path
        self.assertTrue(path.startswith(f"{self.shop_a.id}/receipts/"))
        self.assertTrue((Path(self.media.name) / path).exists())
        text = self.owner.put(
            f"{TEMPLATES}/logo",
            {"file": SimpleUploadedFile("logo.png", b"not a picture")},
            format="multipart",
        )
        self.assertEqual(self.error_code(text), "VALIDATION_ERROR")
        self.assertTrue(self.owner.get(TEMPLATES).data["logo_url"])
