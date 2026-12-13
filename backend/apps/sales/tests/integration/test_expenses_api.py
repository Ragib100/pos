"""Expenses, notifications and job status (API.md 4.15, B1-12) through APIClient as the app
role, so RLS applies."""

from decimal import Decimal

from django.test import tag

from apps.accounts.models import BackgroundJob, Membership, Notification, Shift
from apps.accounts.services import notify
from apps.sales.models import ExpenseCategory
from apps.sales.tests.integration.test_sales_api import SaleApiTestCase

D = Decimal


class ExpenseApiTestCase(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.rent = ExpenseCategory.objects.create(shop_id=self.shop_a.id, name="Rent")
        self.shift_id = Shift.objects.get(user=self.alice, status="open").id

    def spend(self, client=None, **extra):
        body = {
            "branch_id": str(self.a1.id),
            "expense_category_id": str(self.rent.id),
            "amount": "200.00",
            "expense_date": "2026-12-13",
            "payment_method_id": self.cash,
            **extra,
        }
        return (client or self.till).post("/api/v1/expenses", body, format="json")


@tag("integration")
class ExpenseTests(ExpenseApiTestCase):
    def test_categories(self) -> None:
        made = self.owner.post("/api/v1/expense-categories", {"name": "Power"}, format="json")
        self.assertEqual(made.status_code, 201, made.data)
        dup = self.owner.post("/api/v1/expense-categories", {"name": "Power"}, format="json")
        self.assertEqual(self.error_code(dup), "VALIDATION_ERROR")
        names = [c["name"] for c in self.owner.get("/api/v1/expense-categories").data["results"]]
        self.assertEqual(names, ["Power", "Rent"])
        self.spend()
        used = self.owner.delete(f"/api/v1/expense-categories/{self.rent.id}")
        self.assertEqual(self.error_code(used), "CONFLICT")
        gone = self.owner.delete(f"/api/v1/expense-categories/{made.data['id']}")
        self.assertEqual(gone.status_code, 204)

    def test_drawer_expense_counts_in_the_shift(self) -> None:
        plain = self.spend(amount="1000.00", payment_method_id=self.card)
        self.assertEqual((plain.status_code, plain.data["from_drawer"]), (201, False))
        drawer = self.spend(from_drawer=True)
        self.assertEqual(drawer.status_code, 201, drawer.data)
        self.assertEqual(drawer.data["shift_id"], str(self.shift_id))
        summary = self.summary(self.till, self.shift_id)
        self.assertEqual(summary["drawer_expenses"], "200.00")
        card = self.spend(from_drawer=True, payment_method_id=self.card)
        self.assertEqual(self.error_code(card), "VALIDATION_ERROR")  # the drawer holds cash
        close = self.till.post(
            f"/api/v1/shifts/{self.shift_id}/close", {"counted_cash": "300.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "300.00")  # 500 - 200
        frozen = self.till.patch(
            f"/api/v1/expenses/{drawer.data['id']}", {"amount": "10.00"}, format="json"
        )
        self.assertEqual(self.error_code(frozen), "CONFLICT")
        self.assertEqual(
            self.error_code(self.till.delete(f"/api/v1/expenses/{drawer.data['id']}")), "CONFLICT"
        )
        changed = self.till.patch(
            f"/api/v1/expenses/{plain.data['id']}", {"amount": "900.00"}, format="json"
        )
        self.assertEqual(changed.data["amount"], "900.00")
        listed = self.owner.get("/api/v1/expenses", {"branch_id": str(self.a1.id)}).data
        self.assertEqual(len(listed["results"]), 2)

    def test_drawer_needs_an_open_shift(self) -> None:
        self.till.post(
            f"/api/v1/shifts/{self.shift_id}/close", {"counted_cash": "500.00"}, format="json"
        )
        response = self.spend(from_drawer=True)
        self.assertEqual(self.error_code(response), "SHIFT_REQUIRED")

    def test_permission_and_branch_scope(self) -> None:
        self.assertEqual(self.error_code(self.spend(client=self.cashier())), "PERMISSION_DENIED")
        bob = self.cashier("expense.manage")
        self.assertEqual(self.error_code(self.spend(client=bob)), "VALIDATION_ERROR")  # A1


@tag("integration")
class NotificationAndJobTests(ExpenseApiTestCase):
    def test_only_my_notifications(self) -> None:
        notify(self.shop_a.id, [self.alice.id], "system", "For Alice")
        notify(self.shop_a.id, [self.bob.id], "system", "For Bob")
        mine = self.owner.get("/api/v1/notifications").data["results"]
        self.assertEqual([n["title"] for n in mine], ["For Alice"])
        self.assertEqual(self.owner.get("/api/v1/notifications/unread-count").data["count"], 1)
        read = self.owner.post(f"/api/v1/notifications/{mine[0]['id']}/read")
        self.assertTrue(read.data["is_read"])
        self.assertEqual(self.owner.get("/api/v1/notifications/unread-count").data["count"], 0)
        bobs = Notification.objects.get(user=self.bob).id
        self.assertEqual(
            self.error_code(self.owner.post(f"/api/v1/notifications/{bobs}/read")), "NOT_FOUND"
        )
        notify(self.shop_a.id, [self.alice.id], "system", "Another")
        self.assertEqual(self.owner.post("/api/v1/notifications/read-all").status_code, 204)
        unread = self.owner.get("/api/v1/notifications", {"is_read": "false"}).data["results"]
        self.assertEqual(unread, [])

    def test_job_status_stays_in_the_shop(self) -> None:
        job = BackgroundJob.objects.create(
            shop_id=self.shop_a.id,
            job_type="shop_export",
            status="done",
            progress=100,
            result_path=f"{self.shop_a.id}/exports/all.zip",
            requested_by=self.alice,
        )
        data = self.owner.get(f"/api/v1/jobs/{job.id}").data
        self.assertEqual(
            (data["type"], data["status"], data["progress"]), ("shop_export", "done", 100)
        )
        self.assertTrue(data["result_url"])
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(self.error_code(shop_b.get(f"/api/v1/jobs/{job.id}")), "NOT_FOUND")
        self.assertEqual(shop_b.get("/api/v1/expenses").data["results"], [])
        for table in ("expenses", "expense_categories", "notifications", "background_jobs"):
            self.assertOnlyShops(table)

    def test_alert_settings(self) -> None:
        settings = self.owner.get("/api/v1/settings").data
        self.assertEqual(
            (settings["due_alert_days"], settings["cash_difference_alert"]), (30, "0.00")
        )
        changed = self.owner.patch(
            "/api/v1/settings",
            {"due_alert_days": 15, "cash_difference_alert": "50.00"},
            format="json",
        )
        self.assertEqual(changed.status_code, 200, changed.data)
