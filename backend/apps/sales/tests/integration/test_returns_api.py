"""Returns and exchanges (API.md 4.12, B1-09; FR-R-01, FR-R-02; D-026, D-032, D-039, D-050,
D-051, D-060, D-096, D-103) through APIClient as the app role, so RLS applies. M9 exit criteria:
a partial return refunds the right amount with VAT; damaged items do not go back to sellable
stock; returns past the window need approval; the refund shows in the shift's cash."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Permission, Register, RolePermission, Shop
from apps.accounts.selectors import shop_today
from apps.audit.models import AuditLog
from apps.customers import services as customer_services
from apps.customers.models import CustomerLedger, GiftCard, LoyaltyTransaction
from apps.inventory.models import StockAdjustment
from apps.inventory.selectors import ledger_mismatches
from apps.sales.models import Payment, Sale, SaleReturn
from apps.sales.tests.integration.test_customer_payments import CustomerPaymentTestCase
from apps.sales.tests.integration.test_sales_api import SALES

D = Decimal
RETURNS = "/api/v1/returns"


class ReturnTestCase(CustomerPaymentTestCase):
    def give_back(self, sale, lines, refund_type="cash_back", client=None, key=None, **extra):
        """POST a return; `lines` are (line index, quantity[, condition])."""
        items = sale["lines"]
        body = {
            "client_request_id": key or str(uuid4()),
            "sale_id": sale["id"],
            "refund_type": refund_type,
            "lines": [
                {
                    "sale_item_id": items[i]["id"],
                    "quantity": qty,
                    "item_condition": rest[0] if rest else "good",
                }
                for i, qty, *rest in lines
            ],
            **extra,
        }
        return (client or self.till).post(RETURNS, body, format="json")

    def status_of(self, sale) -> str:
        return Sale.objects.get(id=sale["id"]).status

    def bob_till(self, *codes: tuple[str, bool]):
        """Bob, a cashier at branch 2, with these (code, requires_approval) permissions."""
        r2 = Register.objects.create(
            shop_id=self.shop_a.id, branch=self.a2, code="R2", name="C2", device_token_hash="2" * 64
        )
        for code, approval in (("shift.use", False), ("sale.create", False), *codes):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
                requires_approval=approval,
            )
        bob = self.at_register("01700000002", self.bob_a, self.a2, r2)
        self.open_shift(bob)
        return bob

    def sell_long_ago(self, client=None, days=10):
        sale = self.sell(client).data
        Sale.objects.filter(id=sale["id"]).update(sold_at=timezone.now() - timedelta(days=days))
        return sale


@tag("integration")
class CashReturnTests(ReturnTestCase):
    def test_partial_then_full_return_refunds_cash_and_restocks(self) -> None:
        sale = self.sell().data  # 2 tea, 115.00 with 15.00 VAT
        first = self.give_back(sale, [(0, "1")], key="r1")
        self.assertEqual(first.status_code, 201, first.data)
        data = first.data
        self.assertEqual((data["refund_total"], data["refund_type"]), ("57.50", "cash_back"))
        (line,) = data["lines"]
        self.assertEqual(
            (line["quantity"], line["refund_amount"], line["tax_amount"]),
            ("1.000", "57.50", "7.50"),
        )
        (paid,) = data["payments"]
        self.assertEqual(
            (paid["method"], paid["direction"], paid["amount"], paid["sale_return_id"]),
            ("cash", "out", "57.50", data["id"]),
        )
        self.assertIsNone(data["credit_note_no"])
        self.assertEqual(self.status_of(sale), "partially_returned")
        self.assertEqual(self.on_hand(), D("9"))
        again = self.give_back(sale, [(0, "1")], key="r1")
        self.assertEqual((again.status_code, again.data["id"]), (200, data["id"]))
        self.assertEqual(SaleReturn.objects.count(), 1)
        self.assertEqual(self.on_hand(), D("9"))

        left = self.till.get(f"{SALES}/{sale['id']}/returnable").data
        self.assertTrue(left["within_window"])
        self.assertEqual(
            (left["lines"][0]["returned_qty"], left["lines"][0]["returnable_qty"]),
            ("1.000", "1.000"),
        )
        too_many = self.give_back(sale, [(0, "2")])
        self.assertEqual(self.error_code(too_many), "VALIDATION_ERROR")
        self.assertEqual(self.field_errors(too_many), ["lines[0].quantity"])

        second = self.give_back(sale, [(0, "1")])
        self.assertEqual(second.data["refund_total"], "57.50")
        self.assertEqual(self.status_of(sale), "returned")
        self.assertEqual(self.on_hand(), D("10"))
        done = self.give_back(sale, [(0, "1")])
        self.assertEqual(self.error_code(done), "CONFLICT")
        self.assertEqual(ledger_mismatches(), [])

        summary = self.summary(self.till, sale["shift_id"])
        self.assertEqual(summary["returns_total"], "115.00")
        close = self.till.post(
            f"/api/v1/shifts/{sale['shift_id']}/close", {"counted_cash": "500.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "500.00")  # 500 + 115 - 115
        self.assertTrue(AuditLog.objects.filter(action="sale.return").exists())

    def test_vat_is_never_re_rounded_and_the_last_return_settles_the_bill(self) -> None:
        sale = self.sell(
            lines=[self.line("3", discount={"type": "percent", "value": "10"})],
            payments=[self.cash_pay("155.00")],
        ).data  # line 155.25 with 20.25 VAT; the bill rounds to 155.00
        refunds = [self.give_back(sale, [(0, "1")]).data for _ in range(3)]
        self.assertEqual(
            [(r["lines"][0]["refund_amount"], r["lines"][0]["tax_amount"]) for r in refunds],
            [("51.75", "6.75"), ("51.75", "6.75"), ("51.75", "6.75")],
        )
        self.assertEqual([r["refund_total"] for r in refunds], ["51.75", "51.75", "51.50"])
        out = sum(p.amount for p in Payment.objects.filter(direction="out"))
        self.assertEqual(out, D("155.00"))  # exactly what was paid, never more

    def test_damaged_items_do_not_go_back_to_sellable_stock(self) -> None:
        sale = self.sell().data
        response = self.give_back(sale, [(0, "1", "damaged")])
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["lines"][0]["item_condition"], "damaged")
        self.assertEqual(self.on_hand(), D("8"))
        self.assertTrue(StockAdjustment.objects.filter(reason__name="Damaged").exists())
        self.assertEqual(ledger_mismatches(), [])

    def test_inputs_are_checked(self) -> None:
        sale = self.sell().data
        other = self.sell().data
        wrong_line = self.give_back(sale, [])
        self.assertEqual(self.error_code(wrong_line), "VALIDATION_ERROR")
        body = {
            "client_request_id": str(uuid4()),
            "sale_id": sale["id"],
            "refund_type": "cash_back",
            "lines": [
                {"sale_item_id": other["lines"][0]["id"], "quantity": "1", "item_condition": "good"}
            ],
        }
        foreign = self.till.post(RETURNS, body, format="json")
        self.assertEqual(self.field_errors(foreign), ["lines[0].sale_item_id"])
        twice = self.give_back(sale, [(0, "1"), (0, "1")])
        self.assertEqual(self.field_errors(twice), ["lines[1].sale_item_id"])
        zero = self.give_back(sale, [(0, "0")])
        self.assertEqual(self.field_errors(zero), ["lines[0].quantity"])
        card = self.give_back(sale, [(0, "1")], refund_payment_method_id=self.card)
        self.assertEqual(self.field_errors(card), ["refund_payment_method_id"])
        held = self.sell(status="held").data
        self.assertEqual(self.error_code(self.give_back(held, [(0, "1")])), "CONFLICT")
        unknown = self.till.get(f"{SALES}/{uuid4()}/returnable")
        self.assertEqual(self.error_code(unknown), "NOT_FOUND")
        self.assertEqual(SaleReturn.objects.count(), 0)

    def test_card_sales_are_refunded_in_cash(self) -> None:
        card = {
            "payment_method_id": self.card,
            "amount": "115.00",
            "transaction_ref": "T",
            "confirmed": True,
        }
        sale = self.sell(payments=[card]).data
        response = self.give_back(sale, [(0, "2")])
        self.assertEqual(
            [(p["method"], p["amount"]) for p in response.data["payments"]], [("cash", "115.00")]
        )

    def test_a_return_needs_an_open_shift_and_may_come_after_the_sale_shift_closed(self) -> None:
        sale = self.sell().data
        self.till.post(
            f"/api/v1/shifts/{sale['shift_id']}/close", {"counted_cash": "615.00"}, format="json"
        )
        refused = self.give_back(sale, [(0, "1")])
        self.assertEqual(self.error_code(refused), "SHIFT_REQUIRED")
        new_shift = self.open_shift(self.till)
        response = self.give_back(sale, [(0, "1")])
        self.assertEqual(response.data["shift_id"], new_shift)
        self.assertEqual(self.summary(self.till, new_shift)["returns_total"], "57.50")

    def test_credit_note_number_for_a_buyer_with_a_bin(self) -> None:
        sale = self.sell(buyer={"name": "Acme", "address": "Dhaka", "bin": "000111222"}).data
        response = self.give_back(sale, [(0, "1")])
        self.assertTrue(response.data["credit_note_no"])
        self.assertNotEqual(response.data["credit_note_no"], response.data["return_no"])
        slip = self.till.get(f"{RETURNS}/{response.data['id']}/slip").data
        self.assertEqual(
            (slip["credit_note_no"], slip["buyer"]["bin"], slip["refund_total"], slip["tax_total"]),
            (response.data["credit_note_no"], "000111222", "57.50", "7.50"),
        )
        self.assertEqual(slip["paid_out"], "57.50")


@tag("integration")
class ApprovalTests(ReturnTestCase):
    def test_cashier_return_needs_approval_for_the_sale(self) -> None:
        bob = self.bob_till(("return.create", True))
        sale = self.sell(bob).data
        refused = self.give_back(sale, [(0, "1")], client=bob)
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        other = self.approval("return", self.bob, uuid4())
        wrong = self.give_back(sale, [(0, "1")], client=bob, approval_id=other)
        self.assertEqual(self.error_code(wrong), "APPROVAL_REQUIRED")
        ok = self.give_back(
            sale, [(0, "1")], client=bob, approval_id=self.approval("return", self.bob, sale["id"])
        )
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertEqual(ok.data["approved_by"]["id"], str(self.alice.id))

    def test_past_the_window_needs_a_return_window_approval(self) -> None:
        bob = self.bob_till(("return.create", False))
        sale = self.sell_long_ago(bob)
        late = self.give_back(sale, [(0, "1")], client=bob)
        self.assertEqual(self.error_code(late), "RETURN_WINDOW_EXCEEDED")
        self.assertIn("window_ends_at", late.data["error"]["details"])
        self.assertFalse(bob.get(f"{SALES}/{sale['id']}/returnable").data["within_window"])
        plain = self.give_back(
            sale, [(0, "1")], client=bob, approval_id=self.approval("return", self.bob, sale["id"])
        )
        self.assertEqual(self.error_code(plain), "APPROVAL_REQUIRED")
        ok = self.give_back(
            sale,
            [(0, "1")],
            client=bob,
            approval_id=self.approval("return_window", self.bob, sale["id"]),
        )
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_owners_may_return_late_and_it_is_audited(self) -> None:
        sale = self.sell_long_ago()
        response = self.give_back(sale, [(0, "1")])
        self.assertEqual(response.status_code, 201, response.data)
        entry = AuditLog.objects.get(action="sale.return")
        self.assertTrue(entry.new_data["outside_window"])

    def test_the_window_is_the_shop_setting(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"return_days": 30})
        bob = self.bob_till(("return.create", False))
        sale = self.sell_long_ago(bob)
        self.assertEqual(self.give_back(sale, [(0, "1")], client=bob).status_code, 201)


@tag("integration")
class CustomerRefundTests(ReturnTestCase):
    def test_store_credit_refund(self) -> None:
        sale = self.sell_to_rahim([self.cash_pay("115.00")]).data
        response = self.give_back(sale, [(0, "1")], refund_type="store_credit")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["payments"], [])
        self.assertEqual(self.customer().store_credit_balance, D("57.50"))
        entry = CustomerLedger.objects.get(sale_return_id=response.data["id"])
        self.assertEqual((entry.balance_type, entry.entry_type), ("store_credit", "return_credit"))
        self.assertLedgersAgree()
        walk_in = self.sell().data
        refused = self.give_back(walk_in, [(0, "1")], refund_type="store_credit")
        self.assertEqual(self.field_errors(refused), ["refund_type"])

    def test_credit_sale_return_lowers_the_due_first(self) -> None:
        sale = self.sell_to_rahim([self.cash_pay("15.00"), self.pay("credit", "100.00")]).data
        first = self.give_back(sale, [(0, "1")])
        self.assertEqual([p["amount"] for p in first.data["payments"]], ["7.50"])
        self.assertEqual(self.customer().due_balance, D("50.00"))
        second = self.give_back(sale, [(0, "1")])
        self.assertEqual([p["amount"] for p in second.data["payments"]], ["7.50"])
        self.assertEqual(self.customer().due_balance, D("0.00"))
        self.assertEqual(self.customer().loyalty_points, 0)  # the point earned is taken back
        self.assertEqual(
            LoyaltyTransaction.objects.filter(sale_return_id=second.data["id"]).count(), 1
        )
        self.assertLedgersAgree()

    def test_credit_already_paid_off_comes_back_as_money(self) -> None:
        sale = self.sell_to_rahim([self.pay("credit", "115.00")]).data
        customer_services.post_balance(
            self.who, self.rahim.id, "due", "due_payment", D("-115.00")
        )  # paid off at the counter
        response = self.give_back(sale, [(0, "2")])
        self.assertEqual([p["amount"] for p in response.data["payments"]], ["115.00"])
        self.assertEqual(self.customer().due_balance, D("0.00"))
        self.assertLedgersAgree()

    def test_gift_card_value_goes_back_on_the_card(self) -> None:
        card = customer_services.issue_gift_card(self.who, initial_value=D("200.00"))
        sale = self.sell(payments=[self.pay("gift_card", "115.00", gift_card_code=card.code)]).data
        response = self.give_back(sale, [(0, "2")])
        self.assertEqual(response.data["payments"], [])
        self.assertEqual(GiftCard.objects.get(id=card.id).balance, D("200.00"))
        self.assertLedgersAgree()

    def test_points_used_come_back_and_points_earned_are_taken_back(self) -> None:
        customer_services.post_points(self.who, self.rahim.id, "adjust", 200)
        sale = self.sell_to_rahim(
            [self.pay("loyalty", "15.00", points=15), self.cash_pay("100.00")]
        ).data
        self.assertEqual(self.customer().loyalty_points, 186)
        response = self.give_back(sale, [(0, "2")])
        self.assertEqual([p["amount"] for p in response.data["payments"]], ["100.00"])
        self.assertEqual(self.customer().loyalty_points, 200)
        self.assertLedgersAgree()


@tag("integration")
class ExchangeTests(ReturnTestCase):
    def exchange(self, sale, lines, new_lines, payments, **extra):
        body = {
            "client_request_id": str(uuid4()),
            "lines": new_lines,
            "payments": payments,
        }
        return self.give_back(sale, lines, refund_type="exchange", exchange_sale=body, **extra)

    def test_exchange_for_more_pays_the_difference(self) -> None:
        sale = self.sell().data  # 2 tea
        response = self.exchange(
            sale, [(0, "1")], [self.line("2")], [self.cash_pay("57.50", tendered="60.00")]
        )
        self.assertEqual(response.status_code, 201, response.data)
        new = Sale.objects.get(id=response.data["exchange_sale_id"])
        self.assertEqual((new.status, new.grand_total), ("completed", D("115.00")))
        self.assertEqual(
            sorted((p["direction"], p["amount"]) for p in response.data["payments"]),
            [("in", "57.50"), ("out", "57.50")],
        )
        self.assertEqual(self.on_hand(), D("7"))
        slip = self.till.get(f"{RETURNS}/{response.data['id']}/slip").data
        self.assertEqual((slip["paid_out"], slip["exchange_bill_no"]), ("0.00", new.bill_no))
        close = self.till.post(
            f"/api/v1/shifts/{sale['shift_id']}/close", {"counted_cash": "672.50"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "672.50")  # 500 + 115 + 57.50

    def test_exchange_for_less_hands_back_the_rest(self) -> None:
        sale = self.sell().data
        response = self.exchange(sale, [(0, "2")], [self.line("1")], [])
        self.assertEqual(response.status_code, 201, response.data)
        slip = self.till.get(f"{RETURNS}/{response.data['id']}/slip").data
        self.assertEqual(slip["paid_out"], "57.00")  # 115.00 back, less the new bill's 58.00
        self.assertEqual(self.on_hand(), D("9"))

    def test_exchange_errors_name_the_new_bill(self) -> None:
        sale = self.sell().data
        short = self.exchange(sale, [(0, "1")], [self.line("2")], [])
        self.assertEqual(self.error_code(short), "PAYMENT_NOT_COMPLETE")
        missing = self.give_back(sale, [(0, "1")], refund_type="exchange")
        self.assertEqual(self.field_errors(missing), ["exchange_sale"])
        self.assertEqual(SaleReturn.objects.count(), 0)
        self.assertEqual(self.on_hand(), D("8"))


@tag("integration")
class ReadTests(ReturnTestCase):
    def test_list_get_and_who_sees_what(self) -> None:
        bob = self.bob_till(("return.create", False))
        mine = self.give_back(self.sell(bob).data, [(0, "1")], client=bob).data
        theirs = self.give_back(self.sell().data, [(0, "1")]).data
        everyone = self.owner.get(RETURNS).data
        self.assertEqual({r["id"] for r in everyone["results"]}, {mine["id"], theirs["id"]})
        own = bob.get(RETURNS).data
        self.assertEqual([r["id"] for r in own["results"]], [mine["id"]])
        self.assertEqual(self.error_code(bob.get(f"{RETURNS}/{theirs['id']}")), "NOT_FOUND")
        got = bob.get(f"{RETURNS}/{mine['id']}").data
        self.assertEqual((got["return_no"], got["lines"][0]["name"]), (mine["return_no"], "Tea"))
        by_sale = self.owner.get(RETURNS, {"sale_id": theirs["sale_id"]}).data
        self.assertEqual([r["id"] for r in by_sale["results"]], [theirs["id"]])
        today = str(shop_today(self.shop_a.id))
        dated = self.owner.get(RETURNS, {"date_from": today, "date_to": today}).data
        self.assertEqual(len(dated["results"]), 2)

    def test_another_shop_sees_nothing(self) -> None:
        response = self.give_back(self.sell().data, [(0, "1")]).data
        self.assertOnlyShops("sale_returns", self.shop_a)
        self.use_shops(self.shop_b)
        self.assertEqual(SaleReturn.objects.filter(id=response["id"]).count(), 0)
        self.assertOnlyShops("sale_returns")
        self.assertOnlyShops("sale_return_items")
        self.assertFalse(Payment.objects.filter(sale_return_id=response["id"]).exists())


@tag("integration")
class ReportTests(ReturnTestCase):
    def test_sales_report_takes_returns_off(self) -> None:
        sale = self.sell().data
        self.give_back(sale, [(0, "1")])
        today = str(shop_today(self.shop_a.id))
        data = self.owner.get(
            "/api/v1/reports/sales", {"group_by": "day", "date_from": today, "date_to": today}
        ).data
        (row,) = data["rows"]
        self.assertEqual(
            (row["sales_total"], row["returns_total"], row["net_total"]),
            ("115.00", "57.50", "57.50"),
        )
        self.assertEqual(data["totals"]["net_total"], "57.50")
        self.assertEqual(data["checks"]["stock_matches_sales"], True)
