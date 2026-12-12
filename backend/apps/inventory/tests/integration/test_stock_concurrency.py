"""Stock under parallel transactions and the append-only ledger (B1-03, M3 exit criteria):
row locks keep stock exact, the block policy holds under races, and the database refuses
updates and deletes on `stock_movements` (D-089)."""

from decimal import Decimal
from uuid import uuid4

import psycopg
from django.db import DatabaseError, connection, transaction
from django.test import TransactionTestCase, tag

from apps.accounts.models import Branch, Membership, Role, Shop, User
from apps.accounts.tests.integration.test_number_sequences import run_in_threads
from apps.catalog.models import Product, ProductVariant, Unit
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A, SHOP_B, create_test_shops
from apps.inventory import selectors, services
from apps.inventory.models import StockAdjustmentReason, StockLevel, StockMovement
from apps.inventory.services import SaleLine, StockChange
from config.test_runner import migrator_connection

D = Decimal


@tag("integration")
class StockConcurrencyTests(TransactionTestCase):
    def setUp(self) -> None:
        create_test_shops()
        with shop_context([SHOP_A.id]):
            self.branch = Branch.objects.create(shop_id=SHOP_A.id, code="A1", name="Main")
            role = Role.objects.create(shop_id=SHOP_A.id, name="Owner", is_owner=True)
            self.user = User.objects.create_user("01700000201", full_name="Owner")
            member = Membership.objects.create(
                shop_id=SHOP_A.id, user=self.user, role=role, all_branches=True
            )
            self.who = services.Who(self.user.id, SHOP_A.id, member.id, self.branch.id)
            unit = Unit.objects.create(shop_id=SHOP_A.id, code="pcs", name="Piece")
            product = Product.objects.create(
                shop_id=SHOP_A.id, base_unit=unit, name="Tea", product_type="simple"
            )
            self.tea = ProductVariant.objects.create(
                shop_id=SHOP_A.id, product=product, sku="TEA", sale_price=D("50")
            )
            self.reason = StockAdjustmentReason.objects.create(shop_id=SHOP_A.id, name="Lost")
            with transaction.atomic():
                services.post_changes(
                    self.who,
                    self.branch.id,
                    "opening",
                    "test",
                    None,
                    [StockChange(self.tea.id, D("5"), unit_cost=D("40"))],
                )

    def on_hand(self) -> Decimal:
        with shop_context([SHOP_A.id]):
            return StockLevel.objects.get(variant=self.tea).quantity_on_hand

    def sell_one(self):
        with shop_context([SHOP_A.id]), transaction.atomic():
            return services.post_sale(
                self.who, self.branch.id, uuid4(), [SaleLine("l", self.tea.id, D("1"))]
            )

    def test_parallel_sales_never_lose_an_update(self) -> None:
        results = run_in_threads(8, self.sell_one)
        self.assertTrue(all(isinstance(r, dict) for r in results), results)
        self.assertEqual(self.on_hand(), D("-3"))  # warn_allow: 5 - 8
        with shop_context([SHOP_A.id]):
            self.assertEqual(selectors.ledger_mismatches(), [])

    def test_block_policy_holds_under_a_race(self) -> None:
        Shop.objects.filter(id=SHOP_A.id).update(settings={"stock_policy": "block"})
        results = run_in_threads(8, self.sell_one)
        refused = [r for r in results if isinstance(r, services.OutOfStock)]
        self.assertEqual((len(results) - len(refused), len(refused)), (5, 3), results)
        self.assertEqual(self.on_hand(), D("0"))

    def test_two_simultaneous_adjustments(self) -> None:
        with shop_context([SHOP_A.id]), transaction.atomic():
            drafts = [
                services.create_adjustment(
                    self.who,
                    self.branch.id,
                    self.reason.id,
                    "",
                    [{"variant_id": self.tea.id, "quantity_delta": delta}],
                )
                for delta in (D("-2"), D("3"))
            ]
        pending = list(drafts)

        def post():
            draft = pending.pop()
            with shop_context([SHOP_A.id]), transaction.atomic():
                return services.post_adjustment(self.who, draft).status

        self.assertEqual(run_in_threads(2, post), ["posted", "posted"])
        self.assertEqual(self.on_hand(), D("6"))

    def test_the_app_role_cannot_change_or_delete_movements(self) -> None:
        for statement in (
            "UPDATE stock_movements SET quantity_delta = 1",
            "DELETE FROM stock_movements",
        ):
            with self.subTest(statement), shop_context([SHOP_A.id]):
                with self.assertRaises(DatabaseError), transaction.atomic():
                    with connection.cursor() as cursor:
                        cursor.execute(statement)
        with shop_context([SHOP_A.id]):
            self.assertEqual(StockMovement.objects.count(), 1)

    def test_not_even_the_owner_role(self) -> None:
        conn = migrator_connection()
        try:
            with conn.cursor() as cursor:
                cursor.execute("SELECT set_config('app.shop_ids', %s, false)", [f"{{{SHOP_A.id}}}"])
                for statement in (
                    "UPDATE stock_movements SET quantity_delta = 1",
                    "DELETE FROM stock_movements",
                ):
                    with self.subTest(statement), self.assertRaises(psycopg.Error):
                        cursor.execute(statement)
        finally:
            conn.close()
        self.assertEqual(self.on_hand(), D("5"))

    def test_another_shop_is_not_affected(self) -> None:
        self.sell_one()
        with shop_context([SHOP_B.id]):
            self.assertEqual(StockMovement.objects.count(), 0)
            self.assertEqual(StockLevel.objects.count(), 0)
