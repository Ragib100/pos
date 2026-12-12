"""The stock side of a sale and its void (B1-03, D-089): FEFO allocation, combos, services,
costs for the line snapshot, negative-stock policy and reversal."""

from datetime import date
from decimal import Decimal
from uuid import uuid4

from django.db import transaction
from django.test import tag

from apps.catalog.models import ComboItem
from apps.inventory import selectors, services
from apps.inventory.models import StockBatch, StockMovement
from apps.inventory.services import SaleLine, StockChange
from apps.inventory.tests.unit.test_stock import StockTestCase

D = Decimal


class SaleTestCase(StockTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.post(StockChange(self.tea.id, D("10"), unit_cost=D("40")), kind="purchase")

    def sell(self, *lines: SaleLine, sale_id=None):
        with transaction.atomic():
            return services.post_sale(self.who, self.branch.id, sale_id or uuid4(), list(lines))

    def receive_batch(self, no: str, expiry: date | None, quantity: str, cost: str) -> StockBatch:
        batch = StockBatch.objects.create(
            shop_id=self.shop_a.id, variant=self.pill, batch_no=no, expiry_date=expiry
        )
        self.post(StockChange(self.pill.id, D(quantity), batch.id, D(cost)), kind="purchase")
        return batch


@tag("unit")
class SimpleSaleTests(SaleTestCase):
    def test_takes_stock_and_returns_the_cost(self) -> None:
        costs = self.sell(SaleLine("l1", self.tea.id, D("2.5")))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("7.5"))
        self.assertEqual(costs["l1"].unit_cost, D("40.00"))
        self.assertEqual(costs["l1"].allocations[0].quantity, D("2.5"))
        self.assertEqual(selectors.ledger_mismatches(), [])

    def test_a_sale_takes_stock_once(self) -> None:
        sale = uuid4()
        self.sell(SaleLine("l1", self.tea.id, D("1")), sale_id=sale)
        with self.assertRaises(services.Conflict):
            self.sell(SaleLine("l1", self.tea.id, D("1")), sale_id=sale)

    def test_block_policy_refuses_and_writes_nothing(self) -> None:
        self.policy("block")
        with self.assertRaises(services.OutOfStock):
            self.sell(SaleLine("l1", self.tea.id, D("4")), SaleLine("l2", self.tea.id, D("7")))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("10"))
        self.assertFalse(StockMovement.objects.filter(movement_type="sale").exists())

    def test_warn_allow_goes_below_zero_at_the_last_cost(self) -> None:
        costs = self.sell(SaleLine("l1", self.tea.id, D("12")))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("-2"))
        self.assertEqual(costs["l1"].unit_cost, D("40.00"))

    def test_services_take_no_stock(self) -> None:
        service = self.variant("FIX", cost="15", track_stock=False)
        costs = self.sell(SaleLine("l1", service.id, D("1")))
        self.assertEqual((costs["l1"].unit_cost, costs["l1"].allocations), (D("15"), []))
        self.assertFalse(StockMovement.objects.filter(variant=service).exists())

    def test_quantity_must_be_positive(self) -> None:
        with self.assertRaises(services.InvalidInput):
            self.sell(SaleLine("l1", self.tea.id, D("0")))


@tag("unit")
class BatchSaleTests(SaleTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.late = self.receive_batch("LATE", date(2027, 6, 1), "5", "2.00")
        self.soon = self.receive_batch("SOON", date(2027, 1, 1), "3", "1.00")

    def test_first_expiring_first_across_lines(self) -> None:
        costs = self.sell(SaleLine("a", self.pill.id, D("2")), SaleLine("b", self.pill.id, D("3")))
        self.assertEqual(
            [(a.batch_id, a.quantity) for a in costs["a"].allocations], [(self.soon.id, D("2"))]
        )
        self.assertEqual(
            [(a.batch_id, a.quantity) for a in costs["b"].allocations],
            [(self.soon.id, D("1")), (self.late.id, D("2"))],
        )
        self.assertEqual(costs["b"].unit_cost, D("1.67"))  # (1 x 1.00 + 2 x 2.00) / 3
        self.assertEqual(self.level(self.pill, self.soon).quantity_on_hand, D("0"))
        self.assertEqual(self.level(self.pill, self.late).quantity_on_hand, D("3"))

    def test_a_chosen_batch_is_used(self) -> None:
        costs = self.sell(SaleLine("a", self.pill.id, D("1"), self.late.id))
        self.assertEqual(costs["a"].allocations[0].batch_id, self.late.id)

    def test_shortfall_goes_on_the_last_batch(self) -> None:
        self.sell(SaleLine("a", self.pill.id, D("10")))
        self.assertEqual(self.level(self.pill, self.late).quantity_on_hand, D("-2"))

    def test_never_received_here_is_out_of_stock(self) -> None:
        other = self.variant("SYRUP", batches=True)
        with self.assertRaises(services.OutOfStock):
            self.sell(SaleLine("a", other.id, D("1")))


@tag("unit")
class ComboAndVoidTests(SaleTestCase):
    def test_a_combo_takes_its_components(self) -> None:
        cup = self.variant("CUP", cost="5")
        self.post(StockChange(cup.id, D("10"), unit_cost=D("5")), kind="purchase")
        combo = self.variant("TEA-SET", product_type="combo", track_stock=False)
        for component, quantity in ((self.tea, "2"), (cup, "1")):
            ComboItem.objects.create(
                shop_id=self.shop_a.id,
                combo_variant=combo,
                component_variant=component,
                quantity=D(quantity),
            )
        costs = self.sell(SaleLine("set", combo.id, D("3")))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("4"))  # 10 - 3 x 2
        self.assertEqual(self.level(cup).quantity_on_hand, D("7"))
        self.assertEqual(costs["set"].unit_cost, D("85.00"))  # 2 x 40 + 1 x 5
        self.assertFalse(StockMovement.objects.filter(variant=combo).exists())

    def test_void_puts_stock_back_at_the_same_cost_once(self) -> None:
        sale = uuid4()
        self.sell(SaleLine("l1", self.tea.id, D("4")), sale_id=sale)
        self.post(StockChange(self.tea.id, D("6"), unit_cost=D("60")), kind="purchase")
        with transaction.atomic():
            back = services.reverse_sale(self.who, self.branch.id, sale)
        self.assertEqual([(m.quantity_delta, m.unit_cost) for m in back], [(D("4"), D("40.00"))])
        level = self.level(self.tea)
        # 6 left at 40 + 6 at 60 = 12 at 50; 4 back at 40 -> (600 + 160) / 16 = 47.50
        self.assertEqual((level.quantity_on_hand, level.avg_cost), (D("16"), D("47.50")))
        with self.assertRaises(services.Conflict), transaction.atomic():
            services.reverse_sale(self.who, self.branch.id, sale)
        self.assertEqual(selectors.ledger_mismatches(), [])

    def test_a_void_restores_the_same_batches(self) -> None:
        batch = self.receive_batch("B1", date(2027, 3, 1), "5", "2.00")
        sale = uuid4()
        self.sell(SaleLine("l1", self.pill.id, D("2")), sale_id=sale)
        with transaction.atomic():
            services.reverse_sale(self.who, self.branch.id, sale)
        self.assertEqual(self.level(self.pill, batch).quantity_on_hand, D("5"))
