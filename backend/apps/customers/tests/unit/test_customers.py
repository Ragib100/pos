"""Customer balances, loyalty points and gift cards (B2-08; rule 5, D-039, D-050, D-054)."""

from datetime import date, timedelta
from decimal import Decimal

from django.db import DatabaseError, transaction
from django.test import SimpleTestCase, tag

from apps.accounts.models import Shop, User
from apps.accounts.selectors import shop_today
from apps.core.testing import TenantTestCase
from apps.customers import selectors, services
from apps.customers.models import Customer, CustomerLedger, GiftCard

D = Decimal
DUE = CustomerLedger.BalanceType.DUE
CREDIT = CustomerLedger.BalanceType.STORE_CREDIT


@tag("unit")
class PureTests(SimpleTestCase):
    def test_phone_normalized(self) -> None:
        self.assertEqual(services.normalize_phone(" 01711-000 000 "), "01711000000")
        self.assertEqual(services.normalize_phone("+880 1711 000000"), "+8801711000000")

    def test_oldest_unpaid_pays_oldest_first(self) -> None:
        d1, d2, d3 = date(2026, 1, 1), date(2026, 2, 1), date(2026, 3, 1)
        entries = [(D("100"), d1), (D("50"), d2), (D("30"), d3)]
        self.assertEqual(selectors.oldest_unpaid(entries, D("30")), d3)
        self.assertEqual(selectors.oldest_unpaid(entries, D("60")), d2)
        self.assertEqual(selectors.oldest_unpaid(entries, D("180")), d1)
        self.assertIsNone(selectors.oldest_unpaid([], D("10")))


class CustomerTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        self.user = User.objects.create_user("01711111111", "x", full_name="Owner")
        self.who = services.Who(self.user.id, self.shop_a.id)
        self.rahim = services.create_customer(self.who, {"name": "Rahim", "phone": "01711-000000"})

    def loyalty(self, on: bool = True, per: str = "100.00") -> None:
        Shop.objects.filter(id=self.shop_a.id).update(
            enabled_modules={"loyalty": on},
            settings={"loyalty_rule": {"points_per_amount": per, "point_value": "1.00"}},
        )

    def fresh(self) -> Customer:
        return Customer.objects.get(id=self.rahim.id)


@tag("unit")
class BalanceTests(CustomerTestCase):
    def test_due_and_store_credit_follow_the_ledger(self) -> None:
        services.post_balance(self.who, self.rahim.id, DUE, "credit_sale", D("150"))
        entry = services.post_balance(self.who, self.rahim.id, DUE, "due_payment", D("-50"))
        services.post_balance(self.who, self.rahim.id, CREDIT, "return_credit", D("20"))
        self.assertEqual(entry.balance_after, D("100"))
        c = self.fresh()
        self.assertEqual((c.due_balance, c.store_credit_balance), (D("100"), D("20")))
        self.assertEqual(selectors.ledger_mismatches(), [])

    def test_a_balance_never_goes_below_zero(self) -> None:
        with self.assertRaises(services.InvalidInput):
            services.post_balance(self.who, self.rahim.id, DUE, "due_payment", D("-1"))
        with self.assertRaises(services.InvalidInput):
            services.post_balance(self.who, self.rahim.id, CREDIT, "store_credit_used", D("-1"))

    def test_the_ledger_is_append_only(self) -> None:
        entry = services.post_balance(self.who, self.rahim.id, DUE, "credit_sale", D("10"))
        for change in (
            lambda: CustomerLedger.objects.filter(id=entry.id).update(amount=D("1")),
            lambda: CustomerLedger.objects.filter(id=entry.id).delete(),
        ):
            with self.assertRaises(DatabaseError), transaction.atomic():
                change()

    def test_unique_phone_per_shop(self) -> None:
        with self.assertRaises(services.InvalidInput):
            services.create_customer(self.who, {"name": "Copy", "phone": "01711000000"})
        self.use_shops(self.shop_b)
        other = services.create_customer(
            services.Who(self.user.id, self.shop_b.id), {"name": "B", "phone": "01711000000"}
        )
        self.assertEqual(other.phone, "01711000000")


