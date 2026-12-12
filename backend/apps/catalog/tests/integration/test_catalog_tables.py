"""Catalog tables (B2-02 part 1): uniqueness per shop, same-shop references, value checks, RLS
isolation, and the catalog's shop-created step for every preset (D-082). As the app role."""

from decimal import Decimal

from django.db import DatabaseError, IntegrityError, transaction
from django.test import tag

from apps.accounts.models import Branch, ShopType
from apps.accounts.tests.integration.test_platform_api import PlatformTestCase
from apps.catalog.models import (
    AttributeDefinition,
    BranchVariant,
    ComboItem,
    CustomerGroup,
    GroupPrice,
    Product,
    ProductVariant,
    TaxRate,
    Unit,
    UnitConversion,
    VariantBarcode,
)
from apps.core.testing import TenantTestCase


def refused(test, make) -> None:
    with test.assertRaises((IntegrityError, DatabaseError)), transaction.atomic():
        make()


class CatalogTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self.pcs_a = Unit.objects.create(shop_id=self.shop_a.id, code="pcs", name="Piece")
        self.pcs_b = Unit.objects.create(shop_id=self.shop_b.id, code="pcs", name="Piece")
        self.tea = self.product(self.shop_a.id, self.pcs_a, "Tea")
        self.tea_v = self.variant(self.shop_a.id, self.tea, "TEA-1")

    def product(self, shop_id, unit, name: str, **extra) -> Product:
        extra.setdefault("product_type", "simple")
        return Product.objects.create(shop_id=shop_id, base_unit=unit, name=name, **extra)

    def variant(self, shop_id, product, sku: str, **extra) -> ProductVariant:
        return ProductVariant.objects.create(
            shop_id=shop_id, product=product, sku=sku, sale_price=Decimal("50.00"), **extra
        )


@tag("integration")
class UniquenessTests(CatalogTestCase):
    def test_sku_barcode_unit_code_and_field_key_are_unique_per_shop(self) -> None:
        refused(self, lambda: self.variant(self.shop_a.id, self.tea, "TEA-1"))
        coffee_b = self.product(self.shop_b.id, self.pcs_b, "Coffee")
        self.variant(self.shop_b.id, coffee_b, "TEA-1")  # the same SKU in another shop is fine
        VariantBarcode.objects.create(shop_id=self.shop_a.id, variant=self.tea_v, barcode="123")
        refused(
            self,
            lambda: VariantBarcode.objects.create(
                shop_id=self.shop_a.id, variant=self.tea_v, barcode="123"
            ),
        )
        refused(self, lambda: Unit.objects.create(shop_id=self.shop_a.id, code="pcs", name="X"))
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="origin", label="Origin", data_type="text"
        )
        refused(
            self,
            lambda: AttributeDefinition.objects.create(
                shop_id=self.shop_a.id, key="origin", label="Again", data_type="text"
            ),
        )

    def test_scale_plu_is_unique_only_when_set(self) -> None:
        self.variant(self.shop_a.id, self.tea, "TEA-2")  # no PLU: many are fine
        self.variant(self.shop_a.id, self.tea, "TEA-3", scale_plu="00012")
        refused(self, lambda: self.variant(self.shop_a.id, self.tea, "TEA-4", scale_plu="00012"))


@tag("integration")
class SameShopTests(CatalogTestCase):
    """A row may only point at rows of its own shop (ER-DIAGRAM: composite FKs)."""

    def test_references_across_shops_are_refused(self) -> None:
        branch_b = Branch.objects.create(shop_id=self.shop_b.id, code="B1", name="B")
        group_b = CustomerGroup.objects.create(shop_id=self.shop_b.id, name="Wholesale")
        cases = [
            lambda: self.product(self.shop_a.id, self.pcs_b, "Bad unit"),
            lambda: VariantBarcode.objects.create(
                shop_id=self.shop_a.id, variant=self.tea_v, barcode="9", unit=self.pcs_b
            ),
            lambda: UnitConversion.objects.create(
                shop_id=self.shop_a.id, variant=self.tea_v, unit=self.pcs_b, factor_to_base=12
            ),
            lambda: BranchVariant.objects.create(
                shop_id=self.shop_a.id, branch=branch_b, variant=self.tea_v
            ),
            lambda: GroupPrice.objects.create(
                shop_id=self.shop_a.id, customer_group=group_b, variant=self.tea_v, price=40
            ),
        ]
        for make in cases:
            with self.subTest():
                refused(self, make)


