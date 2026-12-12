"""Inventory API (API.md 4.6, B2-03) through APIClient as the app role, so RLS applies."""

from datetime import timedelta
from decimal import Decimal

from django.test import tag

from apps.accounts.models import Membership, Permission, RolePermission, Shop
from apps.accounts.selectors import shop_today
from apps.catalog.models import BranchVariant, ProductVariant
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase
from apps.inventory.models import StockAdjustmentReason, StockMovement
from apps.inventory.selectors import ledger_mismatches

OPENING = "/api/v1/stock/opening"


class InventoryApiTestCase(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        tea = self.product().data
        self.tea = tea["variants"][0]["id"]
        pill = self.product(
            name="Napa",
            track_batches=True,
            has_expiry=True,
            variants=[{"sku": "NAPA", "sale_price": "2.00"}],
        ).data
        self.pill = pill["variants"][0]["id"]
        self.reason = StockAdjustmentReason.objects.create(shop_id=self.shop_a.id, name="Damaged")

    def opening(self, client=None, key="open-1", **item):
        body = {
            "client_request_id": key,
            "items": [{"variant_id": self.tea, "quantity": "10", "unit_cost": "40.00", **item}],
        }
        return (client or self.owner).post(OPENING, body, format="json")

    def grant(self, *codes: str, approval: bool = False) -> None:
        for code in codes:
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
                requires_approval=approval,
            )


@tag("integration")
class OpeningAndReadTests(InventoryApiTestCase):
    def test_opening_is_idempotent(self) -> None:
        first = self.opening()
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(
            (first.data["adjustment_no"], first.data["movements_created"]), ("A1-ADJ-1", 1)
        )
        again = self.opening()
        self.assertEqual(
            (again.status_code, again.data["adjustment_id"]), (200, first.data["adjustment_id"])
        )
        self.assertEqual(StockMovement.objects.count(), 1)
        self.assertEqual(ledger_mismatches(), [])

    def test_batch_needed_for_batch_items(self) -> None:
        bad = self.opening(variant_id=self.pill)
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")

    def test_levels_hide_cost_without_permission(self) -> None:
        self.opening()
        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, variant_id=self.tea, min_stock=Decimal("12")
        )
        (row,) = self.owner.get("/api/v1/stock/levels").data["results"]
        self.assertEqual(
            (
                row["variant"]["sku"],
                row["quantity_on_hand"],
                row["avg_cost"],
                row["stock_value"],
                row["min_stock"],
            ),
            ("TEA-1", "10.000", "40.00", "400.00", "12.000"),
        )
        self.assertEqual(
            len(self.owner.get("/api/v1/stock/levels", {"low_stock": "true"}).data["results"]), 1
        )
        self.grant("stock.view")
        viewer = self.cashier()
        levels = viewer.get("/api/v1/stock/levels", {"branch_id": str(self.a1.id)})
        self.assertEqual(self.error_code(levels), "NOT_FOUND")  # Bob works in A2 only

    def test_lookup_batches_and_movements(self) -> None:
        today = shop_today(self.shop_a.id)
        for key, no, days in (("o1", "LATE", 300), ("o2", "SOON", 10)):
            response = self.opening(
                key=key,
                variant_id=self.pill,
                quantity="5",
                unit_cost="1.50",
                batch_no=no,
                expiry_date=str(today + timedelta(days=days)),
            )
            self.assertEqual(response.status_code, 201, response.data)
        lookup = self.owner.get("/api/v1/stock/lookup", {"variant_id": self.pill}).data
        self.assertEqual(
            (lookup["quantity_on_hand"], [b["batch_no"] for b in lookup["batches"]]),
            ("10.000", ["SOON", "LATE"]),
        )
        expiring = self.owner.get("/api/v1/stock/batches", {"expiring_within_days": 30}).data
        self.assertEqual([(b["batch_no"], b["days_to_expiry"]) for b in expiring], [("SOON", 10)])
        moves = self.owner.get("/api/v1/stock/movements", {"variant_id": self.pill}).data["results"]
        self.assertEqual({m["movement_type"] for m in moves}, {"opening"})
        self.assertEqual(moves[0]["unit_cost"], "1.50")

    def test_variant_lookup_shows_stock(self) -> None:
        self.opening()
        (item,) = self.owner.get("/api/v1/variants/lookup", {"q": "tea"}).data
        self.assertEqual(item["stock_on_hand"], "10.000")

    def test_another_shop_sees_nothing(self) -> None:
        self.opening()
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(shop_b.get("/api/v1/stock/levels").data["results"], [])
        self.assertEqual(shop_b.get("/api/v1/stock/movements").data["results"], [])
        self.assertEqual(
            self.error_code(shop_b.get("/api/v1/stock/lookup", {"variant_id": self.tea})),
            "NOT_FOUND",
        )


