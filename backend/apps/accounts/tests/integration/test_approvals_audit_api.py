"""Approvals (single use, D-034) and the audit_logs endpoint (permission `audit.view`, cursor
pagination). As the app role, so RLS applies."""

from datetime import timedelta
from uuid import uuid4

from django.db import IntegrityError, transaction
from django.test import tag
from django.utils import timezone

from apps.accounts import services
from apps.accounts.models import Approval, Membership, Permission, RolePermission
from apps.accounts.tests.integration.test_auth_api import AuthApiTestCase
from apps.audit import services as audit


@tag("integration")
class ApprovalTests(AuthApiTestCase):
    def approval(self, **extra: object) -> Approval:
        fields = {
            "shop_id": self.shop_a.id,
            "branch": self.a1,
            "requested_by": self.bob,
            "approved_by": self.alice,
            "action": Approval.Action.VOID_SALE,
            "expires_at": timezone.now() + timedelta(minutes=5),
            **extra,
        }
        return Approval.objects.create(**fields)

    def consume(self, approval: Approval | None, **extra: object) -> Approval:
        args = {"requested_by": self.bob.id, "branch_id": self.a1.id, **extra}
        return services.consume_approval(
            approval.id if approval else None, Approval.Action.VOID_SALE, **args
        )

    def test_an_approval_is_used_once(self) -> None:
        approval = self.approval()
        self.assertIsNotNone(self.consume(approval).used_at)
        with self.assertRaises(services.ApprovalRequired):
            self.consume(approval)

    def test_it_must_match_the_action_user_branch_record_and_time(self) -> None:
        entity = uuid4()
        cases = [
            (self.approval(action=Approval.Action.CASH_OUT), {}),
            (self.approval(), {"requested_by": self.alice.id}),
            (self.approval(), {"branch_id": self.a2.id}),
            (self.approval(expires_at=timezone.now() - timedelta(seconds=1)), {}),
            (self.approval(entity_id=entity), {"entity_id": uuid4()}),
        ]
        for approval, extra in cases:
            with self.subTest(extra=extra), self.assertRaises(services.ApprovalRequired):
                self.consume(approval, **extra)
        with self.assertRaises(services.ApprovalRequired):
            self.consume(None)
        self.assertIsNotNone(self.consume(self.approval(entity_id=entity), entity_id=entity))

    def test_branch_must_be_in_the_same_shop_and_rows_are_scoped(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.approval(shop_id=self.shop_b.id)  # branch a1 belongs to shop A
        self.approval()
        self.use_shops(self.shop_b)
        self.assertFalse(Approval.objects.exists())


@tag("integration")
class AuditLogApiTests(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        for n in range(3):
            audit.record(
                "role.update",
                "role",
                self.cashier_a.id,
                actor_user_id=self.alice.id,
                shop_id=self.shop_a.id,
                new_data={"n": n},
            )
        audit.record(
            "member.update",
            "membership",
            self.bob_a.id,
            actor_user_id=self.alice.id,
            shop_id=self.shop_a.id,
        )
        audit.record(
            "role.update",
            "role",
            self.owner_b.id,
            actor_user_id=self.alice.id,
            shop_id=self.shop_b.id,
        )

    def signed_in(self, phone: str, membership: Membership, branch) -> object:
        token = self.choose(self.bearer(self.native_token(phone)), membership, branch).data["token"]
        return self.bearer(token)

    def test_owner_sees_only_this_shops_rows_newest_first(self) -> None:
        response = self.signed_in("01700000001", self.alice_a, self.a1).get("/api/v1/audit-logs")
        self.assertEqual(response.status_code, 200, response.data)
        rows = response.data["results"]
        self.assertEqual(len(rows), 4)  # not shop B's row
        self.assertEqual(rows[0]["action"], "member.update")
        self.assertEqual(rows[0]["actor"], {"id": str(self.alice.id), "full_name": "Alice"})
        self.assertIsNone(response.data["next"])

    def test_cursor_pages_and_filters(self) -> None:
        client = self.signed_in("01700000001", self.alice_a, self.a1)
        first = client.get("/api/v1/audit-logs", {"limit": 2})
        self.assertEqual(len(first.data["results"]), 2)
        self.assertIsNotNone(first.data["next"])
        second = client.get("/api/v1/audit-logs", {"limit": 2, "cursor": first.data["next"]})
        ids = {r["id"] for r in first.data["results"]} | {r["id"] for r in second.data["results"]}
        self.assertEqual(len(ids), 4)
        filtered = client.get("/api/v1/audit-logs", {"entity_type": "membership"})
        self.assertEqual([r["action"] for r in filtered.data["results"]], ["member.update"])
        bad = client.get("/api/v1/audit-logs", {"date_from": "not-a-date"})
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")

    def test_needs_the_audit_view_permission(self) -> None:
        client = self.signed_in("01700000002", self.bob_a, self.a2)
        refused = client.get("/api/v1/audit-logs")
        self.assertEqual(
            (refused.status_code, self.error_code(refused)), (403, "PERMISSION_DENIED")
        )
        view = Permission.objects.create(code="audit.view", description="See the audit log")
        RolePermission.objects.create(shop_id=self.shop_a.id, role=self.cashier_a, permission=view)
        self.assertEqual(client.get("/api/v1/audit-logs").status_code, 200)

    def test_needs_a_shop_context(self) -> None:
        response = self.bearer(self.native_token()).get("/api/v1/audit-logs")
        self.assertEqual(self.error_code(response), "AUTH_CONTEXT_REQUIRED")
