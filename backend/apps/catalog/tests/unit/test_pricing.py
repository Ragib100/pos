"""Price resolution (D-008, D-034, D-087) and weighing-scale labels (D-046)."""

from decimal import Decimal

from django.test import SimpleTestCase, tag

from apps.accounts.models import Branch
from apps.catalog.models import (
    BranchVariant,
    CustomerGroup,
    GroupPrice,
    Product,
    ProductVariant,
    Unit,
)
from apps.catalog.selectors import (
    Price,
    ScaleCode,
    decode_scale_barcode,
    ean13_valid,
    pick_price,
    resolve_price,
    resolve_prices,
    scale_quantity,
    unit_price,
)
from apps.catalog.services import ean13_check_digit
from apps.core.testing import TenantTestCase

D = Decimal
WEIGHT = {"prefix": "21", "item_digits": 5, "value_type": "weight", "value_digits": 5}
PRICE = {**WEIGHT, "value_type": "price"}


def label(first12: str) -> str:
    return first12 + ean13_check_digit(first12)


@tag("unit")
class PickPriceTests(SimpleTestCase):
    def test_group_price_comes_first(self) -> None:
        self.assertEqual(pick_price(D("80"), D("95"), D("100")), Price(D("80"), "group"))

    def test_then_the_branch_price(self) -> None:
        self.assertEqual(pick_price(None, D("95"), D("100")), Price(D("95"), "branch"))

    def test_then_the_default_price(self) -> None:
        self.assertEqual(pick_price(None, None, D("100")), Price(D("100"), "default"))

    def test_a_zero_price_still_counts(self) -> None:
        self.assertEqual(pick_price(D("0"), D("95"), D("100")).source, "group")
        self.assertEqual(pick_price(None, D("0"), D("100")).source, "branch")


@tag("unit")
class UnitPriceTests(SimpleTestCase):
    def test_the_pack_price_wins_over_branch_and_default(self) -> None:
        self.assertEqual(unit_price(Price(D("10"), "default"), D("24"), D("220")), D("220"))
        self.assertEqual(unit_price(Price(D("9"), "branch"), D("24"), D("220")), D("220"))

    def test_a_group_price_wins_over_the_pack_price(self) -> None:
        self.assertEqual(unit_price(Price(D("8"), "group"), D("24"), D("220")), D("192"))

    def test_no_pack_price_multiplies_exactly(self) -> None:
        self.assertEqual(unit_price(Price(D("12.50"), "default"), D("0.250"), None), D("3.125"))


@tag("unit")
class ScaleBarcodeTests(SimpleTestCase):
    def test_ean13_check(self) -> None:
        self.assertTrue(ean13_valid("4006381333931"))
        self.assertFalse(ean13_valid("4006381333932"))
        self.assertFalse(ean13_valid("400638133393"))
        self.assertFalse(ean13_valid("40063813339a1"))

    def test_decodes_item_and_value(self) -> None:
        self.assertEqual(
            decode_scale_barcode(label("210012301250"), WEIGHT),
            ScaleCode("00123", 1250, "weight"),
        )

    def test_not_a_scale_label(self) -> None:
        self.assertIsNone(decode_scale_barcode(label("210012301250"), None))  # no format
        self.assertIsNone(decode_scale_barcode(label("220012301250"), WEIGHT))  # other prefix
        self.assertIsNone(decode_scale_barcode("2100123012500", WEIGHT))  # bad check digit
        self.assertIsNone(
            decode_scale_barcode(label("210012301250"), {**WEIGHT, "value_digits": 4})
        )

    def test_weight_in_grams_to_the_base_unit(self) -> None:
        code = ScaleCode("00123", 1250, "weight")
        self.assertEqual(scale_quantity(code, "kg", D("100")), D("1.250"))
        self.assertEqual(scale_quantity(code, "g", D("100")), D("1250.000"))

    def test_price_label_gives_the_quantity_for_that_price(self) -> None:
        # 125.00 taka at 100.00 a kg = 1.250 kg; 100.00 at 300.00 = 0.3333... -> 0.333
        self.assertEqual(scale_quantity(ScaleCode("1", 12500, "price"), "kg", D("100")), D("1.25"))
        self.assertEqual(scale_quantity(ScaleCode("1", 10000, "price"), "kg", D("300")), D("0.333"))
        self.assertEqual(scale_quantity(ScaleCode("1", 5000, "price"), "kg", D("300")), D("0.167"))
        self.assertIsNone(scale_quantity(ScaleCode("1", 5000, "price"), "kg", D("0")))


@tag("unit")
class ResolvePricesTests(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        shop = self.shop_a.id
        unit = Unit.objects.create(shop_id=shop, code="pcs", name="Piece")
        product = Product.objects.create(
            shop_id=shop, base_unit=unit, name="Tea", product_type="variable"
        )
        self.tea, self.coffee = (
            ProductVariant.objects.create(shop_id=shop, product=product, sku=sku, sale_price=price)
            for sku, price in (("TEA", D("100")), ("COFFEE", D("200")))
        )
        self.main = Branch.objects.create(shop_id=shop, code="M", name="Main")
        self.other = Branch.objects.create(shop_id=shop, code="O", name="Other")
        self.wholesale = CustomerGroup.objects.create(shop_id=shop, name="Wholesale")
        self.vip = CustomerGroup.objects.create(shop_id=shop, name="VIP")
        BranchVariant.objects.create(
            shop_id=shop, branch=self.main, variant=self.tea, sale_price=D("95")
        )
        BranchVariant.objects.create(shop_id=shop, branch=self.main, variant=self.coffee)
        GroupPrice.objects.create(
            shop_id=shop, customer_group=self.wholesale, variant=self.tea, price=D("80")
        )

    def test_default_without_branch_or_group(self) -> None:
        self.assertEqual(resolve_price(self.tea.id, None), Price(D("100.00"), "default"))

    def test_branch_override_only_at_that_branch(self) -> None:
        self.assertEqual(resolve_price(self.tea.id, self.main.id).source, "branch")
        self.assertEqual(resolve_price(self.tea.id, self.other.id).source, "default")

    def test_a_branch_row_without_price_uses_the_default(self) -> None:
        self.assertEqual(resolve_price(self.coffee.id, self.main.id), Price(D("200.00"), "default"))

    def test_group_price_beats_the_branch(self) -> None:
        self.assertEqual(
            resolve_price(self.tea.id, self.main.id, self.wholesale.id), Price(D("80.00"), "group")
        )

    def test_a_group_without_a_price_falls_through(self) -> None:
        prices = resolve_prices([self.tea.id, self.coffee.id], self.main.id, self.vip.id)
        self.assertEqual(
            {k: v.source for k, v in prices.items()},
            {self.tea.id: "branch", self.coffee.id: "default"},
        )

    def test_another_shops_variant_is_unknown(self) -> None:
        self.use_shops(self.shop_b)
        self.assertIsNone(resolve_price(self.tea.id, None))