@tag("integration")
class AdjustmentTests(InventoryApiTestCase):
    def create(self, client=None, delta="-3", **extra):
        body = {
            "reason_id": str(self.reason.id),
            "items": [{"variant_id": self.tea, "quantity_delta": delta}],
            **extra,
        }
        return (client or self.owner).post("/api/v1/adjustments", body, format="json")

    def test_draft_post_and_conflict(self) -> None:
        self.opening()
        draft = self.create()
        self.assertEqual((draft.status_code, draft.data["status"]), (201, "draft"), draft.data)
        url = f"/api/v1/adjustments/{draft.data['id']}/post"
        posted = self.owner.post(url, {}, format="json")
        self.assertEqual(posted.data["status"], "posted")
        self.assertEqual(self.error_code(self.owner.post(url, {}, format="json")), "CONFLICT")
        listed = self.owner.get("/api/v1/adjustments", {"status": "posted"}).data["results"]
        self.assertEqual({a["adjustment_type"] for a in listed}, {"adjustment", "opening"})

    def test_block_policy_gives_out_of_stock(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"stock_policy": "block"})
        draft = self.create(delta="-1").data
        refused = self.owner.post(f"/api/v1/adjustments/{draft['id']}/post", {}, format="json")
        self.assertEqual((refused.status_code, self.error_code(refused)), (422, "OUT_OF_STOCK"))
        self.assertFalse(StockMovement.objects.exists())

    def test_role_marked_for_approval_needs_one(self) -> None:
        self.grant("stock.adjust", approval=True)
        bob = self.cashier()
        draft = self.create(bob, branch_id=str(self.a2.id))
        self.assertEqual(draft.status_code, 201, draft.data)
        refused = bob.post(f"/api/v1/adjustments/{draft.data['id']}/post", {}, format="json")
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")

    def test_batch_item_needs_its_batch_and_reasons_list(self) -> None:
        bad = self.owner.post(
            "/api/v1/adjustments",
            {
                "reason_id": str(self.reason.id),
                "items": [{"variant_id": self.pill, "quantity_delta": "1"}],
            },
            format="json",
        )
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")
        reasons = self.owner.get("/api/v1/adjustment-reasons").data
        self.assertEqual(reasons["results"][0]["name"], "Damaged")


@tag("integration")
class CountTests(InventoryApiTestCase):
    def test_count_flow(self) -> None:
        self.opening()
        count = self.owner.post("/api/v1/counts", {}, format="json")
        self.assertEqual(count.status_code, 201, count.data)
        tea_line = next(i for i in count.data["items"] if i["variant"]["id"] == self.tea)
        self.assertEqual(tea_line["system_qty"], "10.000")
        second = self.owner.post("/api/v1/counts", {}, format="json")
        self.assertEqual(self.error_code(second), "CONFLICT")
        base = f"/api/v1/counts/{count.data['id']}"
        put = self.owner.put(
            f"{base}/items",
            {"items": [{"item_id": tea_line["id"], "counted_qty": "12"}]},
            format="json",
        )
        self.assertEqual(put.status_code, 200, put.data)
        done = self.owner.post(f"{base}/complete", {}, format="json")
        self.assertEqual(done.data["status"], "completed")
        (row,) = self.owner.get("/api/v1/stock/levels", {"variant_id": self.tea}).data["results"]
        self.assertEqual(row["quantity_on_hand"], "12.000")
        late = self.owner.put(
            f"{base}/items",
            {"items": [{"item_id": tea_line["id"], "counted_qty": "1"}]},
            format="json",
        )
        self.assertEqual(self.error_code(late), "CONFLICT")

    def test_counting_needs_the_permission(self) -> None:
        self.assertEqual(
            self.error_code(self.cashier().post("/api/v1/counts", {}, format="json")),
            "PERMISSION_DENIED",
        )

    def test_untracked_items_are_not_counted(self) -> None:
        ProductVariant.objects.filter(id=self.tea).update(status="inactive")
        count = self.owner.post("/api/v1/counts", {}, format="json").data
        self.assertNotIn(self.tea, [i["variant"]["id"] for i in count["items"]])
