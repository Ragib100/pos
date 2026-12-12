"""B1-02 endpoints through APIClient as the app role (RLS applies): `variants.lookup`,
`branch_variants.*`, `customer_groups` and their prices."""

from decimal import Decimal
from uuid import UUID

from django.test import override_settings, tag

from apps.accounts.models import Membership, Shop
from apps.audit.models import AuditLog
from apps.catalog.models import (
    BranchVariant,
    CustomerGroup,
    GroupPrice,
    Product,
    ProductVariant,
    Unit,
    UnitConversion,
)
from apps.catalog.services import ean13_check_digit
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase

LOOKUP = "/api/v1/variants/lookup"
SCALE = {"prefix": "21", "item_digits": 5, "value_type": "weight", "value_digits": 5}

# Hooks the customers and inventory apps will provide (D-087), stubbed for the tests.
CUSTOMER_GROUPS: dict[UUID, UUID] = {}


def group_of(customer_id: UUID) -> UUID | None:
    return CUSTOMER_GROUPS.get(customer_id)


def stock_of(branch_id: UUID, variant_ids: list[UUID]) -> dict[UUID, Decimal]:
    return {vid: Decimal("7.5") for vid in variant_ids[:1]}


class PricingApiTestCase(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        tea = self.product().data
        self.tea = ProductVariant.objects.get(id=tea["variants"][0]["id"])
        UnitConversion.objects.create(
            shop_id=self.shop_a.id,
            variant=self.tea,
            unit=self.box,
            factor_to_base=Decimal("24"),
            sale_price=Decimal("1100"),
        )
        self.owner.post(
            f"/api/v1/variants/{self.tea.id}/barcodes",
            {"barcode": "1111111111116", "unit_id": str(self.box.id)},
            format="json",
        )

    def lookup(self, client=None, **query):
        return (client or self.owner).get(LOOKUP, query)


@tag("integration")
class LookupTests(PricingApiTestCase):
    def test_search_returns_what_the_cart_needs(self) -> None:
        response = self.lookup(q="tea")
        self.assertEqual(response.status_code, 200, response.data)
        (item,) = response.data
        self.assertEqual(
            (item["sku"], item["price"], item["price_source"], item["unit"]["code"]),
            ("TEA-1", "50.00", "default", "pcs"),
        )
        self.assertEqual(
            [(u["code"], u["factor_to_base"], u["price"]) for u in item["units"]],
            [("box", "24.000", "1100.00")],
        )
        self.assertEqual(item["tax"], {"rate_percent": "0.0000", "is_inclusive": False})
        self.assertEqual(item["stock_on_hand"], "0.000")  # tracked, nothing received yet

    def test_exactly_one_of_q_barcode_or_variant_id(self) -> None:
        self.assertEqual(self.lookup().status_code, 400)
        both = self.lookup(q="tea", barcode="8901234567890")
        self.assertEqual(self.error_code(both), "VALIDATION_ERROR")

    def test_barcode_says_which_unit_it_means(self) -> None:
        (piece,) = self.lookup(barcode="8901234567890").data
        (box,) = self.lookup(barcode="1111111111116").data
        self.assertEqual(
            (piece["barcode_unit_id"], box["barcode_unit_id"]), (None, str(self.box.id))
        )
        self.assertEqual(self.lookup(barcode="0000000000000").data, [])

    def test_by_variant_id_and_inactive_items_are_not_sold(self) -> None:
        self.assertEqual(len(self.lookup(variant_id=str(self.tea.id)).data), 1)
        self.owner.delete(f"/api/v1/products/{self.tea.product_id}")
        self.assertEqual(self.lookup(variant_id=str(self.tea.id)).data, [])

    def test_branch_price_and_branch_off_switch(self) -> None:
        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, variant=self.tea, sale_price=Decimal("45")
        )
        (item,) = self.lookup(q="tea").data
        self.assertEqual((item["price"], item["price_source"]), ("45.00", "branch"))
        self.assertEqual(item["units"][0]["price"], "1100.00")  # the pack keeps its own price
        BranchVariant.objects.filter(variant=self.tea).update(is_active=False)
        self.assertEqual(self.lookup(q="tea").data, [])

    @override_settings(VARIANT_LOOKUP_CUSTOMER_GROUP=f"{__name__}.group_of")
    def test_customer_gets_the_group_price(self) -> None:
        group = CustomerGroup.objects.create(shop_id=self.shop_a.id, name="Wholesale")
        GroupPrice.objects.create(
            shop_id=self.shop_a.id, customer_group=group, variant=self.tea, price=Decimal("40")
        )
        customer = UUID("0190a000-0000-7000-8000-000000000001")
        CUSTOMER_GROUPS[customer] = group.id
        (item,) = self.lookup(q="tea", customer_id=str(customer)).data
        self.assertEqual((item["price"], item["price_source"]), ("40.00", "group"))
        self.assertEqual(item["units"][0]["price"], "960.00")  # 24 x 40, group beats the pack
        (anonymous,) = self.lookup(q="tea").data
        self.assertEqual(anonymous["price_source"], "default")

    @override_settings(VARIANT_LOOKUP_STOCK="")
    def test_no_stock_hook_means_null(self) -> None:
        (item,) = self.lookup(q="tea").data
        self.assertIsNone(item["stock_on_hand"])

    @override_settings(VARIANT_LOOKUP_STOCK=f"{__name__}.stock_of")
    def test_stock_from_the_inventory_hook(self) -> None:
        (item,) = self.lookup(q="tea").data
        self.assertEqual(item["stock_on_hand"], "7.500")

    def test_weighing_scale_label(self) -> None:
        rice = self.owner.post(
            "/api/v1/products",
            {
                "name": "Rice",
                "base_unit_id": str(self.kg.id),
                "product_type": "simple",
                "is_weighted": True,
                "variants": [{"sku": "RICE", "sale_price": "80.00"}],
            },
            format="json",
        ).data
        ProductVariant.objects.filter(id=rice["variants"][0]["id"]).update(scale_plu="123")
        code = "210012301250"
        code += ean13_check_digit(code)
        self.assertEqual(self.lookup(barcode=code).data, [])  # the shop has no scale format
        Shop.objects.filter(id=self.shop_a.id).update(settings={"scale_barcode": SCALE})
        (item,) = self.lookup(barcode=code).data
        self.assertEqual((item["sku"], item["scale_quantity"]), ("RICE", "1.250"))
        price_code = "210012304000"  # 40.00 taka at 80.00 a kg
        price_code += ean13_check_digit(price_code)
        Shop.objects.filter(id=self.shop_a.id).update(
            settings={"scale_barcode": {**SCALE, "value_type": "price"}}
        )
        self.assertEqual(self.lookup(barcode=price_code).data[0]["scale_quantity"], "0.500")

    def test_permission_sale_create_or_catalog_view(self) -> None:
        nobody = self.cashier()
        self.assertEqual(self.error_code(self.lookup(nobody, q="tea")), "PERMISSION_DENIED")
        seller = self.cashier("sale.create")
        self.assertEqual(len(self.lookup(seller, q="tea").data), 1)

    def test_another_shop_sees_nothing(self) -> None:
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(self.lookup(shop_b, barcode="8901234567890").data, [])
        self.assertEqual(self.lookup(shop_b, variant_id=str(self.tea.id)).data, [])


