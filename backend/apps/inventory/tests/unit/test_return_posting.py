"""The stock side of a customer return (B2-09, D-096): good items back to sellable stock at the
cost they left with, damaged items to a loss adjustment, batches and combos, and the limits."""

from datetime import date
from decimal import Decimal
from uuid import uuid4

from django.db import transaction
from django.test import tag

from apps.catalog.models import ComboItem
from apps.inventory import selectors, services
from apps.inventory.models import StockAdjustment, StockMovement
from apps.inventory.services import ReturnLine, SaleLine
from apps.inventory.tests.unit.test_sale_posting import SaleTestCase

D = Decimal


class ReturnTestCase(SaleTestCase):
    def give_back(self, sale_id, *lines: ReturnLine):
        with transaction.atomic():
            return services.post_return(self.who, self.branch.id, sale_id, list(lines))


@tag("unit")
class GoodAndDamagedTests(ReturnTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.sale = uuid4()
        self.sell(SaleLine("l1", self.tea.id, D("4")), sale_id=self.sale)  # 10 -> 6 at 40

    def test_good_items_go_back_to_sellable_stock(self) -> None:
        lines, loss = self.give_back(self.sale, ReturnLine("r1", self.tea.id, D("3"), "good"))
        self.assertIsNone(loss)
        self.assertEqual((lines["r1"].unit_cost, lines["r1"].damaged), (D("40.00"), False))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("9"))
        moves = StockMovement.objects.filter(reference_type="sale_return")
        self.assertEqual([(m.movement_type, m.quantity_delta) for m in moves], [("return", D("3"))])
        self.assertEqual(selectors.ledger_mismatches(), [])

    def test_damaged_items_never_become_sellable(self) -> None:
        lines, loss = self.give_back(self.sale, ReturnLine("r1", self.tea.id, D("2"), "damaged"))
        self.assertTrue(lines["r1"].damaged)
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("6"))  # in, then out again
        assert loss is not None
        self.assertEqual(
            (loss.status, loss.reason.name, loss.adjustment_no), ("posted", "Damaged", "M-ADJ-1")
        )
        self.assertEqual([i.quantity_delta for i in loss.items.all()], [D("-2")])
        self.assertIn(str(self.sale), loss.note)
        self.assertEqual(selectors.ledger_mismatches(), [])

    def test_no_more_than_the_sale_took_across_returns(self) -> None:
        self.give_back(self.sale, ReturnLine("r1", self.tea.id, D("3"), "good"))
        with self.assertRaises(services.InvalidInput):
            self.give_back(self.sale, ReturnLine("r2", self.tea.id, D("2"), "good"))
        self.give_back(self.sale, ReturnLine("r3", self.tea.id, D("1"), "damaged"))
        with self.assertRaises(services.InvalidInput):
            self.give_back(self.sale, ReturnLine("r4", self.tea.id, D("0.001"), "good"))
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("9"))  # 6 + 3 good

    def test_bad_lines(self) -> None:
        for line in (
            ReturnLine("r1", self.tea.id, D("0"), "good"),
            ReturnLine("r1", self.tea.id, D("1"), "broken"),
            ReturnLine("r1", self.pill.id, D("1"), "good"),  # not on this sale
        ):
            with self.subTest(line=line), self.assertRaises(services.InvalidInput):
                self.give_back(self.sale, line)
        self.assertFalse(StockMovement.objects.filter(reference_type="sale_return").exists())

    def test_services_bring_nothing_back(self) -> None:
        service = self.variant("FIX", cost="15", track_stock=False)
        sale = uuid4()
        self.sell(SaleLine("l1", service.id, D("1")), sale_id=sale)
        lines, loss = self.give_back(sale, ReturnLine("r1", service.id, D("1"), "damaged"))
        self.assertEqual((lines["r1"].allocations, loss), ([], None))


@tag("unit")
class BatchAndComboTests(ReturnTestCase):
    def test_items_go_back_to_the_batches_and_costs_they_left(self) -> None:
        soon = self.receive_batch("SOON", date(2027, 1, 1), "3", "1.00")
        late = self.receive_batch("LATE", date(2027, 6, 1), "5", "2.00")
        sale = uuid4()
        self.sell(SaleLine("l1", self.pill.id, D("5")), sale_id=sale)  # 3 SOON + 2 LATE
        lines, _ = self.give_back(sale, ReturnLine("r1", self.pill.id, D("4"), "good"))
        back = {(a.batch_id, a.quantity, a.unit_cost) for a in lines["r1"].allocations}
        self.assertEqual(back, {(soon.id, D("3"), D("1.00")), (late.id, D("1"), D("2.00"))})
        self.assertEqual(lines["r1"].unit_cost, D("1.25"))  # (3 x 1 + 1 x 2) / 4

    def test_the_sale_lines_batch_comes_back_first(self) -> None:
        self.receive_batch("SOON", date(2027, 1, 1), "3", "1.00")
        late = self.receive_batch("LATE", date(2027, 6, 1), "5", "2.00")
        sale = uuid4()
        self.sell(SaleLine("l1", self.pill.id, D("5")), sale_id=sale)
        lines, _ = self.give_back(
            sale, ReturnLine("r1", self.pill.id, D("2"), "good", batch_id=late.id)
        )
        self.assertEqual(
            [(a.batch_id, a.quantity) for a in lines["r1"].allocations], [(late.id, D("2"))]
        )

    def test_a_combo_brings_back_its_components(self) -> None:
        combo = self.variant("PACK", cost="0", product_type="combo", track_stock=False)
        ComboItem.objects.create(
            shop_id=self.shop_a.id, combo_variant=combo, component_variant=self.tea, quantity=D("2")
        )
        sale = uuid4()
        self.sell(SaleLine("l1", combo.id, D("2")), sale_id=sale)  # 4 tea
        lines, loss = self.give_back(sale, ReturnLine("r1", combo.id, D("1"), "damaged"))
        self.assertEqual(
            [(a.variant_id, a.quantity) for a in lines["r1"].allocations], [(self.tea.id, D("2"))]
        )
        self.assertEqual(lines["r1"].unit_cost, D("80.00"))  # two teas at 40 per combo
        self.assertEqual(self.level(self.tea).quantity_on_hand, D("6"))  # damaged: not back
        self.assertEqual(StockAdjustment.objects.count(), 1)
        self.assertIsNotNone(loss)

    def test_another_shop_sees_no_return_stock(self) -> None:
        sale = uuid4()
        self.sell(SaleLine("l1", self.tea.id, D("1")), sale_id=sale)
        self.give_back(sale, ReturnLine("r1", self.tea.id, D("1"), "good"))
        self.use_shops(self.shop_b)
        self.assertOnlyShops("stock_movements")
