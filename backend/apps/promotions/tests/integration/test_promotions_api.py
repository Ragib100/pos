"""Promotions, coupons and offers on sales (API.md 4.14 and 4.8, B1-11, D-052, D-104) through
APIClient as the app role, so RLS applies."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Permission, Register, RolePermission
from apps.catalog.models import Category
from apps.customers.models import Customer
from apps.promotions.models import Coupon, CouponRedemption, Promotion
from apps.sales.models import Sale, SalePromotion
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

D = Decimal
PROMOS = "/api/v1/promotions"
COUPONS = "/api/v1/coupons"


class PromotionApiTestCase(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.yesterday = (timezone.now() - timedelta(days=1)).isoformat()

    def promo(self, client=None, **extra):
        body = {
            "name": "Tea week",
            "promo_type": "percent",
            "scope": "item",
            "config": {"percent": "10"},
            "starts_at": self.yesterday,
            "priority": 1,
            "targets": [{"variant_id": self.tea}],
            **extra,
        }
        return (client or self.owner).post(PROMOS, body, format="json")

    def coupon(self, promotion_id, code="eid-10", **extra):
        body = {"promotion_id": promotion_id, "code": code, **extra}
        return self.owner.post(COUPONS, body, format="json")

    def coupon_promo(self, code="EID-10", stackable=False, **extra):
        promo = self.promo(
            name="Eid",
            promo_type="fixed",
            scope="bill",
            config={"amount": "20"},
            targets=[],
            is_stackable=stackable,
        ).data
        made = self.coupon(promo["id"], code, **extra)
        self.assertEqual(made.status_code, 201, made.data)
        return made.data

    def preview(self, **extra):
        body = {"lines": [self.line()], **extra}
        return self.till.post(f"{SALES}/preview", body, format="json")

    def customer(self, phone="01711000000"):
        return Customer.objects.create(shop_id=self.shop_a.id, name="Rahim", phone=phone)


@tag("integration")
class PromotionTests(PromotionApiTestCase):
    def test_create_get_update_and_deactivate(self) -> None:
        made = self.promo(schedule={"weekdays": [5, 1]})
        self.assertEqual(made.status_code, 201, made.data)
        data = made.data
        self.assertEqual(
            (data["config"], data["schedule"], data["is_automatic"], data["status"]),
            ({"percent": "10.00"}, {"weekdays": [1, 5]}, True, "active"),
        )
        self.assertEqual(
            data["targets"], [{"variant_id": self.tea, "category_id": None, "branch_id": None}]
        )
        url = f"{PROMOS}/{data['id']}"
        changed = self.owner.patch(
            url, {"priority": 5, "config": {"percent": "12.5"}}, format="json"
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(
            (changed.data["priority"], changed.data["config"]), (5, {"percent": "12.50"})
        )
        self.assertEqual(len(changed.data["targets"]), 1)  # kept when not sent
        self.assertEqual(self.owner.delete(url).status_code, 204)
        self.assertEqual(self.owner.get(url).data["status"], "inactive")

    def test_wrong_offers_are_refused(self) -> None:
        for extra in (
            {"config": {"percent": "120"}},
            {"config": {"amount": "5"}},
            {"targets": []},
            {"targets": [{"category_id": str(uuid4())}]},
            {"scope": "bill", "targets": [{"variant_id": self.tea}]},
            {
                "promo_type": "bogo",
                "scope": "bill",
                "config": {"buy_qty": 1, "free_qty": 1},
                "targets": [],
            },
            {"ends_at": self.yesterday},
            {"schedule": {"from_time": "25:00", "to_time": "10:00"}},
        ):
            with self.subTest(extra=extra):
                self.assertEqual(self.error_code(self.promo(**extra)), "VALIDATION_ERROR")

    def test_targets_of_another_shop_are_refused(self) -> None:
        self.use_shops(self.shop_b)
        other = Category.objects.create(shop_id=self.shop_b.id, name="B")
        self.use_shops(self.shop_a, self.shop_b)
        response = self.promo(scope="category", targets=[{"category_id": str(other.id)}])
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")

    def test_list_filters(self) -> None:
        self.promo()
        later = (timezone.now() + timedelta(days=10)).isoformat()
        self.promo(name="Next month", starts_at=later)
        stopped = self.promo(name="Old").data
        self.owner.delete(f"{PROMOS}/{stopped['id']}")
        names = lambda q: sorted(p["name"] for p in self.owner.get(PROMOS, q).data["results"])  # noqa: E731
        self.assertEqual(names({}), ["Next month", "Old", "Tea week"])
        self.assertEqual(names({"status": "inactive"}), ["Old"])
        self.assertEqual(names({"q": "tea"}), ["Tea week"])
        today = timezone.localdate().isoformat()
        self.assertEqual(names({"active_on": today}), ["Tea week"])

    def test_permissions_and_other_shops(self) -> None:
        nobody = self.cashier()
        self.assertEqual(self.promo(client=nobody).status_code, 403)
        self.assertEqual(nobody.get(PROMOS).status_code, 403)
        self.use_shops(self.shop_b)
        other = Promotion.objects.create(
            shop_id=self.shop_b.id,
            name="B",
            promo_type="percent",
            scope="bill",
            config={"percent": "5.00"},
            starts_at=timezone.now(),
        )
        self.use_shops(self.shop_a, self.shop_b)
        self.assertEqual(self.error_code(self.owner.get(f"{PROMOS}/{other.id}")), "NOT_FOUND")
        self.assertEqual(self.owner.get(PROMOS).data["results"], [])

    def test_active_lists_automatic_offers_here_and_now(self) -> None:
        self.promo()
        self.promo(
            name="Other branch", targets=[{"variant_id": self.tea, "branch_id": str(self.a2.id)}]
        )
        self.coupon_promo()
        later = (timezone.now() + timedelta(days=1)).isoformat()
        self.promo(name="Tomorrow", starts_at=later)
        listed = self.till.get(f"{PROMOS}/active")
        self.assertEqual(listed.status_code, 200, listed.data)
        self.assertEqual([p["name"] for p in listed.data], ["Tea week"])
        self.assertEqual(
            [
                p["name"]
                for p in self.owner.get(f"{PROMOS}/active", {"branch_id": str(self.a2.id)}).data
            ],
            ["Tea week", "Other branch"],
        )


@tag("integration")
class CouponTests(PromotionApiTestCase):
    def test_create_list_and_codes(self) -> None:
        coupon = self.coupon_promo(code="eid-10", usage_limit=3)
        self.assertEqual((coupon["code"], coupon["used_count"]), ("EID-10", 0))
        promo_id = coupon["promotion"]["id"]
        self.assertEqual(self.error_code(self.coupon(promo_id, "EID-10")), "VALIDATION_ERROR")
        self.assertEqual(self.error_code(self.coupon(promo_id, "no spaces")), "VALIDATION_ERROR")
        self.assertEqual(self.error_code(self.coupon(str(uuid4()), "NEW")), "VALIDATION_ERROR")
        self.coupon(promo_id, "NEW-1")
        codes = lambda q: sorted(c["code"] for c in self.owner.get(COUPONS, q).data["results"])  # noqa: E731
        self.assertEqual(codes({"q": "new"}), ["NEW-1"])
        self.assertEqual(codes({"promotion_id": promo_id}), ["EID-10", "NEW-1"])
        # the offer is now coupon-only, so the counter does not show it
        self.assertEqual(self.till.get(f"{PROMOS}/active").data, [])
        self.assertFalse(self.owner.get(f"{PROMOS}/{promo_id}").data["is_automatic"])

    def test_validate(self) -> None:
        coupon = self.coupon_promo()
        ok = self.till.post(
            f"{COUPONS}/validate", {"code": "eid-10", "lines": [self.line()]}, format="json"
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(
            (
                ok.data["valid"],
                ok.data["promotion"]["name"],
                ok.data["estimated_discount"],
                ok.data["reason_code"],
            ),
            (True, "Eid", "20.00", None),
        )

        def reason(body):
            return self.till.post(f"{COUPONS}/validate", body, format="json").data["reason_code"]

        self.assertEqual(reason({"code": "NOPE"}), "NOT_FOUND")
        Coupon.objects.filter(id=coupon["id"]).update(expires_at=timezone.now())
        self.assertEqual(reason({"code": "EID-10"}), "EXPIRED")
        Coupon.objects.filter(id=coupon["id"]).update(expires_at=None, per_customer_limit=1)
        self.assertEqual(reason({"code": "EID-10"}), "CUSTOMER_REQUIRED")
        Coupon.objects.filter(id=coupon["id"]).update(status="inactive")
        self.assertEqual(reason({"code": "EID-10"}), "INACTIVE")
        Coupon.objects.filter(id=coupon["id"]).update(status="active", per_customer_limit=None)
        bad = self.till.post(
            f"{COUPONS}/validate",
            {"code": "EID-10", "lines": [self.line(variant_id=str(uuid4()))]},
            format="json",
        )
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")

    def test_an_item_coupon_on_other_items_does_not_apply(self) -> None:
        promo = self.promo(name="Coffee", targets=[{"variant_id": self.tea}]).data
        self.coupon(promo["id"], "TEA-5")
        coffee = self.product(name="Coffee", variants=[{"sku": "C-1", "sale_price": "80.00"}])
        line = self.line(variant_id=coffee.data["variants"][0]["id"])
        out = self.till.post(
            f"{COUPONS}/validate", {"code": "TEA-5", "lines": [line]}, format="json"
        )
        self.assertEqual((out.data["valid"], out.data["reason_code"]), (False, "NOT_APPLICABLE"))


@tag("integration")
class SaleOfferTests(PromotionApiTestCase):
    def test_preview_shows_the_offers(self) -> None:
        self.promo()
        self.promo(
            name="Big bill",
            promo_type="min_purchase",
            scope="bill",
            priority=2,
            is_stackable=True,
            config={"min_amount": "50", "amount": "9"},
            targets=[],
        )
        response = self.preview()
        self.assertEqual(response.status_code, 200, response.data)
        # tea 2 x 50: 10% item offer, non-stackable, so the bill offer skips the line
        (only,) = response.data["lines"]
        self.assertEqual(only["discount_amount"], "10.00")
        self.assertEqual([p["name"] for p in only["promotions"]], ["Tea week"])
        self.assertEqual(
            [(p["name"], p["discount_amount"]) for p in response.data["promotions"]],
            [("Tea week", "10.00")],
        )
        self.assertEqual(
            (response.data["tax_total"], response.data["grand_total"]), ("14.00", "104.00")
        )

    def test_a_completed_sale_keeps_its_offers_and_redeems_the_coupon(self) -> None:
        self.promo(is_stackable=True)
        coupon = self.coupon_promo(usage_limit=1, stackable=True)
        buyer = self.customer()
        sold = self.sell(
            coupon_code="eid-10", customer_id=str(buyer.id), payments=[self.cash_pay("81.00")]
        )
        self.assertEqual(sold.status_code, 201, sold.data)
        # 100 - 10 (offer) - 20 (coupon) = 70; VAT 10.50 rounds to 11 (D-026)
        self.assertEqual(sold.data["grand_total"], "81.00")
        sale = self.till.get(f"{SALES}/{sold.data['id']}").data
        self.assertEqual(sale["coupon_code"], "EID-10")
        self.assertEqual(
            sorted((p["name"], p["discount_amount"]) for p in sale["promotions"]),
            [("Eid", "20.00"), ("Tea week", "10.00")],
        )
        self.assertEqual(SalePromotion.objects.filter(sale_id=sale["id"]).count(), 2)
        self.assertEqual(Coupon.objects.get(id=coupon["id"]).used_count, 1)
        redemption = CouponRedemption.objects.get()
        self.assertEqual(redemption.customer_id, buyer.id)
        listed = self.owner.get(f"{COUPONS}/{coupon['id']}/redemptions")
        self.assertEqual(
            [(r["sale_id"], r["customer"]["name"]) for r in listed.data["results"]],
            [(sale["id"], "Rahim")],
        )
        again = self.sell(coupon_code="EID-10", payments=[self.cash_pay("92.00")])
        self.assertEqual(self.error_code(again), "COUPON_INVALID")
        self.assertEqual(again.data["error"]["details"]["reason_code"], "USED_UP")

    def test_a_held_sale_redeems_only_when_completed(self) -> None:
        coupon = self.coupon_promo()
        held = self.sell(status="held", coupon_code="EID-10")
        self.assertEqual(held.status_code, 201, held.data)
        self.assertEqual(Coupon.objects.get(id=coupon["id"]).used_count, 0)
        sale = Sale.objects.get(id=held.data["id"])
        self.assertEqual(sale.coupon_id, Coupon.objects.get().id)
        self.assertFalse(CouponRedemption.objects.exists())

    def test_coupon_errors_on_the_sale(self) -> None:
        self.assertEqual(
            self.preview(coupon_code="NOPE").data["error"]["details"]["reason_code"], "NOT_FOUND"
        )
        self.coupon_promo(per_customer_limit=1)
        response = self.preview(coupon_code="EID-10")
        self.assertEqual(response.data["error"]["details"]["reason_code"], "CUSTOMER_REQUIRED")

    def test_a_non_stackable_coupon_skips_lines_an_offer_took(self) -> None:
        self.promo(is_stackable=True)
        self.coupon_promo()
        response = self.preview(coupon_code="EID-10")
        self.assertEqual(response.data["error"]["details"]["reason_code"], "NOT_APPLICABLE")


@tag("integration")
class RoleLimitTests(PromotionApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.r2 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a2,
            code="R2",
            name="Counter 2",
            device_token_hash="2" * 64,
        )
        for code in ("shift.use", "sale.create", "sale.discount"):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        self.cashier_a.max_discount_percent = D("5")
        self.cashier_a.save()
        self.bob_till = self.at_register("01700000002", self.bob_a, self.a2, self.r2)
        self.open_shift(self.bob_till)

    def warnings(self, percent: str) -> list[str]:
        lines = [self.line(discount={"type": "percent", "value": percent})]
        response = self.bob_till.post(f"{SALES}/preview", {"lines": lines}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        return [w["code"] for w in response.data["warnings"]]

    def test_offers_do_not_count_against_the_role_limit(self) -> None:
        self.promo(config={"percent": "50"})
        self.assertNotIn("DISCOUNT_OVER_LIMIT", self.warnings("5"))  # 2.50 of the 50 left
        self.assertIn("DISCOUNT_OVER_LIMIT", self.warnings("6"))
