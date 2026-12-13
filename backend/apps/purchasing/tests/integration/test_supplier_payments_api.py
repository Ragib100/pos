"""Supplier payments and purchasing approvals (API.md 4.13, B1-10, D-097) through APIClient as
the app role, so RLS applies."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Approval, Membership, Permission, RolePermission
from apps.purchasing.selectors import ledger_mismatches
from apps.purchasing.tests.integration.test_purchasing_api import PurchasingApiTestCase
from apps.sales.models import PaymentMethod
from apps.sales.services import add_default_payment_methods

D = Decimal


class PaymentApiTestCase(PurchasingApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        add_default_payment_methods(self.shop_a.id, "generic", {})
        self.cash = str(PaymentMethod.objects.get(code="cash").id)
        self.card = str(PaymentMethod.objects.get(code="card").id)
        self.receive([self.item(quantity="2", unit_cost="495.00")])  # owes 990.00
        token = self.choose(self.bearer(self.native_token()), self.alice_a, self.a1, self.r1).data[
            "token"
        ]
        self.till = self.bearer(token)
        shift = self.till.post(
            "/api/v1/shifts",
            {"client_request_id": str(uuid4()), "opening_cash": "1000.00"},
            format="json",
        )
        self.assertEqual(shift.status_code, 201, shift.data)
        self.shift_id = shift.data["id"]

    def pay(self, client=None, key=None, **extra):
        body = {
            "client_request_id": key or str(uuid4()),
            "amount": "500.00",
            "payment_method_id": self.card,
            "reference": "TRX-1",
            **extra,
        }
        return (client or self.owner).post(
            f"/api/v1/suppliers/{self.supplier}/payments", body, format="json"
        )

    def grant(self, code: str, approval: bool) -> None:
        RolePermission.objects.create(
            shop_id=self.shop_a.id,
            role=self.cashier_a,
            permission=Permission.objects.get(code=code),
            requires_approval=approval,
        )

    def approval(self, action: str, branch, entity_id=None) -> str:
        return str(
            Approval.objects.create(
                shop_id=self.shop_a.id,
                branch=branch,
                requested_by=self.bob,
                approved_by=self.alice,
                action=action,
                entity_id=entity_id,
                expires_at=timezone.now() + timedelta(minutes=5),
            ).id
        )


@tag("integration")
class SupplierPaymentTests(PaymentApiTestCase):
    def test_payment_reduces_the_payable_once(self) -> None:
        first = self.pay(key="sp-1")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(
            (first.data["amount"], first.data["payable_balance_after"]), ("500.00", "490.00")
        )
        again = self.pay(key="sp-1")
        self.assertEqual((again.status_code, again.data["id"]), (200, first.data["id"]))
        self.assertEqual(self.payable(), "490.00")
        (row,) = self.owner.get(f"/api/v1/suppliers/{self.supplier}/payments").data["results"]
        self.assertEqual((row["method"], row["reference"]), ("card", "TRX-1"))
        entries = self.owner.get(f"/api/v1/suppliers/{self.supplier}/ledger").data["results"]
        self.assertEqual([e["entry_type"] for e in entries], ["payment", "receipt"])
        self.assertEqual(ledger_mismatches(), [])

    def test_drawer_payment_counts_in_the_shift(self) -> None:
        card = self.pay(client=self.till, from_drawer=True)
        self.assertEqual(self.error_code(card), "VALIDATION_ERROR")  # the drawer holds cash
        paid = self.pay(
            client=self.till, amount="300.00", payment_method_id=self.cash, from_drawer=True
        )
        self.assertEqual(paid.status_code, 201, paid.data)
        summary = self.till.get(f"/api/v1/shifts/{self.shift_id}/summary").data
        self.assertEqual(summary["drawer_supplier_payments"], "300.00")
        close = self.till.post(
            f"/api/v1/shifts/{self.shift_id}/close", {"counted_cash": "700.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "700.00")  # 1000 - 300

    def test_drawer_needs_a_shift_in_that_branch(self) -> None:
        response = self.pay(
            client=self.till,
            branch_id=str(self.a2.id),
            payment_method_id=self.cash,
            from_drawer=True,
        )
        self.assertEqual(self.error_code(response), "SHIFT_REQUIRED")

    def test_customer_side_methods_are_refused(self) -> None:
        credit = self.owner.post(
            "/api/v1/payment-methods", {"code": "credit", "name": "Due"}, format="json"
        ).data
        response = self.pay(payment_method_id=credit["id"])
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")

    def test_owner_may_overpay(self) -> None:
        paid = self.pay(amount="1000.00")
        self.assertEqual((paid.status_code, paid.data["payable_balance_after"]), (201, "-10.00"))


@tag("integration")
class ApprovalTests(PaymentApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.grant("supplier.manage", approval=False)
        self.bob_client = self.cashier()  # Bob works in A2

    def test_overpaying_needs_a_manager(self) -> None:
        within = self.pay(client=self.bob_client, amount="100.00")  # no role flag: no approval
        self.assertEqual(within.status_code, 201, within.data)
        refused = self.pay(client=self.bob_client, amount="900.00")  # owes 890.00
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        ok = self.pay(
            client=self.bob_client,
            amount="900.00",
            approval_id=self.approval("supplier_overpay", self.a2, self.supplier),
        )
        self.assertEqual((ok.status_code, ok.data["payable_balance_after"]), (201, "-10.00"))

    def test_role_flag_needs_a_manager_for_any_payment(self) -> None:
        RolePermission.objects.filter(
            role=self.cashier_a, permission__code="supplier.manage"
        ).update(requires_approval=True)
        refused = self.pay(client=self.bob_client, amount="100.00")
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        ok = self.pay(
            client=self.bob_client,
            amount="100.00",
            approval_id=self.approval("supplier_payment", self.a2),
        )
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_purchase_return_with_the_role_flag(self) -> None:
        self.grant("purchase.manage", approval=True)
        bob = self.cashier()
        body = {
            "supplier_id": self.supplier,
            "items": [{"variant_id": self.tea, "quantity": "1", "unit_cost": "41.25"}],
        }
        refused = bob.post("/api/v1/purchase-returns", body, format="json")
        self.assertEqual(self.error_code(refused), "APPROVAL_REQUIRED")
        ok = bob.post(
            "/api/v1/purchase-returns",
            {**body, "approval_id": self.approval("purchase_return", self.a2)},
            format="json",
        )
        # A2 holds no tea, so the default policy lets it go below zero
        self.assertEqual(ok.status_code, 201, ok.data)

    def test_managers_can_approve_purchasing(self) -> None:
        managers = self.bob_client.get("/api/v1/approvals/managers", {"action": "supplier_overpay"})
        self.assertEqual(managers.status_code, 200, managers.data)


@tag("integration")
class PaymentIsolationTests(PaymentApiTestCase):
    def test_another_shop_cannot_pay_this_supplier(self) -> None:
        self.pay()
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(self.error_code(self.pay(client=shop_b)), "NOT_FOUND")
        self.assertOnlyShops("supplier_payments")
