"""Concurrent sales (M5 exit criteria): stock, payments and shift totals agree, bill numbers
stay continuous, and a retried request creates one bill (D-032, D-049)."""

from decimal import Decimal
from queue import Queue
from uuid import uuid4

from django.db import transaction
from django.test import TransactionTestCase, tag

from apps.accounts.models import Branch, Membership, Register, Role, Shift, User
from apps.accounts.services import shift_totals
from apps.accounts.tests.integration.test_number_sequences import run_in_threads
from apps.catalog.models import Product, ProductVariant, Unit
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A, create_test_shops
from apps.inventory import services as stock
from apps.inventory.models import StockLevel
from apps.inventory.selectors import ledger_mismatches
from apps.sales import services
from apps.sales.models import Payment, PaymentMethod, Sale

D = Decimal


@tag("integration")
class SaleConcurrencyTests(TransactionTestCase):
    def setUp(self) -> None:
        create_test_shops()
        with shop_context([SHOP_A.id]), transaction.atomic():
            branch = Branch.objects.create(shop_id=SHOP_A.id, code="A1", name="Main")
            role = Role.objects.create(shop_id=SHOP_A.id, name="Owner", is_owner=True)
            self.sellers = []
            self.shifts = []
            for n in (1, 2, 3):
                user = User.objects.create_user(f"0170000030{n}", full_name=f"Cashier {n}")
                member = Membership.objects.create(
                    shop_id=SHOP_A.id, user=user, role=role, all_branches=True
                )
                register = Register.objects.create(
                    shop_id=SHOP_A.id,
                    branch=branch,
                    code=f"R{n}",
                    name=f"Counter {n}",
                    device_token_hash=str(n) * 64,
                )
                shift = Shift.objects.create(
                    shop_id=SHOP_A.id,
                    branch=branch,
                    register=register,
                    user=user,
                    membership=member,
                    client_request_id=str(uuid4()),
                    opening_cash=D("0"),
                )
                self.shifts.append(shift)
                self.sellers.append(
                    services.Seller(
                        user.id, SHOP_A.id, member.id, branch.id, register.id, discount_limit=None
                    )
                )
            self.unit = Unit.objects.create(shop_id=SHOP_A.id, code="pcs", name="Piece")
            product = Product.objects.create(
                shop_id=SHOP_A.id, base_unit=self.unit, name="Tea", product_type="simple"
            )
            self.tea = ProductVariant.objects.create(
                shop_id=SHOP_A.id, product=product, sku="TEA", sale_price=D("50")
            )
            services.add_default_payment_methods(SHOP_A.id, "generic", {})
            self.cash = PaymentMethod.objects.get(code="cash").id
            stock.post_changes(
                self.sellers[0].who,
                branch.id,
                "opening",
                "test",
                None,
                [stock.StockChange(self.tea.id, D("100"), unit_cost=D("40"))],
            )

    def sell(self, seller: services.Seller, key: str | None = None):
        with shop_context([SHOP_A.id]), transaction.atomic():
            sale, _ = services.create_sale(
                seller,
                client_request_id=key or str(uuid4()),
                status="completed",
                lines=[services.LineRequest(self.tea.id, self.unit.id, D("2"))],
                payments=[services.PaymentRequest(self.cash, D("100.00"))],
            )
            return sale.bill_no

    def test_parallel_sales_agree_with_stock_payments_and_shifts(self) -> None:
        jobs: Queue[services.Seller] = Queue()
        for i in range(12):
            jobs.put(self.sellers[i % 3])
        results = run_in_threads(12, lambda: self.sell(jobs.get()))
        self.assertTrue(all(isinstance(r, str) for r in results), results)
        with shop_context([SHOP_A.id]):
            self.assertEqual(Sale.objects.count(), 12)
            level = StockLevel.objects.get(variant=self.tea)
            self.assertEqual(level.quantity_on_hand, D("76"))  # 100 - 12 x 2
            self.assertEqual(ledger_mismatches(), [])
            paid = sum(p.amount for p in Payment.objects.all())
            self.assertEqual(paid, D("1200.00"))
            totals = [shift_totals(s) for s in self.shifts]
            self.assertEqual(sum(t["sales_total"] for t in totals), paid)
            self.assertEqual(sum(t["cash_payments_in"] for t in totals), paid)
            for shift in self.shifts:  # each register numbers 1..4 with no gap
                bills = sorted(
                    int(b.rsplit("-", 1)[1])
                    for b in Sale.objects.filter(shift=shift).values_list("bill_no", flat=True)
                )
                self.assertEqual(bills, [1, 2, 3, 4])

    def test_a_retried_request_creates_one_bill(self) -> None:
        results = run_in_threads(4, lambda: self.sell(self.sellers[0], key="same-key"))
        self.assertEqual(set(results), {"A1-R1-1"}, results)
        with shop_context([SHOP_A.id]):
            self.assertEqual(Sale.objects.count(), 1)
            self.assertEqual(StockLevel.objects.get(variant=self.tea).quantity_on_hand, D("98"))
