"""Catalog API (API.md 4.5, B2-02 part 2) through APIClient as the app role, so RLS applies."""

from django.test import tag

from apps.accounts.models import Permission, RolePermission, ShopType
from apps.accounts.tests.integration.test_auth_api import PASSWORD, AuthApiTestCase
from apps.accounts.tests.integration.test_platform_api import PlatformTestCase
from apps.audit.models import AuditLog
from apps.catalog.models import AttributeDefinition, Product, ProductVariant, TaxRate, Unit


class CatalogApiTestCase(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.owner = self.bearer(
            self.choose(self.bearer(self.native_token()), self.alice_a, self.a1).data["token"]
        )
        self.pcs = Unit.objects.create(shop_id=self.shop_a.id, code="pcs", name="Piece")
        self.box = Unit.objects.create(shop_id=self.shop_a.id, code="box", name="Box")
        self.kg = Unit.objects.create(
            shop_id=self.shop_a.id, code="kg", name="Kg", allows_decimal=True
        )

    def cashier(self, *codes: str):
        for code in codes:
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        return self.bearer(
            self.choose(self.bearer(self.native_token("01700000002")), self.bob_a, self.a2).data[
                "token"
            ]
        )

    def product(self, client=None, **extra):
        body = {
            "name": "Tea",
            "base_unit_id": str(self.pcs.id),
            "product_type": "simple",
            "variants": [
                {
                    "sku": "TEA-1",
                    "sale_price": "50.00",
                    "cost_price": "40.00",
                    "barcodes": ["8901234567890"],
                }
            ],
            **extra,
        }
        return (client or self.owner).post("/api/v1/products", body, format="json")


@tag("integration")
class SmallListTests(CatalogApiTestCase):
    def test_units_brands_and_conflicts(self) -> None:
        listed = self.owner.get("/api/v1/units")
        self.assertEqual(
            ([u["code"] for u in listed.data["results"]], listed.data["count"]),
            (["box", "kg", "pcs"], 3),
        )
        dup = self.owner.post("/api/v1/units", {"code": "pcs", "name": "X"}, format="json")
        self.assertEqual((dup.status_code, self.error_code(dup)), (409, "CONFLICT"))
        brand = self.owner.post("/api/v1/brands", {"name": "Ispahani"}, format="json").data
        self.product(brand_id=brand["id"])
        in_use = self.owner.delete(f"/api/v1/brands/{brand['id']}")
        self.assertEqual(self.error_code(in_use), "CONFLICT")
        unused = self.owner.post("/api/v1/brands", {"name": "Old"}, format="json").data
        self.assertEqual(self.owner.delete(f"/api/v1/brands/{unused['id']}").status_code, 204)

    def test_category_tree_and_no_loops(self) -> None:
        food = self.owner.post("/api/v1/categories", {"name": "Food"}, format="json").data
        tea = self.owner.post(
            "/api/v1/categories", {"name": "Tea", "parent_id": food["id"]}, format="json"
        ).data
        tree = self.owner.get("/api/v1/categories", {"tree": "true"}).data["results"]
        self.assertEqual((tree[0]["name"], tree[0]["children"][0]["name"]), ("Food", "Tea"))
        loop = self.owner.patch(
            f"/api/v1/categories/{food['id']}", {"parent_id": tea["id"]}, format="json"
        )
        self.assertEqual(self.error_code(loop), "VALIDATION_ERROR")

    def test_tax_rates(self) -> None:
        bad = self.owner.post(
            "/api/v1/tax-rates",
            {"name": "Exempt", "tax_type": "exempt", "rate_percent": "5"},
            format="json",
        )
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")
        vat = self.owner.post(
            "/api/v1/tax-rates",
            {"name": "VAT 15%", "tax_type": "standard", "rate_percent": "15", "sd_percent": "10"},
            format="json",
        ).data
        self.assertEqual((vat["rate_percent"], vat["sd_percent"]), ("15.0000", "10.0000"))
        self.product(tax_rate_id=vat["id"])
        self.owner.delete(f"/api/v1/tax-rates/{vat['id']}")  # in use: deactivated, not deleted
        self.assertEqual(TaxRate.objects.get(id=vat["id"]).status, "inactive")

    def test_custom_fields(self) -> None:
        no_options = self.owner.post(
            "/api/v1/attribute-definitions",
            {"key": "form", "label": "Form", "data_type": "select"},
            format="json",
        )
        self.assertEqual(self.error_code(no_options), "VALIDATION_ERROR")
        field = self.owner.post(
            "/api/v1/attribute-definitions",
            {"key": "origin", "label": "Origin", "data_type": "text"},
            format="json",
        ).data
        rename = self.owner.patch(
            f"/api/v1/attribute-definitions/{field['id']}", {"key": "country"}, format="json"
        )
        self.assertEqual(self.error_code(rename), "VALIDATION_ERROR")
        self.product(attributes={"origin": "Sylhet"})
        in_use = self.owner.delete(f"/api/v1/attribute-definitions/{field['id']}")
        self.assertEqual(self.error_code(in_use), "CONFLICT")

    def test_permissions(self) -> None:
        nobody = self.cashier()
        self.assertEqual(self.error_code(nobody.get("/api/v1/units")), "PERMISSION_DENIED")
        viewer = self.cashier("catalog.view")
        self.assertEqual(viewer.get("/api/v1/units").status_code, 200)
        refused = viewer.post("/api/v1/units", {"code": "dz", "name": "Dozen"}, format="json")
        self.assertEqual(self.error_code(refused), "PERMISSION_DENIED")


@tag("integration")
class ProductTests(CatalogApiTestCase):
    def test_create_get_list_and_search(self) -> None:
        created = self.product()
        self.assertEqual(created.status_code, 201, created.data)
        (variant,) = created.data["variants"]
        self.assertTrue(variant["is_default"])
        self.assertEqual(variant["barcodes"][0]["barcode"], "8901234567890")
        self.assertEqual(variant["cost_price"], "40.00")  # owners see cost
        found = self.owner.get("/api/v1/products", {"q": "8901234567890"}).data["results"]
        self.assertEqual([p["name"] for p in found], ["Tea"])
        by_name = self.owner.get("/api/v1/products", {"q": "te"}).data["results"]
        self.assertEqual(len(by_name), 1)
        self.assertEqual(self.owner.get(f"/api/v1/products/{created.data['id']}").status_code, 200)
        self.assertTrue(AuditLog.objects.filter(action="product.create").exists())

    def test_variant_rules_and_duplicates(self) -> None:
        two = self.product(
            variants=[{"sku": "A", "sale_price": "1"}, {"sku": "B", "sale_price": "1"}]
        )
        self.assertEqual(self.error_code(two), "VALIDATION_ERROR")  # simple: exactly one
        self.product()
        self.assertEqual(self.error_code(self.product()), "CONFLICT")  # same SKU
        barcode = self.product(
            variants=[{"sku": "TEA-2", "sale_price": "1", "barcodes": ["8901234567890"]}]
        )
        self.assertEqual(self.error_code(barcode), "CONFLICT")

    def test_custom_fields_are_checked(self) -> None:
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id,
            key="generic_name",
            label="Generic name",
            data_type="text",
            is_required=True,
        )
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id,
            key="form",
            label="Form",
            data_type="select",
            options=["tablet", "syrup"],
        )
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="mg", label="Mg", data_type="number"
        )
        for attributes in (
            {},
            {"generic_name": "x", "form": "powder"},
            {"generic_name": "x", "colour": "red"},
            {"generic_name": "x", "mg": "lots"},
        ):
            response = self.product(attributes=attributes)
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR", attributes)
        ok = self.product(attributes={"generic_name": "Paracetamol", "form": "tablet", "mg": 500})
        self.assertEqual(
            ok.data["attributes"], {"generic_name": "Paracetamol", "form": "tablet", "mg": "500"}
        )

    def test_variable_products_and_extra_variants(self) -> None:
        shirt = self.product(
            name="Shirt",
            product_type="variable",
            variants=[{"sku": "SH-M", "sale_price": "900", "option_values": {"size": "M"}}],
        ).data
        more = self.owner.post(
            f"/api/v1/products/{shirt['id']}/variants",
            {"sku": "SH-L", "sale_price": "950", "option_values": {"size": "L"}},
            format="json",
        )
        self.assertEqual(more.status_code, 201, more.data)
        tea = self.product().data
        refused = self.owner.post(
            f"/api/v1/products/{tea['id']}/variants",
            {"sku": "TEA-9", "sale_price": "1"},
            format="json",
        )
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")
        kind = self.owner.patch(
            f"/api/v1/products/{tea['id']}", {"product_type": "variable"}, format="json"
        )
        self.assertEqual(self.error_code(kind), "VALIDATION_ERROR")

    def test_delete_deactivates(self) -> None:
        tea = self.product().data
        self.assertEqual(self.owner.delete(f"/api/v1/products/{tea['id']}").status_code, 204)
        self.assertEqual(Product.objects.get(id=tea["id"]).status, "inactive")
        self.assertEqual(ProductVariant.objects.get(product_id=tea["id"]).status, "inactive")

    def test_cost_is_hidden_without_product_cost_view_and_prices_are_audited(self) -> None:
        tea = self.product().data
        viewer = self.cashier("catalog.view")
        variant = viewer.get(f"/api/v1/variants/{tea['variants'][0]['id']}").data
        self.assertIsNone(variant["cost_price"])
        changed = self.owner.patch(
            f"/api/v1/variants/{variant['id']}", {"sale_price": "55.00"}, format="json"
        )
        self.assertEqual(changed.data["sale_price"], "55.00")
        log = AuditLog.objects.get(action="variant.price_update")
        self.assertEqual(
            (log.old_data, log.new_data), ({"sale_price": "50.00"}, {"sale_price": "55.00"})
        )

    def test_scale_codes_only_for_weighted_items(self) -> None:
        tea = self.product().data
        refused = self.owner.patch(
            f"/api/v1/variants/{tea['variants'][0]['id']}", {"scale_plu": "12"}, format="json"
        )
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")
        rice = self.product(
            name="Rice",
            base_unit_id=str(self.kg.id),
            is_weighted=True,
            variants=[{"sku": "RICE", "sale_price": "80", "scale_plu": "12"}],
        )
        self.assertEqual(rice.status_code, 201, rice.data)

    def test_other_shops_products_are_not_found(self) -> None:
        tea = self.product().data
        self.use_shops(self.shop_b)
        other = self.bearer(
            self.choose(
                self.bearer(self.native_token()),
                self.alice_a.__class__.objects.get(shop_id=self.shop_b.id, user=self.alice_a.user),
                self.b1,
            ).data["token"]
        )
        self.assertEqual(other.get(f"/api/v1/products/{tea['id']}").status_code, 404)
        self.assertEqual(other.get("/api/v1/products").data["results"], [])