@tag("unit")
class LoyaltyTests(CustomerTestCase):
    def test_points_round_down_and_need_the_module(self) -> None:
        self.loyalty(on=False)
        self.assertEqual(services.points_for(self.shop_a.id, D("990")), 0)
        self.loyalty()
        self.assertEqual(services.points_for(self.shop_a.id, D("299.99")), 2)
        self.loyalty(per="50.00")
        self.assertEqual(services.points_for(self.shop_a.id, D("100")), 2)

    def test_earn_reverse_and_adjust(self) -> None:
        self.loyalty()
        self.assertEqual(services.earn_for_sale(self.who, self.rahim.id, None, D("350")), 3)  # type: ignore[arg-type]
        self.assertEqual(services.adjust_points(self.who, self.fresh(), -2, "Gift"), 1)
        with self.assertRaises(services.InvalidInput):
            services.adjust_points(self.who, self.fresh(), -5, "Too many")
        self.assertEqual(selectors.ledger_mismatches(), [])


@tag("unit")
class GiftCardTests(CustomerTestCase):
    def test_issue_redeem_use_up_and_refund(self) -> None:
        card = services.issue_gift_card(self.who, initial_value=D("500"))
        self.assertEqual((len(card.code), card.code.isdigit()), (16, True))
        sale = None
        services.redeem_gift_card(self.who, card.code, D("200"), sale)  # type: ignore[arg-type]
        with self.assertRaises(services.InvalidInput):
            services.redeem_gift_card(self.who, card.code, D("301"), sale)  # type: ignore[arg-type]
        used = services.redeem_gift_card(self.who, card.code, D("300"), sale)  # type: ignore[arg-type]
        self.assertEqual((used.balance, used.status), (D("0"), "used"))
        back = services.refund_gift_card(self.who, card.id, D("100"), sale)  # type: ignore[arg-type]
        self.assertEqual((back.balance, back.status), (D("100"), "active"))
        self.assertEqual(
            [t.balance_after for t in card.transactions.order_by("created_at", "id")],
            [D("500"), D("300"), D("0"), D("100")],
        )

    def test_expired_and_cancelled_cards_cannot_be_used(self) -> None:
        card = services.issue_gift_card(self.who, initial_value=D("50"), code="eid-2026")
        self.assertEqual(card.code, "EID-2026")
        GiftCard.objects.filter(id=card.id).update(
            expires_at=shop_today(self.shop_a.id) - timedelta(days=1)
        )
        with self.assertRaises(services.InvalidInput):
            services.redeem_gift_card(self.who, "eid-2026", D("10"), None)  # type: ignore[arg-type]
        services.update_gift_card(self.who, card, {"status": "cancelled"})
        with self.assertRaises(services.Conflict):
            services.update_gift_card(self.who, card, {"expires_at": None})

    def test_duplicate_code(self) -> None:
        services.issue_gift_card(self.who, initial_value=D("50"), code="X1")
        with self.assertRaises(services.InvalidInput):
            services.issue_gift_card(self.who, initial_value=D("50"), code="x1")


@tag("unit")
class AnonymizeTests(CustomerTestCase):
    def test_refused_while_money_is_owed(self) -> None:
        services.post_balance(self.who, self.rahim.id, DUE, "credit_sale", D("10"))
        with self.assertRaises(services.Conflict):
            services.anonymize_customer(self.who, self.fresh(), "Asked")

    def test_clears_personal_data_and_keeps_history(self) -> None:
        services.update_customer(
            self.who, self.fresh(), {"email": "r@example.com", "birthday": date(1990, 1, 1)}
        )
        services.anonymize_customer(self.who, self.fresh(), "Customer asked")
        c = self.fresh()
        self.assertEqual(
            (c.name, c.phone, c.email, c.birthday, c.status),
            ("Deleted customer", "", "", None, "deleted"),
        )
        with self.assertRaises(services.Conflict):
            services.update_customer(self.who, c, {"name": "Back"})
        # the phone is free for a new customer
        services.create_customer(self.who, {"name": "New", "phone": "01711000000"})

    def test_another_shop_sees_no_customers(self) -> None:
        self.use_shops(self.shop_b)
        self.assertOnlyShops("customers")


