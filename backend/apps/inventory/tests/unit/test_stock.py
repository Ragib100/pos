"""Stock posting, weighted average cost (D-048), negative-stock policy (D-025), opening stock
(D-032), adjustments, counts and first-expiring-first-out (D-088)."""

from datetime import date
from decimal import Decimal

from django.db import transaction
from django.test import SimpleTestCase, tag

from apps.accounts.models import Branch, Membership, Role, Shop, User
from apps.catalog.models import Product, ProductVariant, Unit, UnitConversion
from apps.catalog.selectors import StockVariant
from apps.core.testing import TenantTestCase
from apps.inventory import selectors, services
from apps.inventory.models import (
    StockAdjustment,
    StockAdjustmentReason,
    StockBatch,
    StockLevel,
    StockMovement,
)
from apps.inventory.services import StockChange

D = Decimal


@tag("unit")
class AverageCostTests(SimpleTestCase):
    def test_weighted_average(self) -> None:
        # 10 at 50 + 10 at 60 = 20 at 55
        self.assertEqual(services.new_average(D("10"), D("50"), D("10"), D("60")), D("55.00"))

    def test_half_up_to_the_paisa(self) -> None:
        # (3 x 10 + 1 x 10.01) / 4 = 10.0025 -> 10.00; (1 x 10 + 2 x 10.01) / 3 = 10.00666 -> 10.01
        self.assertEqual(services.new_average(D("3"), D("10"), D("1"), D("10.01")), D("10.00"))
        self.assertEqual(services.new_average(D("1"), D("10"), D("2"), D("10.01")), D("10.01"))

    def test_at_zero_or_below_the_receipt_sets_the_cost(self) -> None:
        self.assertEqual(services.new_average(D("0"), D("50"), D("5"), D("70")), D("70.00"))
        self.assertEqual(services.new_average(D("-3"), D("50"), D("5"), D("70")), D("70.00"))


def _variant(allow_negative: bool) -> StockVariant:
    return StockVariant(
        id=None,  # type: ignore[arg-type]
        product_id=None,  # type: ignore[arg-type]
        track_stock=True,
        track_batches=False,
        has_expiry=False,
        allow_negative_stock=allow_negative,
        cost_price=D("0"),
        is_active=True,
    )


@tag("unit")
class PolicyTests(SimpleTestCase):
    def test_only_block_blocks_and_the_product_flag_overrides_it(self) -> None:
        self.assertTrue(services.blocks_negative("block", _variant(False)))
        self.assertFalse(services.blocks_negative("block", _variant(True)))
        self.assertFalse(services.blocks_negative("warn_allow", _variant(False)))
        self.assertFalse(services.blocks_negative("allow", _variant(False)))


class StockTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        shop = self.shop_a.id
        self.user = User.objects.create_user("01711111111", "x", full_name="Owner")
        role = Role.objects.create(shop_id=shop, name="Owner", is_owner=True)
        self.member = Membership.objects.create(
            shop_id=shop, user=self.user, role=role, all_branches=True
        )
        self.branch = Branch.objects.create(shop_id=shop, code="M", name="Main")
        self.who = services.Who(self.user.id, shop, self.member.id, self.branch.id)
        self.pcs = Unit.objects.create(shop_id=shop, code="pcs", name="Piece")
        self.box = Unit.objects.create(shop_id=shop, code="box", name="Box")
        self.tea = self.variant("TEA", cost="40")
        self.pill = self.variant("PILL", batches=True, expiry=True)

    def variant(self, sku: str, cost: str = "0", batches=False, expiry=False, **product):
        p = Product.objects.create(
            shop_id=self.shop_a.id,
            base_unit=self.pcs,
            name=sku,
            product_type="simple",
            track_batches=batches,
            has_expiry=expiry,
            **product,
        )
        return ProductVariant.objects.create(
            shop_id=self.shop_a.id, product=p, sku=sku, sale_price=D("100"), cost_price=D(cost)
        )

    def post(self, *changes: StockChange, kind="adjustment", check=True):
        with transaction.atomic():
            return services.post_changes(
                self.who, self.branch.id, kind, "test", None, list(changes), check_policy=check
            )

    def level(self, variant, batch=None) -> StockLevel:
        return StockLevel.objects.get(branch=self.branch, variant=variant, batch=batch)

    def policy(self, value: str) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"stock_policy": value})


