"""B2-11 review of the promotion engine against stock and pricing (D-105), through APIClient as
the app role, so RLS applies. These pin what offers do today on packs, weighed items, combos,
group prices, price overrides, stock and returns; the open questions are in D-105."""

from decimal import Decimal

from django.test import tag

from apps.accounts.selectors import shop_today
from apps.catalog.models import CustomerGroup, GroupPrice
from apps.customers.models import Customer
from apps.promotions.tests.integration.test_promotions_api import COUPONS, PromotionApiTestCase
from apps.sales.tests.integration.test_returns_api import ReturnTestCase
from apps.sales.tests.integration.test_sales_api import SALES
from apps.sales.tests.integration.test_sales_list_api import MixedBillTestCase

D = Decimal
BOGO = {"promo_type": "bogo", "config": {"buy_qty": 1, "free_qty": 1}}


class ReviewTestCase(PromotionApiTestCase, MixedBillTestCase):
    def priced(self, lines, **extra):
        response = self.till.post(f"{SALES}/preview", {"lines": lines, **extra}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def offer_off(self, lines, **extra) -> list[str]:
        return [line["discount_amount"] for line in self.priced(lines, **extra)["lines"]]

    def sell_at_preview(self, lines, **extra):
        total = self.priced(lines, **extra)["grand_total"]
        sold = self.sell(lines=lines, payments=[self.cash_pay(total)], **extra)
        self.assertEqual(sold.status_code, 201, sold.data)
        return sold.data

    def stock_matches_sales(self) -> bool:
        today = str(shop_today(self.shop_a.id))
        report = self.owner.get(
            "/api/v1/reports/sales", {"group_by": "day", "date_from": today, "date_to": today}
        ).data
        return report["checks"]["stock_matches_sales"]


@tag("integration")
class PricingReviewTests(ReviewTestCase):
    def test_a_box_counts_as_its_pieces(self) -> None:
        self.promo(name="Tea 1+1", **BOGO)
        box = self.line("1", unit_id=str(self.box.id))  # 12 pieces at 540
        self.assertEqual(self.offer_off([box]), ["270.00"])  # 6 pieces free
        self.promo(name="5 off", promo_type="fixed", config={"amount": "5"}, priority=0)
        self.assertEqual(self.offer_off([box]), ["60.00"])  # 5 a piece, before the 1+1

    def test_a_weighed_item_counts_whole_base_units(self) -> None:
        self.promo(name="Rice 1+1", targets=[{"variant_id": self.rice}], **BOGO)
        rice = {"variant_id": self.rice, "unit_id": str(self.kg.id)}
        self.assertEqual(self.offer_off([{**rice, "quantity": "2.5"}]), ["80.00"])  # 2 whole kg
        self.assertEqual(self.offer_off([{**rice, "quantity": "0.75"}]), ["0.00"])

    def test_offers_apply_on_the_price_the_bill_charges(self) -> None:
        self.promo()  # tea 10%
        wholesale = CustomerGroup.objects.create(shop_id=self.shop_a.id, name="Wholesale")
        GroupPrice.objects.create(
            shop_id=self.shop_a.id, customer_group=wholesale, variant_id=self.tea, price=D("40")
        )
        buyer = Customer.objects.create(
            shop_id=self.shop_a.id, name="Karim", phone="01711000009", customer_group=wholesale
        )
        self.assertEqual(self.offer_off([self.line()], customer_id=str(buyer.id)), ["8.00"])
        self.assertEqual(self.offer_off([self.line(unit_price="45.00")]), ["9.00"])  # override

    def test_a_combo_takes_an_offer_and_still_moves_its_parts(self) -> None:
        self.promo(name="Pack 10%", targets=[{"variant_id": self.pack}])
        pack = {"variant_id": self.pack, "unit_id": str(self.pcs.id), "quantity": "1"}
        before = self.on(self.tea)
        sold = self.sell_at_preview([pack])
        self.assertEqual(sold["lines"][0]["discount_amount"], "9.50")
        self.assertEqual(self.on(self.tea), before - 2)
        self.assertTrue(self.stock_matches_sales())


@tag("integration")
class StockReviewTests(ReviewTestCase):
    def test_free_units_leave_stock_and_reconcile(self) -> None:
        self.promo(name="Tea 1+1", **BOGO)
        before = self.on(self.tea)
        sold = self.sell_at_preview([self.line()])
        self.assertEqual(
            (sold["lines"][0]["discount_amount"], sold["discount_total"]), ("50.00", "50.00")
        )
        self.assertEqual(self.on(self.tea), before - 2)  # the free cup leaves the shelf too
        self.assertTrue(self.stock_matches_sales())
        voided = self.till.post(f"{SALES}/{sold['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(voided.status_code, 200, voided.data)
        self.assertEqual(self.on(self.tea), before)
        self.assertTrue(self.stock_matches_sales())


@tag("integration")
class CouponQuantityTests(ReviewTestCase):
    def test_validate_refuses_what_a_sale_refuses(self) -> None:
        self.coupon_promo()

        def validate(line):
            body = {"code": "EID-10", "lines": [line]}
            return self.till.post(f"{COUPONS}/validate", body, format="json")

        self.assertEqual(self.error_code(validate(self.line("0.5"))), "VALIDATION_ERROR")
        rice = {"variant_id": self.rice, "unit_id": str(self.kg.id), "quantity": "2.5"}
        ok = validate(rice)
        self.assertEqual((ok.status_code, ok.data["valid"]), (200, True), ok.data)


@tag("integration")
class ReturnReviewTests(ReturnTestCase, PromotionApiTestCase):
    def test_a_return_refunds_the_line_share_offer_included(self) -> None:
        self.promo(name="Tea 1+1", **BOGO)
        sold = self.sell(payments=[self.cash_pay("58.00")])
        self.assertEqual((sold.status_code, sold.data["grand_total"]), (201, "58.00"), sold.data)
        back = self.give_back(sold.data, [(0, "1")])
        self.assertEqual(back.status_code, 201, back.data)
        # half the line after the offer (D-103): the kept cup stays at half price
        self.assertEqual(back.data["refund_total"], "28.75")
