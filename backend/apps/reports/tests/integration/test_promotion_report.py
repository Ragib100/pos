"""Promotion report data (B2-11, D-105): what offers and coupons took off bills, read through
the selectors as the app role, so RLS applies. Issue #59 asks for the data only, no endpoint."""

from datetime import timedelta
from decimal import Decimal

from django.test import tag
from django.utils import timezone

from apps.promotions.tests.integration.test_promotions_api import PromotionApiTestCase
from apps.reports.selectors import promotion_report
from apps.sales.tests.integration.test_sales_api import SALES

D = Decimal


@tag("integration")
class PromotionReportTests(PromotionApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.start = timezone.now() - timedelta(hours=1)
        self.week = self.promo(is_stackable=True).data  # tea 10%, automatic
        self.eid = self.coupon_promo(stackable=True)  # 20 off the bill with EID-10
        self.paid(bill_discount={"type": "amount", "value": "5"})  # offer 10, manual 5
        self.paid(coupon_code="EID-10")  # offer 10, coupon 20
        voided = self.paid()
        self.till.post(f"{SALES}/{voided['id']}/void", {"reason": "x"}, format="json")
        self.held = self.sell(status="held").data

    def paid(self, **extra):
        body = {"lines": [self.line()], **extra}
        total = self.till.post(f"{SALES}/preview", body, format="json").data["grand_total"]
        sold = self.sell(payments=[self.cash_pay(total)], **extra)
        self.assertEqual(sold.status_code, 201, sold.data)
        return sold.data

    def report(self, branches=None, **extra):
        self.use_shops(self.shop_a, self.shop_b)
        end = timezone.now() + timedelta(hours=1)
        return promotion_report(branches or [self.a1.id], self.start, end, **extra)

    def test_what_offers_and_coupons_took_off(self) -> None:
        data = self.report()
        self.assertEqual(
            (data.bills, data.bills_with_offers, data.discount_total, data.promotion_total),
            (2, 2, D("45.00"), D("40.00")),
        )
        self.assertEqual(data.manual_total, D("5.00"))
        self.assertEqual(
            [(p.name, p.is_automatic, p.bills, p.lines, p.discount_total) for p in data.promotions],
            [("Tea week", True, 2, 2, D("20.00")), ("Eid", False, 1, 0, D("20.00"))],
        )
        week, eid = data.promotions
        self.assertEqual(week.sales_total, data.sales_total)  # it was on both bills
        self.assertLess(eid.sales_total, week.sales_total)
        (coupon,) = data.coupons
        self.assertEqual(
            (coupon.code, str(coupon.promotion_id), coupon.bills, coupon.discount_total),
            ("EID-10", self.eid["promotion"]["id"], 1, D("20.00")),
        )

    def test_filters(self) -> None:
        empty = self.report(branches=[self.a2.id])
        self.assertEqual((empty.bills, empty.promotions, empty.coupons), (0, [], []))
        self.assertEqual(self.report(cashier_id=self.bob.id).bills, 0)
        self.assertEqual(self.report(cashier_id=self.alice.id).bills, 2)
        self.use_shops(self.shop_a)
        later = promotion_report(
            [self.a1.id], timezone.now() + timedelta(hours=1), timezone.now() + timedelta(hours=2)
        )
        self.assertEqual((later.bills, later.sales_total), (0, D("0.00")))

    def test_another_shop_sees_none_of_it(self) -> None:
        self.use_shops(self.shop_b)
        end = timezone.now() + timedelta(hours=1)
        data = promotion_report([self.a1.id], self.start, end)
        self.assertEqual((data.bills, data.promotions, data.coupons), (0, [], []))
        self.assertOnlyShops("sale_promotions")
