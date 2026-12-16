"""Coupon limits under concurrency and the coupon tables' safety rails (M11 exit criteria,
B1-11, D-103): a coupon is never used more often than its limit, its redemptions cannot be
changed, and another shop sees none of it."""

from datetime import timedelta
from decimal import Decimal
from queue import Queue
from uuid import uuid4

from django.db import DatabaseError, transaction
from django.test import TransactionTestCase, tag
from django.utils import timezone

from apps.accounts.tests.integration.test_number_sequences import run_in_threads
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A
from apps.customers.models import Customer
from apps.promotions.models import Coupon, CouponRedemption, Promotion
from apps.sales import services
from apps.sales.models import Sale, SalePromotion
from apps.sales.tests.integration import test_sale_concurrency as sales_setup

D = Decimal


@tag("integration")
class CouponLimitTests(TransactionTestCase):
    def setUp(self) -> None:
        sales_setup.SaleConcurrencyTests.setUp(self)  # type: ignore[arg-type]  # 3 tills, tea 50
        with shop_context([SHOP_A.id]), transaction.atomic():
            promo = Promotion.objects.create(
                shop_id=SHOP_A.id,
                name="Eid",
                promo_type="fixed",
                scope="bill",
                config={"amount": "10.00"},
                starts_at=timezone.now() - timedelta(days=1),
            )
            self.coupon = Coupon.objects.create(
                shop_id=SHOP_A.id, promotion=promo, code="EID", usage_limit=2
            )
            self.buyer = Customer.objects.create(shop_id=SHOP_A.id, name="Rahim", phone="017")

    def sell(self, seller: services.Seller, customer_id=None) -> str:
        with shop_context([SHOP_A.id]), transaction.atomic():
            sale, _ = services.create_sale(
                seller,
                client_request_id=str(uuid4()),
                status="completed",
                lines=[services.LineRequest(self.tea.id, self.unit.id, D("2"))],
                payments=[services.PaymentRequest(self.cash, D("90.00"))],
                coupon_code="EID",
                customer_id=customer_id,
            )
            return sale.bill_no

    def test_parallel_sales_never_pass_the_usage_limit(self) -> None:
        jobs: Queue[services.Seller] = Queue()
        for i in range(6):
            jobs.put(self.sellers[i % 3])
        results = run_in_threads(6, lambda: self.sell(jobs.get()))
        sold = [r for r in results if isinstance(r, str)]
        refused = [r for r in results if isinstance(r, services.CouponInvalid)]
        self.assertEqual((len(sold), len(refused)), (2, 4), results)
        self.assertEqual({r.reason_code for r in refused}, {"USED_UP"})
        with shop_context([SHOP_A.id]):
            self.assertEqual(Coupon.objects.get().used_count, 2)
            self.assertEqual(CouponRedemption.objects.count(), 2)
            self.assertEqual(Sale.objects.count(), 2)  # refused sales roll back whole
            self.assertEqual(SalePromotion.objects.count(), 2)

    def test_parallel_sales_respect_the_per_customer_limit(self) -> None:
        with shop_context([SHOP_A.id]):
            Coupon.objects.update(usage_limit=None, per_customer_limit=1)
        results = run_in_threads(3, lambda: self.sell(self.sellers[0], customer_id=self.buyer.id))
        self.assertEqual(sum(isinstance(r, str) for r in results), 1, results)
        with shop_context([SHOP_A.id]):
            self.assertEqual(CouponRedemption.objects.filter(customer=self.buyer).count(), 1)

    def test_redemptions_are_append_only_and_hidden_from_other_shops(self) -> None:
        self.sell(self.sellers[0])
        with shop_context([SHOP_A.id]):
            redemption = CouponRedemption.objects.get()
            for change in (
                lambda: CouponRedemption.objects.filter(id=redemption.id).update(
                    redeemed_at=timezone.now()
                ),
                lambda: CouponRedemption.objects.filter(id=redemption.id).delete(),
            ):
                with self.assertRaises(DatabaseError), transaction.atomic():
                    change()
        with shop_context([uuid4()]):
            self.assertEqual(
                (
                    Promotion.objects.count(),
                    Coupon.objects.count(),
                    CouponRedemption.objects.count(),
                    SalePromotion.objects.count(),
                ),
                (0, 0, 0, 0),
            )