@tag("unit")
class OverdueAlertTests(CustomerTestCase):
    def setUp(self) -> None:
        super().setUp()
        from apps.accounts.models import Membership, Role

        role = Role.objects.create(shop_id=self.shop_a.id, name="Owner", is_owner=True)
        Membership.objects.create(shop_id=self.shop_a.id, user=self.user, role=role)
        services.post_balance(self.who, self.rahim.id, DUE, "credit_sale", D("250"))

    def test_alert_once_a_week_after_the_set_days(self) -> None:
        from unittest.mock import patch

        from apps.accounts.models import Notification
        from apps.customers.tasks import alert_overdue_dues

        today = shop_today(self.shop_a.id)
        self.assertEqual(alert_overdue_dues(self.shop_a.id), 0)  # owed today: not overdue
        with patch("apps.customers.tasks.shop_today", return_value=today + timedelta(days=31)):
            self.assertEqual(alert_overdue_dues(self.shop_a.id), 1)
            self.assertEqual(alert_overdue_dues(self.shop_a.id), 0)  # not again this week
        alert = Notification.objects.get()
        self.assertEqual(
            (alert.notification_type, alert.entity_id, alert.user_id),
            ("due_overdue", self.rahim.id, self.user.id),
        )
        self.assertIn("250", alert.title)


@tag("unit")
class SalePaymentTests(CustomerTestCase):
    """The ledger side of credit, store credit and points payments (B1-08)."""

    def test_credit_within_the_limit_adds_to_the_due(self) -> None:
        Customer.objects.filter(id=self.rahim.id).update(credit_limit=D("200"))
        calls: list[tuple[Decimal, Decimal]] = []
        services.charge_credit(self.who, self.rahim.id, None, D("150"), lambda *a: calls.append(a))
        self.assertEqual((self.fresh().due_balance, calls), (D("150"), []))

    def test_credit_over_the_limit_asks_the_caller(self) -> None:
        Customer.objects.filter(id=self.rahim.id).update(credit_limit=D("100"))
        services.post_balance(self.who, self.rahim.id, DUE, "credit_sale", D("60"))
        calls: list[tuple[Decimal, Decimal]] = []
        services.charge_credit(self.who, self.rahim.id, None, D("50"), lambda *a: calls.append(a))
        self.assertEqual(calls, [(D("100"), D("60"))])  # limit and due before the sale
        self.assertEqual(self.fresh().due_balance, D("110"))

        def refuse(limit: Decimal, due: Decimal) -> None:
            raise RuntimeError("over")

        with self.assertRaises(RuntimeError), transaction.atomic():
            services.charge_credit(self.who, self.rahim.id, None, D("1"), refuse)
        self.assertEqual(self.fresh().due_balance, D("110"))

    def test_store_credit_cannot_go_below_zero(self) -> None:
        services.post_balance(self.who, self.rahim.id, CREDIT, "return_credit", D("30"))
        services.spend_store_credit(self.who, self.rahim.id, None, D("20"))
        with self.assertRaises(services.InvalidInput) as raised:
            services.spend_store_credit(self.who, self.rahim.id, None, D("11"))
        self.assertEqual(raised.exception.field, "amount")
        self.assertEqual(self.fresh().store_credit_balance, D("10"))

    def test_points_pay_at_their_value(self) -> None:
        self.loyalty()
        services.post_points(self.who, self.rahim.id, "adjust", 50)
        self.assertEqual(services.points_value(self.shop_a.id, 20), D("20.00"))
        with self.assertRaises(services.InvalidInput) as raised:
            services.redeem_points(self.who, self.rahim.id, None, 20, D("25.00"))
        self.assertEqual(raised.exception.field, "amount")
        services.redeem_points(self.who, self.rahim.id, None, 20, D("20.00"))
        self.assertEqual(self.fresh().loyalty_points, 30)
        with self.assertRaises(services.InvalidInput):
            services.redeem_points(self.who, self.rahim.id, None, 31, D("31.00"))

    def test_no_points_payment_without_the_module(self) -> None:
        self.loyalty(on=False)
        with self.assertRaises(services.InvalidInput) as raised:
            services.redeem_points(self.who, self.rahim.id, None, 1, D("1.00"))
        self.assertEqual(raised.exception.field, "points")