@tag("unit")
class PostingTests(StockTestCase):
    def test_receipts_average_and_issues_use_the_average(self) -> None:
        self.post(StockChange(self.tea.id, D("10"), unit_cost=D("50")), kind="purchase")
        self.post(StockChange(self.tea.id, D("10"), unit_cost=D("60")), kind="purchase")
        (out,) = self.post(StockChange(self.tea.id, D("-5")), kind="sale")
        level = self.level(self.tea)
        self.assertEqual((level.quantity_on_hand, level.avg_cost), (D("15.000"), D("55.00")))
        self.assertEqual(out.unit_cost, D("55.00"))

    def test_negative_stock_keeps_the_last_cost_then_the_receipt_resets_it(self) -> None:
        self.post(StockChange(self.tea.id, D("2"), unit_cost=D("50")), kind="purchase")
        (sale,) = self.post(StockChange(self.tea.id, D("-5")), kind="sale")
        self.assertEqual((sale.unit_cost, self.level(self.tea).avg_cost), (D("50.00"), D("50.00")))
        self.post(StockChange(self.tea.id, D("10"), unit_cost=D("70")), kind="purchase")
        level = self.level(self.tea)
        self.assertEqual((level.quantity_on_hand, level.avg_cost), (D("7.000"), D("70.00")))

    def test_first_issue_without_receipts_uses_the_variant_cost(self) -> None:
        (sale,) = self.post(StockChange(self.tea.id, D("-1")), kind="sale")
        self.assertEqual(sale.unit_cost, D("40.00"))

    def test_block_policy_refuses_negative_stock_unless_the_product_allows_it(self) -> None:
        self.policy("block")
        with self.assertRaises(services.OutOfStock):
            self.post(StockChange(self.tea.id, D("-1")))
        self.assertFalse(StockMovement.objects.exists())
        free = self.variant("FREE", allow_negative_stock=True)
        self.post(StockChange(free.id, D("-1")))
        self.policy("warn_allow")
        self.post(StockChange(self.tea.id, D("-1")))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("-1"))

    def test_batch_rules_and_untracked_items(self) -> None:
        with self.assertRaises(services.InvalidInput):
            self.post(StockChange(self.pill.id, D("1")))
        batch = StockBatch.objects.create(shop_id=self.shop_a.id, variant=self.pill, batch_no="B1")
        with self.assertRaises(services.InvalidInput):
            self.post(StockChange(self.tea.id, D("1"), batch.id))
        service = self.variant("SVC", track_stock=False)
        with self.assertRaises(services.InvalidInput):
            self.post(StockChange(service.id, D("1")))

    def test_levels_match_the_ledger(self) -> None:
        self.post(StockChange(self.tea.id, D("4"), unit_cost=D("1")), kind="purchase")
        self.post(StockChange(self.tea.id, D("-1.5")), kind="sale")
        self.assertEqual(selectors.ledger_mismatches(), [])
        StockLevel.objects.filter(variant=self.tea).update(quantity_on_hand=D("9"))
        self.assertEqual(len(selectors.ledger_mismatches()), 1)


@tag("unit")
class OpeningTests(StockTestCase):
    def opening(self, key="k1", items=None):
        items = items or [{"variant_id": self.tea.id, "quantity": D("2"), "unit_cost": D("30")}]
        with transaction.atomic():
            return services.post_opening(self.who, self.branch.id, key, items)

    def test_posts_once_per_key(self) -> None:
        first, created = self.opening()
        again, created_again = self.opening()
        self.assertEqual((created, created_again, first.id), (True, False, again.id))
        self.assertEqual(first.adjustment_no, "M-ADJ-1")
        self.assertEqual(StockMovement.objects.filter(movement_type="opening").count(), 1)

    def test_pack_units_become_base_units(self) -> None:
        UnitConversion.objects.create(
            shop_id=self.shop_a.id, variant=self.tea, unit=self.box, factor_to_base=D("24")
        )
        items = [
            {
                "variant_id": self.tea.id,
                "quantity": D("2"),
                "unit_cost": D("960"),
                "unit_id": self.box.id,
            }
        ]
        self.opening(items=items)
        level = self.level(self.tea)
        self.assertEqual((level.quantity_on_hand, level.avg_cost), (D("48.000"), D("40.00")))

    def test_batch_items_need_batch_and_expiry(self) -> None:
        item = {"variant_id": self.pill.id, "quantity": D("10"), "unit_cost": D("2")}
        with self.assertRaises(services.InvalidInput):
            self.opening(items=[item])
        with self.assertRaises(services.InvalidInput):
            self.opening(items=[{**item, "batch_no": "B1"}])
        self.opening(items=[{**item, "batch_no": "B1", "expiry_date": date(2027, 1, 31)}])
        batch = StockBatch.objects.get(batch_no="B1")
        self.assertEqual(
            (batch.cost_price, self.level(self.pill, batch).quantity_on_hand), (D("2.00"), D("10"))
        )
        with self.assertRaises(services.InvalidInput):  # same number, other expiry
            self.opening("k2", [{**item, "batch_no": "B1", "expiry_date": date(2027, 2, 1)}])