@tag("integration")
class BarcodeConversionComboTests(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.tea = self.product().data
        self.variant_id = self.tea["variants"][0]["id"]
        self.url = f"/api/v1/variants/{self.variant_id}"

    def test_barcodes(self) -> None:
        added = self.owner.post(
            f"{self.url}/barcodes", {"barcode": "111", "unit_id": str(self.box.id)}, format="json"
        )
        self.assertEqual(added.status_code, 201, added.data)
        dup = self.owner.post(f"{self.url}/barcodes", {"barcode": "111"}, format="json")
        self.assertEqual(self.error_code(dup), "CONFLICT")
        first = self.owner.post(f"{self.url}/barcodes/generate").data["barcode"]
        second = self.owner.post(f"{self.url}/barcodes/generate").data["barcode"]
        self.assertEqual((first, second), ("2000000000015", "2000000000022"))
        self.assertEqual(self.owner.delete(f"/api/v1/barcodes/{added.data['id']}").status_code, 204)

    def test_conversions(self) -> None:
        added = self.owner.post(
            f"{self.url}/conversions",
            {"unit_id": str(self.box.id), "factor_to_base": "24", "sale_price": "1150"},
            format="json",
        )
        self.assertEqual(added.status_code, 201, added.data)
        self.assertEqual(
            (added.data["unit"]["code"], added.data["factor_to_base"]), ("box", "24.000")
        )
        base = self.owner.post(
            f"{self.url}/conversions",
            {"unit_id": str(self.pcs.id), "factor_to_base": "1"},
            format="json",
        )
        self.assertEqual(self.error_code(base), "VALIDATION_ERROR")
        dup = self.owner.post(
            f"{self.url}/conversions",
            {"unit_id": str(self.box.id), "factor_to_base": "12"},
            format="json",
        )
        self.assertEqual(self.error_code(dup), "CONFLICT")
        conv = f"/api/v1/conversions/{added.data['id']}"
        self.assertEqual(
            self.owner.patch(conv, {"sale_price": None}, format="json").data["sale_price"], None
        )
        self.assertEqual(self.owner.delete(conv).status_code, 204)

    def test_combos(self) -> None:
        combo = self.product(
            name="Gift pack", product_type="combo", variants=[{"sku": "GIFT", "sale_price": "500"}]
        ).data
        combo_url = f"/api/v1/variants/{combo['variants'][0]['id']}/combo-items"
        items = {"items": [{"component_variant_id": self.variant_id, "quantity": "2"}]}
        saved = self.owner.put(combo_url, items, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(saved.data["items"][0]["quantity"], "2.000")
        not_combo = self.owner.put(f"{self.url}/combo-items", items, format="json")
        self.assertEqual(self.error_code(not_combo), "VALIDATION_ERROR")
        itself = {"items": [{"component_variant_id": combo["variants"][0]["id"], "quantity": "1"}]}
        self.assertEqual(
            self.error_code(self.owner.put(combo_url, itself, format="json")), "VALIDATION_ERROR"
        )


@tag("integration")
class FourPresetsTests(PlatformTestCase):
    """M2 exit criterion: a product with variants, barcodes and unit conversions can be created
    in all four presets with their custom fields and no backend change."""

    ATTRIBUTES = {
        "generic": {},
        "grocery": {"origin": "Bogura"},
        "pharmacy": {
            "generic_name": "Paracetamol",
            "dosage_form": "tablet",
            "prescription_required": False,
        },
        "clothing": {"fabric": "Cotton", "gender": "men"},
    }

    def setUp(self) -> None:
        super().setUp()
        from apps.accounts.presets import SHOP_TYPES

        # PlatformTestCase trims the grocery preset; this test needs the real one.
        ShopType.objects.filter(code="grocery").update(
            **{k: v for k, v in SHOP_TYPES["grocery"].items() if k != "name"}
        )

    def test_each_preset(self) -> None:
        for n, (code, attributes) in enumerate(self.ATTRIBUTES.items()):
            with self.subTest(code=code):
                owner = self.owner_of_new_shop(code, n)
                units = {u["code"]: u["id"] for u in owner.get("/api/v1/units").data["results"]}
                base = units["pcs"] if "pcs" in units else next(iter(units.values()))
                other_unit = next(u for c, u in units.items() if u != base)
                created = owner.post(
                    "/api/v1/products",
                    {
                        "name": f"{code} item",
                        "base_unit_id": base,
                        "product_type": "variable",
                        "attributes": attributes,
                        "variants": [
                            {"sku": f"{code}-1", "sale_price": "100", "barcodes": [f"77{n}001"]},
                            {"sku": f"{code}-2", "sale_price": "120", "barcodes": [f"77{n}002"]},
                        ],
                    },
                    format="json",
                )
                self.assertEqual(created.status_code, 201, created.data)
                variant = created.data["variants"][0]["id"]
                conv = owner.post(
                    f"/api/v1/variants/{variant}/conversions",
                    {"unit_id": other_unit, "factor_to_base": "10"},
                    format="json",
                )
                self.assertEqual(conv.status_code, 201, conv.data)

    def owner_of_new_shop(self, code: str, n: int):
        phone = f"0192000000{n}"
        shop = self.platform.post(
            "/api/v1/platform/shops",
            {
                "name": f"{code} shop",
                "shop_type_id": str(ShopType.objects.get(code=code).id),
                "first_owner": {"phone": phone, "full_name": "Owner", "password": PASSWORD},
            },
            format="json",
        ).data
        self.use_shops(shop["id"])
        from apps.accounts.models import Branch, Membership

        branch = Branch.objects.create(shop_id=shop["id"], code="M", name="Main")
        membership = Membership.objects.get(shop_id=shop["id"])
        client = self.bearer(
            self.choose(self.bearer(self.native_token(phone)), membership, branch).data["token"]
        )
        from django.conf import settings

        client.post(
            "/api/v1/shop/terms-acceptance",
            {"terms_version": settings.CURRENT_TERMS_VERSION},
            format="json",
        )
        return client
