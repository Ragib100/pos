"""Customer returns under parallel transactions (B2-09, D-096): returns of one sale never put back
more than the sale took, and another shop cannot return a sale it cannot see."""

from decimal import Decimal
from uuid import uuid4

from django.db import transaction
from django.test import TransactionTestCase, tag

from apps.accounts.models import Branch, Membership, Role, User
from apps.accounts.tests.integration.test_number_sequences import run_in_threads
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A, SHOP_B
from apps.inventory import selectors, services
from apps.inventory.models import StockLevel, StockMovement
from apps.inventory.services import ReturnLine, SaleLine
from apps.inventory.tests.integration import test_stock_concurrency as base

D = Decimal


@tag("integration")
class ReturnConcurrencyTests(TransactionTestCase):
    """Borrows the shop, branch and 5 tea at 40 of the stock concurrency tests (not its tests)."""

    on_hand = base.StockConcurrencyTests.on_hand

    def setUp(self) -> None:
        base.StockConcurrencyTests.setUp(self)  # type: ignore[arg-type]
        self.sale = uuid4()
        with shop_context([SHOP_A.id]), transaction.atomic():
            services.post_sale(
                self.who, self.branch.id, self.sale, [SaleLine("l", self.tea.id, D("4"))]
            )

    def give_back(self, quantity: str, condition: str = "good"):
        with shop_context([SHOP_A.id]), transaction.atomic():
            return services.post_return(
                self.who,
                self.branch.id,
                self.sale,
                [ReturnLine("r", self.tea.id, D(quantity), condition)],
            )

    def test_parallel_returns_never_exceed_the_sale(self) -> None:
        results = run_in_threads(4, lambda: self.give_back("2"))
        refused = [r for r in results if isinstance(r, services.InvalidInput)]
        self.assertEqual((len(results) - len(refused), len(refused)), (2, 2), results)
        self.assertEqual(self.on_hand(), D("5"))  # 1 left after the sale, + 4 back
        with shop_context([SHOP_A.id]):
            self.assertEqual(selectors.ledger_mismatches(), [])

    def test_parallel_damaged_returns_stay_out_of_stock(self) -> None:
        results = run_in_threads(4, lambda: self.give_back("1", "damaged"))
        self.assertTrue(all(isinstance(r, tuple) for r in results), results)
        self.assertEqual(self.on_hand(), D("1"))
        with shop_context([SHOP_A.id]):
            self.assertEqual(StockMovement.objects.filter(movement_type="adjustment").count(), 4)
            self.assertEqual(selectors.ledger_mismatches(), [])

    def test_another_shop_cannot_return_this_sale(self) -> None:
        with shop_context([SHOP_B.id]), transaction.atomic():
            branch = Branch.objects.create(shop_id=SHOP_B.id, code="B1", name="B")
            role = Role.objects.create(shop_id=SHOP_B.id, name="Owner", is_owner=True)
            user = User.objects.create_user("01700000501", full_name="B owner")
            member = Membership.objects.create(
                shop_id=SHOP_B.id, user=user, role=role, all_branches=True
            )
            who = services.Who(user.id, SHOP_B.id, member.id, branch.id)
            with self.assertRaises(services.InvalidInput):
                services.post_return(
                    who, branch.id, self.sale, [ReturnLine("r", self.tea.id, D("1"), "good")]
                )
        with shop_context([SHOP_A.id]):
            self.assertEqual(StockLevel.objects.get(variant=self.tea).quantity_on_hand, D("1"))
