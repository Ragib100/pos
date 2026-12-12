"""Label data (B2-06; FR-PR-03, D-065): which barcode and price a label prints."""

from decimal import Decimal

from django.test import tag

from apps.accounts.models import Branch
from apps.catalog.models import BranchVariant, Product, ProductVariant, Unit, VariantBarcode
from apps.catalog.selectors import label_items
from apps.catalog.services import ean13_check_digit
from apps.core.testing import TenantTestCase

D = Decimal


@tag("unit")
class LabelItemTests(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        self.branch = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="Main")
        self.pcs = Unit.objects.create(shop_id=self.shop_a.id, code="pcs", name="Piece")
        self.box = Unit.objects.create(shop_id=self.shop_a.id, code="box", name="Box")
        product = Product.objects.create(
            shop_id=self.shop_a.id,
            base_unit=self.pcs,
            name="Soap",
            name_bn="সাবান",
            product_type="simple",
        )
        self.soap = ProductVariant.objects.create(
            shop_id=self.shop_a.id, product=product, sku="SOAP", name="Rose", sale_price=D("40")
        )

    def barcode(self, code: str, unit: Unit | None = None) -> None:
        VariantBarcode.objects.create(
            shop_id=self.shop_a.id, variant=self.soap, barcode=code, unit=unit
        )

    def item(self, branch_id=None):
        return label_items([self.soap.id], branch_id)[self.soap.id]

    def test_base_unit_barcode_oldest_first(self) -> None:
        ean = "200000000001" + ean13_check_digit("200000000001")
        self.barcode("BOX-1", self.box)  # a pack's barcode is not a shelf label
        self.barcode(ean, self.pcs)
        self.barcode("SOAP-OLD-2")
        item = self.item()
        self.assertEqual((item.barcode, item.barcode_format), (ean, "ean13"))
        self.assertEqual((item.name, item.name_bn, item.sku), ("Soap - Rose", "সাবান", "SOAP"))

    def test_other_codes_print_as_code128(self) -> None:
        self.barcode("SOAP-ROSE")
        self.assertEqual(self.item().barcode_format, "code128")

    def test_no_barcode(self) -> None:
        item = self.item()
        self.assertEqual((item.barcode, item.barcode_format), (None, None))

    def test_branch_price(self) -> None:
        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.branch, variant=self.soap, sale_price=D("38")
        )
        self.assertEqual((self.item().price, self.item(self.branch.id).price), (D("40"), D("38")))

    def test_another_shop_sees_nothing(self) -> None:
        self.use_shops(self.shop_b)
        self.assertEqual(label_items([self.soap.id], None), {})
