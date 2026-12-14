"""Credit, store credit, gift card and loyalty payments, and due collections at the counter
(B1-08; FR-P-05, FR-P-06; D-038, D-039, D-042, D-050). M8 exit criteria: a customer's balance
equals the sum of their ledger; a credit sale over the limit needs approval; points earn and
redeem correctly; a due payment reduces the balance and appears in the shift's cash."""

from decimal import Decimal
from uuid import uuid4

from django.test import tag

from apps.accounts.models import Permission, Register, RolePermission, Shift, Shop
from apps.audit.models import AuditLog
from apps.customers import selectors as customer_selectors
from apps.customers import services as customer_services
from apps.customers.models import Customer, CustomerLedger, GiftCard
from apps.sales.models import PaymentMethod, Sale
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

D = Decimal


class CustomerPaymentTestCase(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.rahim = Customer.objects.create(
            shop_id=self.shop_a.id, name="Rahim", phone="01711000000", credit_limit=D("500.00")
        )
        Shop.objects.filter(id=self.shop_a.id).update(
            enabled_modules={"credit_sales": True, "loyalty": True}
        )
        self.who = customer_services.Who(self.alice.id, self.shop_a.id, self.a1.id)

    def method(self, code: str) -> str:
        return str(PaymentMethod.objects.get(shop_id=self.shop_a.id, code=code).id)

    def pay(self, code: str, amount: str, **extra):
        return {"payment_method_id": self.method(code), "amount": amount, **extra}

    def sell_to_rahim(self, payments, client=None, **extra):
        return self.sell(client, customer_id=str(self.rahim.id), payments=payments, **extra)

    def customer(self) -> Customer:
        return Customer.objects.get(id=self.rahim.id)

    def field_errors(self, response) -> list[str]:
        return list(response.data["error"]["details"])

    def assertLedgersAgree(self) -> None:
        self.assertEqual(customer_selectors.ledger_mismatches(), [])


@tag("integration")
class CreditSaleTests(CustomerPaymentTestCase):
    def test_credit_sale_adds_to_the_due(self) -> None:
        sale = self.sell_to_rahim([self.pay("cash", "15.00"), self.pay("credit", "100.00")])
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(
            (sale.data["paid_total"], sale.data["due_amount"], sale.data["grand_total"]),
            ("15.00", "100.00", "115.00"),
        )
        self.assertEqual(sorted(p["method"] for p in sale.data["payments"]), ["cash", "credit"])
        self.assertEqual(self.customer().due_balance, D("100.00"))
        (entry,) = CustomerLedger.objects.filter(sale_id=sale.data["id"])
        self.assertEqual(
            (entry.balance_type, entry.entry_type, entry.amount), ("due", "credit_sale", D("100"))
        )
        self.assertEqual(self.customer().loyalty_points, 1)  # credit earns points (D-050)
        self.assertLedgersAgree()
        summary = self.summary(self.till, sale.data["shift_id"])
        self.assertIn({"method": "credit", "amount": "100.00"}, summary["by_payment_method"])
        close = self.till.post(
            f"/api/v1/shifts/{sale.data['shift_id']}/close",
            {"counted_cash": "515.00"},
            format="json",
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "515.00")  # credit is not cash

    def test_credit_needs_the_module(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(enabled_modules={})
        refused = self.sell_to_rahim([self.pay("credit", "115.00")])
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")
        self.assertEqual(self.field_errors(refused), ["payments[0].payment_method_id"])
        self.assertEqual(Sale.objects.filter(status="completed").count(), 0)

    def test_owner_over_the_limit_is_audited(self) -> None:
        Customer.objects.filter(id=self.rahim.id).update(credit_limit=D("100.00"))
        sale = self.sell_to_rahim([self.pay("credit", "115.00")])
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(self.customer().due_balance, D("115.00"))
        self.assertTrue(AuditLog.objects.filter(action="sale.credit_over_limit").exists())

    def test_held_bill_completed_on_credit(self) -> None:
        held = self.sell(status="held", customer_id=str(self.rahim.id)).data
        done = self.till.post(
            f"{SALES}/{held['id']}/complete",
            {"payments": [self.pay("credit", "115.00")]},
            format="json",
        )
        self.assertEqual(done.status_code, 200, done.data)
        self.assertEqual((done.data["status"], done.data["due_amount"]), ("completed", "115.00"))
        self.assertEqual(self.customer().due_balance, D("115.00"))

    def test_customer_fields_on_the_wrong_method(self) -> None:
        wrong = self.sell_to_rahim([self.cash_pay("115.00") | {"gift_card_code": "X"}])
        self.assertEqual(self.field_errors(wrong), ["payments[0].gift_card_code"])
        wrong = self.sell_to_rahim([self.cash_pay("115.00") | {"points": 5}])
        self.assertEqual(self.field_errors(wrong), ["payments[0].points"])

    def test_store_credit_and_points_methods_need_no_reference(self) -> None:
        response = self.owner.patch(
            f"/api/v1/payment-methods/{self.method('credit')}",
            {"requires_reference": True},
            format="json",
        )
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")


@tag("integration")
class CreditApprovalTests(CustomerPaymentTestCase):
    def setUp(self) -> None:
        super().setUp()
        Customer.objects.filter(id=self.rahim.id).update(credit_limit=D("100.00"))
        r2 = Register.objects.create(
            shop_id=self.shop_a.id, branch=self.a2, code="R2", name="C2", device_token_hash="2" * 64
        )
        for code in ("shift.use", "sale.create"):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        self.bob_till = self.at_register("01700000002", self.bob_a, self.a2, r2)
        self.open_shift(self.bob_till)

    def test_over_the_limit_needs_a_managers_approval(self) -> None:
        pay = [self.pay("credit", "115.00")]
        refused = self.sell_to_rahim(pay, client=self.bob_till)
        self.assertEqual(self.error_code(refused), "CREDIT_LIMIT_EXCEEDED")
        self.assertEqual(
            refused.data["error"]["details"],
            {"credit_limit": "100.00", "due_balance": "0.00", "amount": "115.00"},
        )
        self.assertEqual(self.customer().due_balance, D("0.00"))
        wrong = self.sell_to_rahim(
            pay, client=self.bob_till, approval_id=self.approval("credit_limit", self.bob, uuid4())
        )
        self.assertEqual(self.error_code(wrong), "APPROVAL_REQUIRED")  # for another customer
        approved = self.sell_to_rahim(
            pay,
            client=self.bob_till,
            approval_id=self.approval("credit_limit", self.bob, self.rahim.id),
        )
        self.assertEqual(approved.status_code, 201, approved.data)
        self.assertEqual(self.customer().due_balance, D("115.00"))
        self.assertLedgersAgree()

    def test_within_the_limit_needs_none(self) -> None:
        sale = self.sell_to_rahim(
            [self.cash_pay("15.00"), self.pay("credit", "100.00")], client=self.bob_till
        )
        self.assertEqual(sale.status_code, 201, sale.data)

    def test_held_bill_completed_with_the_approval(self) -> None:
        held = self.sell(self.bob_till, status="held", customer_id=str(self.rahim.id)).data
        url = f"{SALES}/{held['id']}/complete"
        body = {"payments": [self.pay("credit", "115.00")]}
        refused = self.bob_till.post(url, body, format="json")
        self.assertEqual(self.error_code(refused), "CREDIT_LIMIT_EXCEEDED")
        approval = self.approval("credit_limit", self.bob, self.rahim.id)
        done = self.bob_till.post(url, {**body, "approval_id": approval}, format="json")
        self.assertEqual(done.status_code, 200, done.data)


@tag("integration")
class StoreCreditGiftCardLoyaltyTests(CustomerPaymentTestCase):
    def test_store_credit(self) -> None:
        customer_services.post_balance(
            self.who, self.rahim.id, "store_credit", "return_credit", D("200.00")
        )
        sale = self.sell_to_rahim([self.pay("store_credit", "115.00")])
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(sale.data["paid_total"], "115.00")
        self.assertEqual(self.customer().store_credit_balance, D("85.00"))
        self.assertEqual(self.customer().loyalty_points, 0)  # store credit earns none (D-050)
        too_much = self.sell_to_rahim([self.pay("store_credit", "115.00")])
        self.assertEqual(self.field_errors(too_much), ["payments[0].amount"])
        self.assertLedgersAgree()

    def test_store_credit_needs_a_customer(self) -> None:
        refused = self.sell(payments=[self.pay("store_credit", "115.00")])
        self.assertEqual(self.field_errors(refused), ["payments[0].payment_method_id"])

    def test_gift_card(self) -> None:
        card = customer_services.issue_gift_card(self.who, initial_value=D("200.00"))
        sale = self.sell(payments=[self.pay("gift_card", "115.00", gift_card_code=card.code)])
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(GiftCard.objects.get(id=card.id).balance, D("85.00"))
        unknown = self.sell(payments=[self.pay("gift_card", "115.00", gift_card_code="NOPE")])
        self.assertEqual(self.field_errors(unknown), ["payments[0].gift_card_code"])
        no_code = self.sell(payments=[self.pay("gift_card", "115.00")])
        self.assertEqual(self.field_errors(no_code), ["payments[0].gift_card_code"])
        short = self.sell(payments=[self.pay("gift_card", "115.00", gift_card_code=card.code)])
        self.assertEqual(self.field_errors(short), ["payments[0].amount"])  # only 85 left

    def test_points_pay_part_of_the_bill(self) -> None:
        customer_services.post_points(self.who, self.rahim.id, "adjust", 200)
        sale = self.sell_to_rahim(
            [self.pay("loyalty", "15.00", points=15), self.cash_pay("100.00")]
        )
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(self.customer().loyalty_points, 186)  # 200 - 15 + 1 on the 100 cash
        worth = self.sell_to_rahim(
            [self.pay("loyalty", "20.00", points=15), self.cash_pay("95.00")]
        )
        self.assertEqual(self.field_errors(worth), ["payments[0].amount"])
        no_points = self.sell_to_rahim([self.pay("loyalty", "15.00"), self.cash_pay("100.00")])
        self.assertEqual(self.field_errors(no_points), ["payments[0].points"])
        self.assertEqual(self.customer().loyalty_points, 186)


@tag("integration")
class VoidAndFailedPaymentTests(CustomerPaymentTestCase):
    def test_void_gives_everything_back(self) -> None:
        customer_services.post_balance(
            self.who, self.rahim.id, "store_credit", "return_credit", D("30.00")
        )
        card = customer_services.issue_gift_card(self.who, initial_value=D("35.00"))
        sale = self.sell_to_rahim(
            [
                self.pay("credit", "50.00"),
                self.pay("store_credit", "30.00"),
                self.pay("gift_card", "35.00", gift_card_code=card.code),
            ]
        ).data
        void = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(void.status_code, 200, void.data)
        c = self.customer()
        self.assertEqual((c.due_balance, c.store_credit_balance), (D("0.00"), D("30.00")))
        card = GiftCard.objects.get(id=card.id)
        self.assertEqual((card.balance, card.status), (D("35.00"), "active"))
        self.assertLedgersAgree()
        summary = self.summary(self.till, sale["shift_id"])
        self.assertEqual(  # every method nets to zero
            {m["amount"] for m in summary["by_payment_method"]}, {"0.00"}
        )

    def test_no_void_after_part_of_the_credit_is_paid(self) -> None:
        sale = self.sell_to_rahim([self.pay("credit", "115.00")]).data
        customer_services.post_balance(self.who, self.rahim.id, "due", "due_payment", D("-20"))
        void = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(self.error_code(void), "SALE_NOT_VOIDABLE")
        self.assertEqual(self.customer().due_balance, D("95.00"))

    def test_failed_payment_becomes_the_customers_due(self) -> None:
        pay = {"payment_method_id": self.card, "amount": "115.00", "transaction_ref": "T1"}
        sale = self.sell_to_rahim([pay | {"confirmed": True}]).data
        payment_id = sale["payments"][0]["id"]
        failed = self.till.patch(
            f"/api/v1/payments/{payment_id}",
            {
                "verification_status": "failed",
                "reason": "Fake slip",
                "approval_id": self.approval("payment_failed", self.alice, payment_id),
            },
            format="json",
        )
        self.assertEqual(failed.status_code, 200, failed.data)
        self.assertEqual(self.customer().due_balance, D("115.00"))
        (entry,) = CustomerLedger.objects.filter(entry_type="failed_payment")
        self.assertEqual(str(entry.sale_id), sale["id"])
        summary = self.summary(self.till, sale["shift_id"])
        self.assertEqual(summary["failed_payments"], "115.00")  # still on the Z-report
        self.assertLedgersAgree()


@tag("integration")
class DueCollectionTests(CustomerPaymentTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.sell_to_rahim([self.pay("credit", "115.00")])
        self.url = f"/api/v1/customers/{self.rahim.id}/due-collections"

    def collect(self, amount: str, code: str = "cash", key: str | None = None, client=None, **x):
        body = {
            "client_request_id": key or str(uuid4()),
            "amount": amount,
            "payment_method_id": self.method(code),
            **x,
        }
        return (client or self.till).post(self.url, body, format="json")

    def test_cash_collection_reduces_the_due_and_counts_in_the_drawer(self) -> None:
        first = self.collect("75.00", key="dc-1")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(
            (first.data["amount"], first.data["due_balance_after"]), ("75.00", "40.00")
        )
        again = self.collect("75.00", key="dc-1")
        self.assertEqual((again.status_code, again.data["id"]), (200, first.data["id"]))
        self.assertEqual(self.customer().due_balance, D("40.00"))
        (entry,) = CustomerLedger.objects.filter(entry_type="due_payment")
        self.assertEqual((entry.amount, str(entry.due_collection_id)), (D("-75"), first.data["id"]))
        self.assertLedgersAgree()
        shift = Shift.objects.get(user=self.alice, status="open")
        self.assertEqual(self.summary(self.till, shift.id)["due_collections"], "75.00")
        close = self.till.post(
            f"/api/v1/shifts/{shift.id}/close", {"counted_cash": "575.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "575.00")  # 500 + 75 due cash
        listed = self.till.get(self.url).data["results"]
        self.assertEqual([(d["amount"], d["method"]) for d in listed], [("75.00", "cash")])

    def test_mfs_collection_needs_the_transaction_id(self) -> None:
        missing = self.collect("50.00", "bkash")
        self.assertEqual(self.field_errors(missing), ["transaction_ref"])
        ok = self.collect("50.00", "bkash", transaction_ref="TX9")
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_refusals(self) -> None:
        self.assertEqual(self.field_errors(self.collect("115.01")), ["amount"])  # more than owed
        self.assertEqual(self.field_errors(self.collect("10.00", "credit")), ["payment_method_id"])
        self.assertEqual(
            self.field_errors(self.collect("10.00", "store_credit")), ["payment_method_id"]
        )
        self.assertEqual(self.customer().due_balance, D("115.00"))

    def test_needs_a_shift_on_this_register(self) -> None:
        shift = Shift.objects.get(user=self.alice, status="open")
        self.till.post(
            f"/api/v1/shifts/{shift.id}/close", {"counted_cash": "500.00"}, format="json"
        )
        self.assertEqual(self.error_code(self.collect("10.00")), "SHIFT_REQUIRED")

    def test_another_shops_customer_is_not_found(self) -> None:
        self.use_shops(self.shop_b)
        karim = Customer.objects.create(shop_id=self.shop_b.id, name="Karim", phone="01811000000")
        response = self.till.post(
            f"/api/v1/customers/{karim.id}/due-collections",
            {"client_request_id": "x", "amount": "1.00", "payment_method_id": self.cash},
            format="json",
        )
        self.assertEqual(self.error_code(response), "NOT_FOUND")  # RLS hides shop B's rows
