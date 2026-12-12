"""Shifts and cash (API.md 4.7; rule 9, D-032, D-038, D-042, D-083) through APIClient as the app
role, so RLS applies."""

from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.db import DatabaseError, transaction
from django.test import override_settings, tag
from django.utils import timezone

from apps.accounts.models import (
    Approval,
    Membership,
    Permission,
    Register,
    RolePermission,
    Shift,
    ZReport,
)
from apps.accounts.tests.integration.test_auth_api import AuthApiTestCase

STEP_RESULT: dict = {}


def fake_sales_step(shift_id) -> dict:
    return STEP_RESULT


class ShiftTestCase(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.r2 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a2,
            code="R2",
            name="Counter 2",
            device_token_hash="2" * 64,
        )
        for code, approval in (("shift.use", False), ("cash.move", True)):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
                requires_approval=approval,
            )
        self.bob = self.at_register("01700000002", self.bob_a, self.a2, self.r2)
        self.alice = self.at_register("01700000001", self.alice_a, self.a1, self.r1)

    def at_register(self, phone, membership, branch, register):
        token = self.choose(
            self.bearer(self.native_token(phone)), membership, branch, register
        ).data["token"]
        return self.bearer(token)

    def open(self, client, cash: str = "1000.00", key: str | None = None):
        body = {"client_request_id": key or str(uuid4()), "opening_cash": cash}
        return client.post("/api/v1/shifts", body, format="json")


@tag("integration")
class OpenShiftTests(ShiftTestCase):
    def test_open_is_idempotent(self) -> None:
        first = self.open(self.bob, key="k1")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(
            (first.data["register"]["name"], first.data["status"]), ("Counter 2", "open")
        )
        again = self.open(self.bob, key="k1")
        self.assertEqual((again.status_code, again.data["id"]), (200, first.data["id"]))

    def test_one_open_shift_per_user_and_per_register(self) -> None:
        self.open(self.bob)
        twice = self.open(self.bob)
        self.assertEqual((twice.status_code, self.error_code(twice)), (409, "SHIFT_ALREADY_OPEN"))
        Membership.objects.filter(pk=self.bob_a.pk).update(all_branches=True)
        self.use_shops(self.shop_a)
        carol_register = self.r2  # Alice tries Bob's register
        alice_r2 = self.at_register("01700000001", self.alice_a, self.a2, carol_register)
        taken = self.open(alice_r2)
        self.assertEqual(self.error_code(taken), "SHIFT_ALREADY_OPEN")

    def test_a_user_has_one_open_shift_across_shops(self) -> None:
        self.assertEqual(self.open(self.alice).status_code, 201)
        self.use_shops(self.shop_b)
        b_register = Register.objects.create(
            shop_id=self.shop_b.id,
            branch=self.b1,
            code="R1",
            name="B counter",
            device_token_hash="3" * 64,
        )
        alice_b = self.at_register(
            "01700000001",
            Membership.objects.get(shop_id=self.shop_b.id, user=self.alice_a.user),
            self.b1,
            b_register,
        )
        self.assertEqual(self.error_code(self.open(alice_b)), "SHIFT_ALREADY_OPEN")

    def test_needs_a_register_and_the_permission(self) -> None:
        web = self.bearer(
            self.choose(self.bearer(self.native_token()), self.alice_a, self.a1).data["token"]
        )
        self.assertEqual(self.error_code(self.open(web)), "AUTH_CONTEXT_REQUIRED")
        RolePermission.objects.filter(role=self.cashier_a, permission__code="shift.use").delete()
        self.assertEqual(self.error_code(self.open(self.bob)), "PERMISSION_DENIED")

    def test_current_shift(self) -> None:
        self.assertIsNone(self.bob.get("/api/v1/shifts/current").data["shift"])
        opened = self.open(self.bob)
        current = self.bob.get("/api/v1/shifts/current").data["shift"]
        self.assertEqual(
            (current["id"], current["register"]["id"]), (opened.data["id"], str(self.r2.id))
        )


