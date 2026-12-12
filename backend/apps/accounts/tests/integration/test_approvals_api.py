"""Approvals (API.md 4.2; D-043, D-083): who can approve, manager PIN with lockout, no
self-approval, lifetime from the shop's `approval_minutes`. As the app role, so RLS applies."""

from datetime import timedelta

from django.contrib.auth.hashers import make_password
from django.test import tag
from django.utils import timezone

from apps.accounts.models import (
    Approval,
    Membership,
    MembershipBranch,
    Permission,
    Role,
    RolePermission,
    Shop,
    User,
)
from apps.accounts.tests.integration.test_auth_api import PASSWORD
from apps.accounts.tests.integration.test_shifts_api import ShiftTestCase
from apps.audit.models import AuditLog


class ApprovalTestCase(ShiftTestCase):
    def setUp(self) -> None:
        super().setUp()
        Membership.objects.filter(pk=self.alice_a.pk).update(pin_hash=make_password("1234"))
        self.manager_role = Role.objects.create(shop_id=self.shop_a.id, name="Manager")
        RolePermission.objects.create(
            shop_id=self.shop_a.id,
            role=self.manager_role,
            permission=Permission.objects.get(code="cash.move.approve"),
        )
        carol = User.objects.create_user("01700000005", PASSWORD, full_name="Carol")
        self.carol_a = Membership.objects.create(
            shop_id=self.shop_a.id,
            user=carol,
            role=self.manager_role,
            pin_hash=make_password("5678"),
        )
        MembershipBranch.objects.create(
            shop_id=self.shop_a.id, membership=self.carol_a, branch=self.a2
        )

    def managers(self, client, action: str = "cash_out") -> list[str]:
        response = client.get("/api/v1/approvals/managers", {"action": action})
        self.assertEqual(response.status_code, 200, response.data)
        return [m["full_name"] for m in response.data]

    def approve(self, client, manager: Membership, pin: str, action: str = "cash_out"):
        body = {"action": action, "manager_user_id": str(manager.user_id), "pin": pin}
        return client.post("/api/v1/approvals", body, format="json")


@tag("integration")
class ApproverListTests(ApprovalTestCase):
    def test_lists_owners_and_roles_that_can_approve_in_this_branch(self) -> None:
        self.assertEqual(self.managers(self.bob), ["Alice", "Carol"])
        self.assertEqual(self.managers(self.bob, "void_sale"), ["Alice"])  # Carol lacks sale.void

    def test_needs_a_pin_the_branch_and_approval_free_code(self) -> None:
        Membership.objects.filter(pk=self.carol_a.pk).update(pin_hash="")
        self.assertEqual(self.managers(self.bob), ["Alice"])
        Membership.objects.filter(pk=self.carol_a.pk).update(pin_hash=make_password("5678"))
        RolePermission.objects.filter(role=self.manager_role).update(requires_approval=True)
        self.assertEqual(self.managers(self.bob), ["Alice"])
        RolePermission.objects.filter(role=self.manager_role).update(requires_approval=False)
        MembershipBranch.objects.filter(membership=self.carol_a).update(branch=self.a1)
        self.assertEqual(self.managers(self.bob), ["Alice"])  # Carol only works at A1

    def test_the_requester_is_never_listed(self) -> None:
        self.assertEqual(self.managers(self.alice), [])  # only Alice could, and she is asking

    def test_action_is_required_and_checked(self) -> None:
        response = self.bob.get("/api/v1/approvals/managers", {"action": "nope"})
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")


@tag("integration")
class CreateApprovalTests(ApprovalTestCase):
    def test_a_correct_pin_gives_a_single_use_approval_for_the_cash_out(self) -> None:
        response = self.approve(self.bob, self.carol_a, "5678")
        self.assertEqual(response.status_code, 201, response.data)
        approval = Approval.objects.get(id=response.data["approval_id"])
        self.assertEqual(
            (approval.requested_by_id, approval.approved_by_id),
            (self.bob_a.user_id, self.carol_a.user_id),
        )
        minutes = (approval.expires_at - timezone.now()).total_seconds() / 60
        self.assertAlmostEqual(minutes, 5, delta=0.5)  # the shop's approval_minutes
        shift = self.open(self.bob).data["id"]
        body = {
            "direction": "out",
            "amount": "20.00",
            "reason": "change",
            "approval_id": response.data["approval_id"],
        }
        moved = self.bob.post(f"/api/v1/shifts/{shift}/cash-movements", body, format="json")
        self.assertEqual(moved.status_code, 201, moved.data)
        self.assertTrue(AuditLog.objects.filter(action="approval.create").exists())

    def test_lifetime_comes_from_the_shop_setting(self) -> None:
        shop = Shop.objects.get(id=self.shop_a.id)
        Shop.objects.filter(id=shop.id).update(settings={**shop.settings, "approval_minutes": 15})
        response = self.approve(self.bob, self.carol_a, "5678")
        approval = Approval.objects.get(id=response.data["approval_id"])
        minutes = (approval.expires_at - timezone.now()).total_seconds() / 60
        self.assertAlmostEqual(minutes, 15, delta=0.5)

    def test_wrong_pins_count_toward_the_managers_lockout(self) -> None:
        for _ in range(4):
            wrong = self.approve(self.bob, self.carol_a, "0000")
            self.assertEqual(self.error_code(wrong), "AUTH_INVALID_CREDENTIALS")
        locked = self.approve(self.bob, self.carol_a, "0000")
        self.assertEqual((locked.status_code, self.error_code(locked)), (403, "AUTH_LOCKED"))
        self.assertEqual(
            self.error_code(self.approve(self.bob, self.carol_a, "5678")), "AUTH_LOCKED"
        )
        self.use_shops(self.shop_a)
        self.carol_a.refresh_from_db()
        self.assertGreater(self.carol_a.pin_locked_until, timezone.now() + timedelta(minutes=4))
        self.assertFalse(Approval.objects.exists())

    def test_no_self_approval(self) -> None:
        response = self.approve(self.alice, self.alice_a, "1234")
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")
        self.assertIn("manager_user_id", response.data["error"]["details"])

    def test_someone_who_cannot_approve_is_refused(self) -> None:
        response = self.approve(self.bob, self.carol_a, "5678", action="void_sale")
        self.assertEqual(
            (response.status_code, self.error_code(response)), (403, "PERMISSION_DENIED")
        )

    def test_other_shops_do_not_see_approvals(self) -> None:
        self.approve(self.bob, self.carol_a, "5678")
        self.use_shops(self.shop_b)
        self.assertFalse(Approval.objects.exists())
