"""Sales and payments (API.md 4.8, B1-05) through APIClient as the app role, so RLS applies."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Approval, Membership, Permission, Register, RolePermission, Shop
from apps.catalog.models import TaxRate
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase
from apps.inventory.models import StockLevel
from apps.inventory.selectors import ledger_mismatches
from apps.sales.models import Payment, PaymentMethod, Sale
from apps.sales.services import add_default_payment_methods

SALES = "/api/v1/sales"


class SaleApiTestCase(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        add_default_payment_methods(self.shop_a.id, "generic", {})
        self.use_shops(self.shop_b)
        add_default_payment_methods(self.shop_b.id, "generic", {})
        self.use_shops(self.shop_a, self.shop_b)
        self.vat = TaxRate.objects.create(
            shop_id=self.shop_a.id, name="VAT 15%", tax_type="standard", rate_percent=Decimal("15")
        )
        tea = self.product(tax_rate_id=str(self.vat.id)).data
        self.tea = tea["variants"][0]["id"]
        opening = self.owner.post(
            "/api/v1/stock/opening",
            {
                "client_request_id": "open-1",
                "items": [{"variant_id": self.tea, "quantity": "10", "unit_cost": "40.00"}],
            },
            format="json",
        )
        self.assertEqual(opening.status_code, 201, opening.data)
        self.cash = str(PaymentMethod.objects.get(shop_id=self.shop_a.id, code="cash").id)
        self.card = str(PaymentMethod.objects.get(shop_id=self.shop_a.id, code="card").id)
        self.till = self.at_register("01700000001", self.alice_a, self.a1, self.r1)
        self.open_shift(self.till)

    def at_register(self, phone, membership, branch, register):
        token = self.choose(
            self.bearer(self.native_token(phone)), membership, branch, register
        ).data["token"]
        return self.bearer(token)

    def open_shift(self, client):
        body = {"client_request_id": str(uuid4()), "opening_cash": "500.00"}
        response = client.post("/api/v1/shifts", body, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def line(self, qty: str = "2", **extra):
        return {"variant_id": self.tea, "unit_id": str(self.pcs.id), "quantity": qty, **extra}

    def cash_pay(self, amount: str, tendered: str | None = None):
        p = {"payment_method_id": self.cash, "amount": amount}
        if tendered:
            p["tendered"] = tendered
        return p

    def sell(self, client=None, key=None, lines=None, payments=None, status="completed", **extra):
        body = {
            "client_request_id": key or str(uuid4()),
            "status": status,
            "lines": lines or [self.line()],
            **extra,
        }
        if payments is not None or status == "completed":
            body["payments"] = payments if payments is not None else [self.cash_pay("115.00")]
        return (client or self.till).post(SALES, body, format="json")

    def on_hand(self) -> Decimal:
        return StockLevel.objects.get(variant_id=self.tea, branch=self.a1).quantity_on_hand

    def approval(self, action: str, requester, entity_id=None) -> str:
        return str(
            Approval.objects.create(
                shop_id=self.shop_a.id,
                branch=self.a1 if requester == self.alice else self.a2,
                requested_by=requester,
                approved_by=self.alice if requester != self.alice else self.bob,
                action=action,
                entity_id=entity_id,
                expires_at=timezone.now() + timedelta(minutes=5),
            ).id
        )

    def summary(self, client, shift_id):
        return client.get(f"/api/v1/shifts/{shift_id}/summary").data


@tag("integration")
class PreviewTests(SaleApiTestCase):
    def test_preview_prices_and_vat_without_side_effects(self) -> None:
        response = self.till.post(
            f"{SALES}/preview",
            {"lines": [self.line("3", discount={"type": "percent", "value": "10"})]},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        (only,) = response.data["lines"]
        self.assertEqual(
            (only["unit_price"], only["discount_amount"], only["tax_amount"], only["line_total"]),
            ("50.00", "15.00", "20.25", "155.25"),
        )
        self.assertEqual(
            (response.data["subtotal"], response.data["tax_total"], response.data["grand_total"]),
            ("150.00", "20.00", "155.00"),
        )
        self.assertEqual(Sale.objects.count(), 0)

    def test_coupons_and_unknown_customers_are_refused(self) -> None:
        coupon = self.till.post(
            f"{SALES}/preview", {"lines": [self.line()], "coupon_code": "EID"}, format="json"
        )
        self.assertEqual(self.error_code(coupon), "COUPON_INVALID")
        customer = self.till.post(
            f"{SALES}/preview", {"lines": [self.line()], "customer_id": str(uuid4())}, format="json"
        )
        self.assertEqual(self.error_code(customer), "VALIDATION_ERROR")

    def test_turnover_tax_shops_charge_no_vat(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"vat_regime": "turnover_tax"})
        response = self.till.post(f"{SALES}/preview", {"lines": [self.line()]}, format="json")
        self.assertEqual(
            (response.data["tax_total"], response.data["grand_total"]), ("0.00", "100.00")
        )

    def test_whole_units_and_price_override(self) -> None:
        half = self.till.post(f"{SALES}/preview", {"lines": [self.line("0.5")]}, format="json")
        self.assertEqual(self.error_code(half), "VALIDATION_ERROR")
        override = self.till.post(
            f"{SALES}/preview", {"lines": [self.line(unit_price="45.00")]}, format="json"
        )  # owners hold sale.price_override
        self.assertEqual(override.data["lines"][0]["unit_price"], "45.00")


@tag("integration")
class CreateSaleTests(SaleApiTestCase):
    def test_completed_sale_writes_bill_payments_and_stock_once(self) -> None:
        first = self.sell(key="k1", payments=[self.cash_pay("115.00", tendered="200.00")])
        self.assertEqual(first.status_code, 201, first.data)
        data = first.data
        self.assertEqual(
            (data["bill_no"], data["status"], data["grand_total"], data["change_given"]),
            ("A1-R1-1", "completed", "115.00", "85.00"),
        )
        self.assertEqual(data["lines"][0]["name"], "Tea")
        self.assertEqual(self.on_hand(), Decimal("8"))
        again = self.sell(key="k1", payments=[self.cash_pay("115.00", tendered="200.00")])
        self.assertEqual((again.status_code, again.data["id"]), (200, data["id"]))
        self.assertEqual((Sale.objects.count(), Payment.objects.count()), (1, 1))
        self.assertEqual(self.on_hand(), Decimal("8"))
        self.assertEqual(ledger_mismatches(), [])
        sale = Sale.objects.get()
        self.assertEqual(sale.items.get().cost_snapshot, Decimal("40.00"))

    def test_bill_numbers_have_no_gaps(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"stock_policy": "block"})
        self.assertEqual(self.sell().data["bill_no"], "A1-R1-1")
        refused = self.sell(lines=[self.line("20")], payments=[self.cash_pay("1150.00")])
        self.assertEqual(self.error_code(refused), "OUT_OF_STOCK")
        self.assertEqual(self.sell().data["bill_no"], "A1-R1-2")

    def test_payments_must_cover_the_bill(self) -> None:
        short = self.sell(payments=[self.cash_pay("100.00")])
        self.assertEqual(self.error_code(short), "PAYMENT_NOT_COMPLETE")
        over = self.sell(payments=[self.cash_pay("120.00")])
        self.assertEqual(self.error_code(over), "VALIDATION_ERROR")
        self.assertEqual(Sale.objects.count(), 0)

    def test_card_needs_a_reference_and_confirmation(self) -> None:
        card = {"payment_method_id": self.card, "amount": "115.00"}
        self.assertEqual(self.error_code(self.sell(payments=[card])), "VALIDATION_ERROR")
        unconfirmed = {**card, "transaction_ref": "TX1"}
        self.assertEqual(self.error_code(self.sell(payments=[unconfirmed])), "VALIDATION_ERROR")
        done = self.sell(payments=[{**unconfirmed, "confirmed": True}])
        self.assertEqual(done.data["payments"][0]["verification_status"], "verified")

    def test_split_payment(self) -> None:
        pays = [
            self.cash_pay("15.00"),
            {
                "payment_method_id": self.card,
                "amount": "100.00",
                "transaction_ref": "T",
                "confirmed": True,
            },
        ]
        response = self.sell(payments=pays)
        self.assertEqual(
            (response.data["paid_total"], len(response.data["payments"])), ("115.00", 2)
        )

    def test_shift_required(self) -> None:
        no_register = self.sell(client=self.owner)
        self.assertEqual(self.error_code(no_register), "SHIFT_REQUIRED")

    def test_buyer_for_a_tax_invoice(self) -> None:
        response = self.sell(buyer={"name": "Rahim Traders", "bin": "000123456-0101"})
        self.assertEqual(response.data["buyer"]["bin"], "000123456-0101")


@tag("integration")
class HeldSaleTests(SaleApiTestCase):
    def test_hold_update_complete_and_retry(self) -> None:
        held = self.sell(status="held")
        self.assertEqual(held.status_code, 201, held.data)
        self.assertEqual((held.data["bill_no"], held.data["status"]), (None, "held"))
        self.assertEqual(self.on_hand(), Decimal("10"))
        sale_id = held.data["id"]
        updated = self.till.put(f"{SALES}/{sale_id}", {"lines": [self.line("1")]}, format="json")
        self.assertEqual(updated.data["grand_total"], "58.00")  # 50 + 7.50 VAT -> 8
        complete = self.till.post(
            f"{SALES}/{sale_id}/complete", {"payments": [self.cash_pay("58.00")]}, format="json"
        )
        self.assertEqual(complete.status_code, 200, complete.data)
        self.assertEqual(
            (complete.data["bill_no"], complete.data["status"]), ("A1-R1-1", "completed")
        )
        retry = self.till.post(
            f"{SALES}/{sale_id}/complete", {"payments": [self.cash_pay("58.00")]}, format="json"
        )
        self.assertEqual((retry.status_code, retry.data["bill_no"]), (200, "A1-R1-1"))
        self.assertEqual((self.on_hand(), Payment.objects.count()), (Decimal("9"), 1))
        changed = self.till.put(f"{SALES}/{sale_id}", {"lines": [self.line()]}, format="json")
        self.assertEqual(self.error_code(changed), "CONFLICT")
        gone = self.till.delete(f"{SALES}/{sale_id}")
        self.assertEqual(self.error_code(gone), "CONFLICT")

    def test_discard_held(self) -> None:
        held = self.sell(status="held").data
        self.assertEqual(self.till.delete(f"{SALES}/{held['id']}").status_code, 204)
        self.assertEqual(Sale.objects.count(), 0)


@tag("integration")
class DiscountLimitTests(SaleApiTestCase):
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
        self.cashier_a.max_discount_percent = Decimal("5")
        self.cashier_a.save()
        self.bob_till = self.at_register("01700000002", self.bob_a, self.a2, self.r2)
        self.open_shift(self.bob_till)

    def test_over_the_role_limit_needs_approval(self) -> None:
        lines = [self.line(discount={"type": "percent", "value": "10"})]
        preview = self.bob_till.post(f"{SALES}/preview", {"lines": lines}, format="json")
        self.assertIn("DISCOUNT_OVER_LIMIT", [w["code"] for w in preview.data["warnings"]])
        pay = [self.cash_pay("104.00")]  # 90 + 13.50 VAT -> 14
        refused = self.sell(self.bob_till, lines=lines, payments=pay)
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        approved = self.sell(
            self.bob_till,
            lines=lines,
            payments=pay,
            approval_id=self.approval("discount_over_limit", self.bob),
        )
        self.assertEqual(approved.status_code, 201, approved.data)
        self.assertEqual(approved.data["bill_no"], "A2-R2-1")
        within = [self.line(discount={"type": "percent", "value": "5"})]
        ok = self.sell(self.bob_till, lines=within, payments=[self.cash_pay("109.00")])
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_cashier_cannot_override_prices(self) -> None:
        response = self.bob_till.post(
            f"{SALES}/preview", {"lines": [self.line(unit_price="1.00")]}, format="json"
        )
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")


@tag("integration")
class VoidTests(SaleApiTestCase):
    def test_void_reverses_stock_and_payments(self) -> None:
        sale = self.sell().data
        shift_id = sale["shift_id"]
        void = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "Wrong item"}, format="json")
        self.assertEqual(void.status_code, 200, void.data)
        self.assertEqual((void.data["status"], void.data["void_reason"]), ("voided", "Wrong item"))
        self.assertEqual(self.on_hand(), Decimal("10"))
        self.assertEqual(sorted(p["direction"] for p in void.data["payments"]), ["in", "out"])
        self.assertEqual(Sale.objects.count(), 1)  # nothing deleted
        self.assertEqual(ledger_mismatches(), [])
        summary = self.summary(self.till, shift_id)
        self.assertEqual(
            (
                summary["sales_count"],
                summary["voids_count"],
                summary["voids_total"],
                summary["tax_total"],
            ),
            (1, 1, "115.00", "0.00"),
        )
        again = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(self.error_code(again), "SALE_NOT_VOIDABLE")

    def test_no_void_after_the_shift_closes(self) -> None:
        sale = self.sell().data
        close = self.till.post(
            f"/api/v1/shifts/{sale['shift_id']}/close", {"counted_cash": "615.00"}, format="json"
        )
        self.assertEqual(close.status_code, 200, close.data)
        void = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "late"}, format="json")
        self.assertEqual(self.error_code(void), "SALE_NOT_VOIDABLE")

    def test_cashier_void_needs_approval(self) -> None:
        r2 = Register.objects.create(
            shop_id=self.shop_a.id, branch=self.a2, code="R2", name="C2", device_token_hash="2" * 64
        )
        for code, approval in (("shift.use", False), ("sale.create", False), ("sale.void", True)):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
                requires_approval=approval,
            )
        bob = self.at_register("01700000002", self.bob_a, self.a2, r2)
        self.open_shift(bob)
        sale = self.sell(bob).data
        refused = bob.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        ok = bob.post(
            f"{SALES}/{sale['id']}/void",
            {"reason": "x", "approval_id": self.approval("void_sale", self.bob, sale["id"])},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)


@tag("integration")
class FailedPaymentAndShiftTests(SaleApiTestCase):
    def card_sale(self):
        pay = {
            "payment_method_id": self.card,
            "amount": "115.00",
            "transaction_ref": "T1",
            "confirmed": True,
        }
        return self.sell(payments=[pay]).data

    def test_mark_a_card_payment_failed(self) -> None:
        sale = self.card_sale()
        payment_id = sale["payments"][0]["id"]
        body = {"verification_status": "failed", "reason": "Fake slip"}
        missing = self.till.patch(
            f"/api/v1/payments/{payment_id}", {**body, "approval_id": str(uuid4())}, format="json"
        )
        self.assertEqual(self.error_code(missing), "APPROVAL_REQUIRED")
        ok = self.till.patch(
            f"/api/v1/payments/{payment_id}",
            {**body, "approval_id": self.approval("payment_failed", self.alice, payment_id)},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(
            (ok.data["verification_status"], ok.data["failure_reason"]), ("failed", "Fake slip")
        )
        self.assertEqual(Sale.objects.get().status, "completed")  # the sale is unchanged
        summary = self.summary(self.till, sale["shift_id"])
        self.assertEqual((summary["failed_payments"], summary["by_payment_method"]), ("115.00", []))
        twice = self.till.patch(
            f"/api/v1/payments/{payment_id}",
            {**body, "approval_id": self.approval("payment_failed", self.alice, payment_id)},
            format="json",
        )
        self.assertEqual(self.error_code(twice), "CONFLICT")

    def test_cash_cannot_be_marked_failed(self) -> None:
        payment_id = self.sell().data["payments"][0]["id"]
        response = self.till.patch(
            f"/api/v1/payments/{payment_id}",
            {
                "verification_status": "failed",
                "reason": "x",
                "approval_id": self.approval("payment_failed", self.alice, payment_id),
            },
            format="json",
        )
        self.assertEqual(self.error_code(response), "CONFLICT")

    def test_shift_totals_include_sales(self) -> None:
        sale = self.sell(payments=[self.cash_pay("115.00", tendered="120.00")]).data
        self.card_sale()
        summary = self.summary(self.till, sale["shift_id"])
        self.assertEqual(
            (summary["sales_count"], summary["sales_total"], summary["tax_total"]),
            (2, "230.00", "30.00"),
        )
        self.assertEqual(
            summary["by_payment_method"],
            [{"method": "card", "amount": "115.00"}, {"method": "cash", "amount": "115.00"}],
        )
        close = self.till.post(
            f"/api/v1/shifts/{sale['shift_id']}/close", {"counted_cash": "615.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "615.00")  # 500 + 115 cash


@tag("integration")
class PaymentMethodAndIsolationTests(SaleApiTestCase):
    def test_payment_methods(self) -> None:
        listed = self.till.get("/api/v1/payment-methods", {"is_active": "true"}).data["results"]
        self.assertEqual(
            [m["code"] for m in listed],
            [
                "cash",
                "card",
                "bkash",
                "nagad",
                "rocket",
                "credit",
                "gift_card",
                "loyalty",
                "store_credit",
            ],
        )
        dup = self.owner.post(
            "/api/v1/payment-methods", {"code": "cash", "name": "Cash 2"}, format="json"
        )
        self.assertEqual(self.error_code(dup), "VALIDATION_ERROR")
        bkash = next(m for m in listed if m["code"] == "bkash")
        off = self.owner.patch(
            f"/api/v1/payment-methods/{bkash['id']}", {"is_active": False}, format="json"
        )
        self.assertEqual(off.data["is_active"], False)
        cashier = self.cashier()
        self.assertEqual(
            self.error_code(
                cashier.post(
                    "/api/v1/payment-methods", {"code": "cheque", "name": "Cheque"}, format="json"
                )
            ),
            "PERMISSION_DENIED",
        )

    def test_credit_needs_a_customer(self) -> None:
        credit = PaymentMethod.objects.get(code="credit", shop_id=self.shop_a.id)
        response = self.sell(payments=[{"payment_method_id": str(credit.id), "amount": "115.00"}])
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")
        self.assertIn("payments[0].payment_method_id", response.data["error"]["details"])

    def test_another_shop_cannot_touch_a_sale(self) -> None:
        sale = self.sell().data
        held = self.sell(status="held").data
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        void = shop_b.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(self.error_code(void), "NOT_FOUND")
        self.assertEqual(self.error_code(shop_b.delete(f"{SALES}/{held['id']}")), "NOT_FOUND")
        payment_id = sale["payments"][0]["id"]
        failed = shop_b.patch(
            f"/api/v1/payments/{payment_id}",
            {"verification_status": "failed", "reason": "x", "approval_id": str(uuid4())},
            format="json",
        )
        self.assertEqual(self.error_code(failed), "NOT_FOUND")
        codes = [m["code"] for m in shop_b.get("/api/v1/payment-methods").data["results"]]
        self.assertEqual(len(codes), 9)
        for table in ("sales", "sale_items", "payments", "stock_movements"):
            self.assertOnlyShops(table)  # RLS: shop B sees none of shop A's rows
        self.assertOnlyShops("payment_methods", self.shop_b)