@tag("integration")
class CashAndCloseTests(ShiftTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.shift_id = self.open(self.bob).data["id"]
        self.url = f"/api/v1/shifts/{self.shift_id}"

    def move(self, client, direction: str, amount: str, **extra):
        body = {"direction": direction, "amount": amount, "reason": "test", **extra}
        return client.post(f"{self.url}/cash-movements", body, format="json")

    def approval(self, **extra) -> Approval:
        return Approval.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a2,
            requested_by=self.bob_a.user,
            approved_by=self.alice_a.user,
            action="cash_out",
            expires_at=timezone.now() + timedelta(minutes=5),
            **extra,
        )

    def test_cashier_counts_blind_until_close(self) -> None:
        self.assertIsNone(self.bob.get(self.url).data["expected_cash"])
        self.move(self.bob, "in", "100.00")
        self.assertEqual(self.alice.get(self.url).data["expected_cash"], "1100.00")  # live
        RolePermission.objects.create(
            shop_id=self.shop_a.id,
            role=self.cashier_a,
            permission=Permission.objects.get(code="shift.view_all"),
        )
        self.assertEqual(self.bob.get(self.url).status_code, 200)

    def test_cash_out_needs_an_approval_for_this_role(self) -> None:
        self.assertEqual(self.move(self.bob, "in", "200.00").status_code, 201)
        refused = self.move(self.bob, "out", "50.00")
        self.assertEqual(
            (refused.status_code, self.error_code(refused)), (403, "APPROVAL_REQUIRED")
        )
        approval = self.approval()
        ok = self.move(self.bob, "out", "50.00", approval_id=str(approval.id))
        self.assertEqual(ok.status_code, 201, ok.data)
        reused = self.move(self.bob, "out", "10.00", approval_id=str(approval.id))
        self.assertEqual(self.error_code(reused), "APPROVAL_REQUIRED")  # single use
        self.assertEqual(self.move(self.alice, "out", "10.00").status_code, 201)  # owner
        summary = self.bob.get(f"{self.url}/summary").data
        self.assertEqual((summary["cash_in"], summary["cash_out"]), ("200.00", "60.00"))

    def test_close_freezes_the_z_report(self) -> None:
        self.move(self.bob, "in", "200.00")
        self.move(self.alice, "out", "50.00")
        self.assertEqual(self.bob.get(f"{self.url}/z-report").status_code, 404)  # still open
        closed = self.bob.post(
            f"{self.url}/close", {"counted_cash": "1100", "note": "short"}, format="json"
        )
        self.assertEqual(closed.status_code, 200, closed.data)
        self.assertEqual(closed.data["shift"]["expected_cash"], "1150.00")
        self.assertEqual(closed.data["shift"]["cash_difference"], "-50.00")
        summary = closed.data["z_report"]["summary"]
        self.assertEqual(
            (summary["opening_cash"], summary["cash_in"], summary["cash_out"]),
            ("1000.00", "200.00", "50.00"),
        )
        self.assertEqual(summary["counted_cash"], "1100.00")
        self.assertEqual(closed.data["z_report"]["cashier"]["full_name"], "Bob")
        self.assertEqual(self.bob.get(f"{self.url}/z-report").data["summary"], summary)
        again = self.bob.post(f"{self.url}/close", {"counted_cash": "1"}, format="json")
        self.assertEqual((again.status_code, self.error_code(again)), (409, "CONFLICT"))
        late = self.move(self.alice, "in", "5.00")
        self.assertEqual(self.error_code(late), "SHIFT_REQUIRED")
        with self.assertRaises(DatabaseError), transaction.atomic():
            ZReport.objects.filter(shift_id=self.shift_id).update(summary={})  # frozen

    @override_settings(SHIFT_TOTALS_STEPS=[f"{__name__}.fake_sales_step"])
    def test_parts_from_other_apps_and_pending_payments(self) -> None:
        STEP_RESULT.clear()
        STEP_RESULT.update(
            {
                "cash_payments_in": Decimal("300"),
                "sales_count": 2,
                "sales_total": Decimal("450"),
                "by_payment_method": {"cash": Decimal("300"), "card": Decimal("150")},
                "pending_payments": 1,
            }
        )
        pending = self.bob.post(f"{self.url}/close", {"counted_cash": "1300"}, format="json")
        self.assertEqual((pending.status_code, self.error_code(pending)), (409, "PAYMENT_PENDING"))
        STEP_RESULT["pending_payments"] = 0
        closed = self.bob.post(f"{self.url}/close", {"counted_cash": "1300"}, format="json")
        self.assertEqual(closed.data["shift"]["expected_cash"], "1300.00")
        self.assertEqual(closed.data["z_report"]["summary"]["sales_count"], 2)

    def test_others_shifts_are_hidden_from_a_cashier(self) -> None:
        alice_shift = self.open(self.alice).data["id"]
        self.assertEqual(self.bob.get(f"/api/v1/shifts/{alice_shift}").status_code, 404)
        self.assertEqual(self.alice.get(self.url).status_code, 200)  # the owner sees all

    def test_list_needs_view_all_and_filters(self) -> None:
        self.assertEqual(self.error_code(self.bob.get("/api/v1/shifts")), "PERMISSION_DENIED")
        listed = self.alice.get("/api/v1/shifts", {"user_id": str(self.bob_a.user_id)})
        self.assertEqual([s["id"] for s in listed.data["results"]], [self.shift_id])
        self.assertIsNone(listed.data["next"])

    def test_other_shops_cannot_see_the_shift(self) -> None:
        self.use_shops(self.shop_b)
        self.assertFalse(Shift.objects.exists())
        self.assertOnlyShops("shifts")


