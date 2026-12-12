"""`labels.data` (API.md 4.9, B2-06) through APIClient as the app role, so RLS applies."""

from unittest.mock import patch

from django.test import tag

from apps.accounts.models import Membership
from apps.catalog.models import BranchVariant
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase

LABELS = "/api/v1/labels"


@tag("integration")
class LabelsApiTests(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.tea = self.product().data["variants"][0]["id"]
        self.salt = self.product(
            name="Salt", variants=[{"sku": "SALT-1", "sale_price": "35.00"}]
        ).data["variants"][0]["id"]

    def test_labels_repeat_by_copies_in_the_order_asked(self) -> None:
        response = self.owner.get(LABELS, {"variant_ids": f"{self.salt},{self.tea}", "copies": 2})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([row["sku"] for row in response.data], ["SALT-1"] * 2 + ["TEA-1"] * 2)
        tea = response.data[2]
        self.assertEqual(
            (tea["name"], tea["barcode"], tea["barcode_format"], tea["price"]),
            ("Tea", "8901234567890", "ean13", "50.00"),
        )
        self.assertEqual(
            (response.data[0]["barcode"], response.data[0]["barcode_format"]), (None, None)
        )

    def test_a_printed_label_scans_back_to_its_item(self) -> None:
        """M6 exit criterion: a scanned barcode adds the right item."""
        (row,) = self.owner.get(LABELS, {"variant_ids": self.tea}).data
        (found,) = self.owner.get("/api/v1/variants/lookup", {"barcode": row["barcode"]}).data
        self.assertEqual((found["variant_id"], found["price"]), (row["variant_id"], row["price"]))

    def test_price_of_the_session_branch(self) -> None:
        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, variant_id=self.tea, sale_price="48.00"
        )
        (row,) = self.owner.get(LABELS, {"variant_ids": self.tea}).data
        self.assertEqual(row["price"], "48.00")

    def test_bad_input(self) -> None:
        for query in (
            {},
            {"variant_ids": "nope"},
            {"variant_ids": self.tea, "copies": 0},
            {"variant_ids": self.tea, "copies": 101},
        ):
            self.assertEqual(
                self.error_code(self.owner.get(LABELS, query)), "VALIDATION_ERROR", query
            )

    def test_total_label_limit(self) -> None:
        query = {"variant_ids": f"{self.tea},{self.salt}", "copies": 100}
        self.assertEqual(self.owner.get(LABELS, query).status_code, 200)
        with patch("apps.catalog.serializers.MAX_LABELS", 150):
            self.assertEqual(self.error_code(self.owner.get(LABELS, query)), "VALIDATION_ERROR")

    def test_needs_catalog_view(self) -> None:
        self.assertEqual(
            self.error_code(self.cashier().get(LABELS, {"variant_ids": self.tea})),
            "PERMISSION_DENIED",
        )
        ok = self.cashier("catalog.view").get(LABELS, {"variant_ids": self.tea})
        self.assertEqual(ok.status_code, 200, ok.data)

    def test_another_shops_variants_are_unknown(self) -> None:
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        response = shop_b.get(LABELS, {"variant_ids": self.tea})
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")