@tag("integration")
class ValueCheckTests(CatalogTestCase):
    def test_bad_values_are_refused(self) -> None:
        cases = [
            lambda: TaxRate.objects.create(
                shop_id=self.shop_a.id, name="Exempt 5", tax_type="exempt", rate_percent=5
            ),
            lambda: TaxRate.objects.create(
                shop_id=self.shop_a.id, name="Bad", tax_type="weird", rate_percent=5
            ),
            lambda: ComboItem.objects.create(
                shop_id=self.shop_a.id,
                combo_variant=self.tea_v,
                component_variant=self.tea_v,
                quantity=1,
            ),
            lambda: UnitConversion.objects.create(
                shop_id=self.shop_a.id, variant=self.tea_v, unit=self.pcs_a, factor_to_base=0
            ),
            lambda: self.variant(self.shop_a.id, self.tea, "NEG", cost_price=-1),
            lambda: CustomerGroup.objects.create(
                shop_id=self.shop_a.id, name="VIP", discount_percent=150
            ),
            lambda: self.product(self.shop_a.id, self.pcs_a, "X", product_type="bundle"),
        ]
        for make in cases:
            with self.subTest():
                refused(self, make)


@tag("integration")
class IsolationTests(CatalogTestCase):
    def test_each_shop_sees_only_its_catalog(self) -> None:
        self.use_shops(self.shop_b)
        self.assertFalse(Product.objects.exists())
        self.assertOnlyShops("units", self.shop_b)
        self.use_shops(self.shop_c)
        self.assertFalse(ProductVariant.objects.exists())

    def test_cannot_write_into_another_shop(self) -> None:
        self.use_shops(self.shop_a)
        refused(self, lambda: Unit.objects.create(shop_id=self.shop_b.id, code="kg", name="Kg"))


@tag("integration")
class ShopPresetStepTests(PlatformTestCase):
    """A new shop of each preset gets its units, a default VAT rate and its custom fields."""

    def create(self, code: str, phone: str) -> str:
        body = {
            "name": f"New {code}",
            "shop_type_id": str(ShopType.objects.get(code=code).id),
            "first_owner": {"phone": phone, "full_name": "Owner", "password": "Tk-9!vQz-x1"},
        }
        response = self.platform.post("/api/v1/platform/shops", body, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def test_every_preset(self) -> None:
        expected = {
            "generic": ({"pcs", "box", "packet"}, set()),
            "grocery": ({"kg", "g", "pcs", "litre"}, {"origin"}),
            "pharmacy": (
                {"strip", "bottle"},
                {
                    "generic_name",
                    "strength",
                    "dosage_form",
                    "manufacturer",
                    "prescription_required",
                },
            ),
            "clothing": ({"set", "metre"}, {"fabric", "gender"}),
        }
        ShopType.objects.filter(code="grocery").update(
            default_settings={
                **ShopType.objects.get(code="pharmacy").default_settings,
                "units": ["pcs", "kg", "g", "litre"],
            }
        )
        for n, (code, (units, fields)) in enumerate(expected.items()):
            with self.subTest(code=code):
                shop_id = self.create(code, f"0191000000{n}")
                self.use_shops(shop_id)
                self.assertTrue(units <= set(Unit.objects.values_list("code", flat=True)))
                self.assertEqual(
                    set(AttributeDefinition.objects.values_list("key", flat=True)), fields
                )
                vat = TaxRate.objects.get()
                self.assertEqual((vat.rate_percent, vat.tax_type), (Decimal("15.0000"), "standard"))
                self.assertTrue(vat.is_inclusive)
        self.use_shops(shop_id)  # the last one: clothing
        gender = AttributeDefinition.objects.get(key="gender")
        self.assertEqual((gender.data_type, gender.options[0]), ("select", "men"))
        self.assertTrue(Unit.objects.get(code="metre").allows_decimal)