@tag("integration")
class ShiftsAcrossBranchesAndShopsTests(ShiftTestCase):
    """M4 exit criterion: one cashier works shifts in two branches and two shops one after the
    other, each with its own opening cash and Z-report."""

    def work_shift(self, client, opening: str, counted: str) -> dict:
        shift = self.open(client, opening)
        self.assertEqual(shift.status_code, 201, shift.data)
        closed = client.post(
            f"/api/v1/shifts/{shift.data['id']}/close", {"counted_cash": counted}, format="json"
        )
        self.assertEqual(closed.status_code, 200, closed.data)
        return closed.data

    def test_one_after_the_other(self) -> None:
        Membership.objects.filter(pk=self.alice_a.pk).update(all_branches=True)
        first = self.work_shift(self.alice, "500.00", "500.00")  # shop A, branch A1
        alice_a2 = self.at_register("01700000001", self.alice_a, self.a2, self.r2)
        second = self.work_shift(alice_a2, "300.00", "310.00")  # shop A, branch A2
        self.use_shops(self.shop_b)
        b_register = Register.objects.create(
            shop_id=self.shop_b.id,
            branch=self.b1,
            code="R1",
            name="B counter",
            device_token_hash="4" * 64,
        )
        alice_b = self.at_register(
            "01700000001",
            Membership.objects.get(shop_id=self.shop_b.id, user=self.alice_a.user),
            self.b1,
            b_register,
        )
        third = self.work_shift(alice_b, "1000.00", "990.00")  # shop B
        reports = [r["z_report"] for r in (first, second, third)]
        self.assertEqual(
            [r["summary"]["opening_cash"] for r in reports], ["500.00", "300.00", "1000.00"]
        )
        self.assertEqual(
            [r["summary"]["cash_difference"] for r in reports], ["0.00", "10.00", "-10.00"]
        )
        self.assertEqual([r["branch"]["name"] for r in reports], ["Main", "Second", "B main"])
        self.assertEqual(reports[2]["shop"]["name"], "Shop B")