@tag("integration")
class BranchVariantTests(PricingApiTestCase):
    def put(self, client=None, **body):
        body = {"branch_id": str(self.a1.id), "variant_id": str(self.tea.id), **body}
        return (client or self.owner).put("/api/v1/branch-variants", body, format="json")

    def test_set_list_and_reset_a_branch_price(self) -> None:
        row = self.put(sale_price="45.00", min_stock="3")
        self.assertEqual(row.status_code, 200, row.data)
        self.assertEqual((row.data["sale_price"], row.data["min_stock"]), ("45.00", "3.000"))
        listed = self.owner.get("/api/v1/branch-variants", {"branch_id": str(self.a1.id)})
        self.assertEqual([r["variant_id"] for r in listed.data["results"]], [str(self.tea.id)])
        self.assertEqual(self.put(sale_price=None).data["sale_price"], None)
        self.assertEqual(BranchVariant.objects.get().min_stock, Decimal("3"))
        audits = AuditLog.objects.filter(action="branch_variant.price_update")
        self.assertEqual(
            [a.new_data["sale_price"] for a in audits.order_by("created_at")], ["45.00", None]
        )

    def test_needs_some_field(self) -> None:
        self.assertEqual(self.error_code(self.put()), "VALIDATION_ERROR")

    def test_price_and_other_fields_need_their_permissions(self) -> None:
        pricer = self.cashier("product.price.update")
        body = {"branch_id": str(self.a2.id)}
        self.assertEqual(self.put(pricer, sale_price="40", **body).status_code, 200)
        denied = self.put(pricer, is_active=False, **body)
        self.assertEqual(self.error_code(denied), "PERMISSION_DENIED")

    def test_only_branches_the_member_may_use(self) -> None:
        pricer = self.cashier("product.price.update", "catalog.view")
        self.assertEqual(self.error_code(self.put(pricer, sale_price="40")), "NOT_FOUND")  # a1
        listed = pricer.get("/api/v1/branch-variants", {"branch_id": str(self.a1.id)})
        self.assertEqual(self.error_code(listed), "NOT_FOUND")

    def test_another_shops_branch_or_variant_is_not_found(self) -> None:
        self.assertEqual(
            self.error_code(self.put(branch_id=str(self.b1.id), sale_price="1")), "NOT_FOUND"
        )
        self.use_shops(self.shop_b)
        unit = Unit.objects.create(shop_id=self.shop_b.id, code="pcs", name="Piece")
        product = Product.objects.create(
            shop_id=self.shop_b.id, base_unit=unit, name="B tea", product_type="simple"
        )
        other = ProductVariant.objects.create(
            shop_id=self.shop_b.id, product=product, sku="B", sale_price=1
        )
        missing = self.put(variant_id=str(other.id), sale_price="1")
        self.assertEqual(self.error_code(missing), "NOT_FOUND")
        unknown = self.put(variant_id="0190a000-0000-7000-8000-00000000abcd", sale_price="1")
        self.assertEqual(self.error_code(unknown), "NOT_FOUND")