@tag("unit")
class AdjustmentAndCountTests(StockTestCase):
    def setUp(self) -> None:
        super().setUp()
        services.add_default_reasons(self.shop_a.id, "generic", {})
        self.damaged = StockAdjustmentReason.objects.get(name="Damaged")
        self.post(StockChange(self.tea.id, D("10"), unit_cost=D("40")), kind="purchase")

    def test_default_reasons_once(self) -> None:
        services.add_default_reasons(self.shop_a.id, "generic", {})
        self.assertEqual(StockAdjustmentReason.objects.count(), 5)

    def test_draft_then_post_once(self) -> None:
        with transaction.atomic():
            draft = services.create_adjustment(
                self.who,
                self.branch.id,
                self.damaged.id,
                "",
                [{"variant_id": self.tea.id, "quantity_delta": D("-3")}],
            )
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("10"))
        with transaction.atomic():
            services.post_adjustment(self.who, draft)
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("7"))
        self.assertEqual(StockAdjustment.objects.get(id=draft.id).status, "posted")
        with self.assertRaises(services.Conflict), transaction.atomic():
            services.post_adjustment(self.who, draft)

    def test_count_corrects_counted_minus_snapshot(self) -> None:
        with transaction.atomic():
            count = services.start_count(self.who, self.branch.id)
        item = count.items.get(variant=self.tea)
        self.assertEqual(item.system_qty, D("10"))
        with self.assertRaises(services.Conflict), transaction.atomic():
            services.start_count(self.who, self.branch.id)
        self.post(StockChange(self.tea.id, D("-2")), kind="sale")  # sold while counting
        with transaction.atomic():
            services.set_counted(count, [{"item_id": item.id, "counted_qty": D("9")}])
            services.complete_count(self.who, count)
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("7"))  # 10 - 2 sold - 1 missing
        correction = StockMovement.objects.get(movement_type="count_correction")
        self.assertEqual(correction.quantity_delta, D("-1"))
        with self.assertRaises(services.Conflict), transaction.atomic():
            services.complete_count(self.who, count)


@tag("unit")
class FefoTests(StockTestCase):
    def test_first_expiring_first_and_no_expiry_last(self) -> None:
        def batch(no, expiry):
            b = StockBatch.objects.create(
                shop_id=self.shop_a.id, variant=self.pill, batch_no=no, expiry_date=expiry
            )
            self.post(StockChange(self.pill.id, D("1"), b.id, D("1")), kind="purchase")
            return b

        batch("LATE", date(2027, 6, 1))
        batch("NONE", None)
        batch("SOON", date(2027, 1, 1))
        empty = batch("EMPTY", date(2026, 12, 1))
        self.post(StockChange(self.pill.id, D("-1"), empty.id), kind="sale")
        order = [b.batch_no for b in selectors.fefo_batches(self.branch.id, self.pill.id)]
        self.assertEqual(order, ["SOON", "LATE", "NONE"])

    def test_another_shop_sees_no_stock(self) -> None:
        self.post(StockChange(self.tea.id, D("1"), unit_cost=D("1")), kind="purchase")
        self.use_shops(self.shop_b)
        self.assertEqual(selectors.on_hand_by_variant(self.branch.id, [self.tea.id]), {})
        self.assertOnlyShops("stock_movements")