@tag("integration")
class CustomerGroupTests(PricingApiTestCase):
    def test_create_update_list_and_delete(self) -> None:
        created = self.owner.post(
            "/api/v1/customer-groups", {"name": "Wholesale", "discount_percent": "5"}, format="json"
        )
        self.assertEqual(created.status_code, 201, created.data)
        gid = created.data["id"]
        dup = self.owner.post("/api/v1/customer-groups", {"name": "wholesale"}, format="json")
        self.assertEqual(self.error_code(dup), "CONFLICT")
        changed = self.owner.patch(
            f"/api/v1/customer-groups/{gid}", {"discount_percent": "7.5"}, format="json"
        )
        self.assertEqual(changed.data["discount_percent"], "7.5000")
        self.assertTrue(AuditLog.objects.filter(action="customer_group.discount_update").exists())
        listed = self.owner.get("/api/v1/customer-groups", {"q": "whole"}).data
        self.assertEqual((listed["count"], listed["results"][0]["name"]), (1, "Wholesale"))
        self.assertEqual(self.owner.get(f"/api/v1/customer-groups/{gid}").data["id"], gid)
        self.assertEqual(self.owner.delete(f"/api/v1/customer-groups/{gid}").status_code, 204)
        self.assertFalse(CustomerGroup.objects.filter(id=gid).exists())

    def test_price_list_replaces_the_set(self) -> None:
        gid = self.owner.post("/api/v1/customer-groups", {"name": "VIP"}, format="json").data["id"]
        url = f"/api/v1/customer-groups/{gid}/prices"
        saved = self.owner.put(
            url, {"prices": [{"variant_id": str(self.tea.id), "price": "42"}]}, format="json"
        )
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(
            [(p["variant"]["sku"], p["price"]) for p in saved.data["prices"]], [("TEA-1", "42.00")]
        )
        self.assertEqual(self.owner.get(url).data[0]["price"], "42.00")
        self.owner.put(url, {"prices": []}, format="json")
        self.assertEqual(self.owner.get(url).data, [])
        audits = AuditLog.objects.filter(action="customer_group.prices_update")
        self.assertEqual(audits.count(), 2)

    def test_bad_price_lists(self) -> None:
        gid = self.owner.post("/api/v1/customer-groups", {"name": "VIP"}, format="json").data["id"]
        url = f"/api/v1/customer-groups/{gid}/prices"
        twice = [{"variant_id": str(self.tea.id), "price": "1"}] * 2
        self.assertEqual(
            self.error_code(self.owner.put(url, {"prices": twice}, format="json")),
            "VALIDATION_ERROR",
        )
        unknown = [{"variant_id": "0190a000-0000-7000-8000-00000000abcd", "price": "1"}]
        self.assertEqual(
            self.error_code(self.owner.put(url, {"prices": unknown}, format="json")),
            "VALIDATION_ERROR",
        )
        negative = [{"variant_id": str(self.tea.id), "price": "-1"}]
        self.assertEqual(
            self.error_code(self.owner.put(url, {"prices": negative}, format="json")),
            "VALIDATION_ERROR",
        )

    def test_permissions(self) -> None:
        viewer = self.cashier("customer.view")
        self.assertEqual(viewer.get("/api/v1/customer-groups").status_code, 200)
        denied = viewer.post("/api/v1/customer-groups", {"name": "X"}, format="json")
        self.assertEqual(self.error_code(denied), "PERMISSION_DENIED")

    def test_another_shops_group_is_not_found(self) -> None:
        self.use_shops(self.shop_b)
        other = CustomerGroup.objects.create(shop_id=self.shop_b.id, name="B group")
        self.assertEqual(
            self.error_code(self.owner.get(f"/api/v1/customer-groups/{other.id}")), "NOT_FOUND"
        )
        put = self.owner.put(
            f"/api/v1/customer-groups/{other.id}/prices", {"prices": []}, format="json"
        )
        self.assertEqual(self.error_code(put), "NOT_FOUND")
        self.assertEqual(self.owner.get("/api/v1/customer-groups").data["count"], 0)
