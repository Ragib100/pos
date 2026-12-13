"""Sales and stock reports and the sales-stock reconciliation (API.md 4.10, B2-07; FR-RP-02,
FR-RP-06, D-066, D-101) through APIClient as the app role, so RLS applies."""

from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from django.db import transaction
from django.test import tag

from apps.accounts.models import Membership, Permission, Register, RolePermission, Shop
from apps.accounts.selectors import shop_today
from apps.inventory import services as stock
from apps.sales.tests.integration.test_sales_api import SaleApiTestCase
from apps.sales.tests.integration.test_sales_list_api import MixedBillTestCase

D = Decimal
SALES_REPORT = "/api/v1/reports/sales"
STOCK_REPORT = "/api/v1/reports/stock"


def today_range(shop_id) -> dict[str, str]:
    today = str(shop_today(shop_id))
    return {"date_from": today, "date_to": today}


@tag("integration")
class SalesReportTests(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.sell()  # 115.00 cash
        card = {
            "payment_method_id": self.card,
            "amount": "58.00",
            "transaction_ref": "T",
            "confirmed": True,
        }
        self.sell(lines=[self.line("1")], payments=[card])  # 58.00 card

    def report(self, client=None, **query):
        response = (client or self.owner).get(
            SALES_REPORT, {"group_by": "day", **today_range(self.shop_a.id), **query}
        )
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def test_one_business_day(self) -> None:
        data = self.report()
        (row,) = data["rows"]
        self.assertEqual(
            (row["period"], row["bills"], row["sales_total"], row["tax_total"], row["net_total"]),
            (str(shop_today(self.shop_a.id)), 2, "173.00", "23.00", "173.00"),
        )
        self.assertEqual((data["totals"]["bills"], data["totals"]["sales_total"]), (2, "173.00"))
        self.assertEqual(data["checks"], {"stock_matches_sales": True, "mismatches": []})

    def test_weeks_months_and_filters(self) -> None:
        week = self.report(group_by="week")["rows"][0]["period"]
        self.assertEqual(date.fromisoformat(week).weekday(), 0)  # weeks start on Monday
        month = self.report(group_by="month")["rows"][0]["period"]
        self.assertTrue(month.endswith("-01"))
        by_card = self.report(payment_method_id=self.card)
        self.assertEqual(by_card["totals"]["sales_total"], "58.00")
        empty = self.report(date_from="2020-01-01", date_to="2020-01-31")
        self.assertEqual((empty["rows"], empty["totals"]["bills"]), ([], 0))

    def test_bad_ranges(self) -> None:
        for query in (
            {"group_by": "year"},
            {"date_from": "2026-12-10", "date_to": "2026-12-01"},
            {"date_from": "2024-01-01", "date_to": "2026-12-01"},
        ):
            response = self.owner.get(
                SALES_REPORT, {"group_by": "day", **today_range(self.shop_a.id), **query}
            )
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR", query)

    def test_a_cashier_sees_only_their_own(self) -> None:
        r2 = Register.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, code="R2", name="C2", device_token_hash="2" * 64
        )
        for code in ("shift.use", "sale.create", "report.sales"):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        Membership.objects.filter(pk=self.bob_a.pk).update(all_branches=True)
        bob = self.at_register("01700000002", self.bob_a, self.a1, r2)
        self.open_shift(bob)
        self.sell(client=bob, lines=[self.line("1")], payments=[self.cash_pay("58.00")])
        data = self.report(client=bob)
        self.assertEqual(
            (data["scope"], data["totals"]["sales_total"], data["checks"]), ("own", "58.00", None)
        )

    def test_a_stock_movement_without_a_bill_is_flagged(self) -> None:
        with transaction.atomic():
            stock.post_changes(
                stock.Who(self.alice.id, self.shop_a.id, self.alice_a.id, self.a1.id),
                self.a1.id,
                "sale",
                "sale",
                uuid4(),
                [stock.StockChange(UUID(self.tea), D("-1"))],
            )
        checks = self.report()["checks"]
        self.assertFalse(checks["stock_matches_sales"])
        (bad,) = checks["mismatches"]
        self.assertEqual(
            (bad["variant"]["sku"], bad["sold"], bad["stock_out"]), ("TEA-1", "3.000", "4.000")
        )

    def test_a_void_on_the_same_day_balances(self) -> None:
        voided = self.sell().data
        self.till.post(f"/api/v1/sales/{voided['id']}/void", {"reason": "x"}, format="json")
        self.assertTrue(self.report()["checks"]["stock_matches_sales"])


@tag("integration")
class MixedBillReconciliationTests(MixedBillTestCase):
    def test_pieces_boxes_weight_batches_and_combos_reconcile(self) -> None:
        lines = self.mixed_lines()
        total = self.till.post("/api/v1/sales/preview", {"lines": lines}, format="json").data[
            "grand_total"
        ]
        self.assertEqual(self.sell(lines=lines, payments=[self.cash_pay(total)]).status_code, 201)
        data = self.owner.get(SALES_REPORT, {"group_by": "day", **today_range(self.shop_a.id)}).data
        self.assertEqual(data["checks"], {"stock_matches_sales": True, "mismatches": []})


@tag("integration")
class StockReportTests(MixedBillTestCase):
    def test_quantities_values_and_expiry(self) -> None:
        data = self.owner.get(STOCK_REPORT).data
        items = {i["variant"]["sku"]: i for i in data["items"]}
        self.assertEqual(
            (items["TEA-1"]["quantity"], items["TEA-1"]["avg_cost"], items["TEA-1"]["stock_value"]),
            ("50.000", "40.00", "2000.00"),
        )
        self.assertEqual(items["NAPA"]["quantity"], "60.000")
        self.assertEqual(items["NAPA"]["avg_cost"], "1.10")  # (30 x 1.00 + 30 x 1.20) / 60
        self.assertIsNone(items["TEA-1"]["expiry_status"])
        self.assertEqual(items["NAPA"]["earliest_expiry"], "2027-01-31")
        self.assertEqual(data["total_value"], str(sum(D(i["stock_value"]) for i in data["items"])))

    def test_expiry_status_follows_the_warning_days(self) -> None:
        days_left = (date(2027, 1, 31) - shop_today(self.shop_a.id)).days
        Shop.objects.filter(id=self.shop_a.id).update(
            settings={"expiry_warning_days": days_left + 1}
        )
        items = {i["variant"]["sku"]: i for i in self.owner.get(STOCK_REPORT).data["items"]}
        self.assertEqual(items["NAPA"]["expiry_status"], "expiring")
        Shop.objects.filter(id=self.shop_a.id).update(settings={"expiry_warning_days": 0})
        items = {i["variant"]["sku"]: i for i in self.owner.get(STOCK_REPORT).data["items"]}
        self.assertEqual(items["NAPA"]["expiry_status"], "ok")

    def test_as_of_reads_the_ledger(self) -> None:
        yesterday = str(shop_today(self.shop_a.id) - timedelta(days=1))
        data = self.owner.get(STOCK_REPORT, {"as_of": yesterday}).data
        self.assertTrue(all(i["quantity"] == "0.000" for i in data["items"]))  # opened today

    def test_cost_needs_its_permission(self) -> None:
        for code in ("report.stock",):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        data = self.cashier().get(STOCK_REPORT).data  # Bob works in A2: nothing there
        self.assertIsNone(data["total_value"])

    def test_another_shop_sees_none_of_it(self) -> None:
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(shop_b.get(STOCK_REPORT).data["items"], [])
        report = shop_b.get(SALES_REPORT, {"group_by": "day", **today_range(self.shop_b.id)}).data
        self.assertEqual(report["rows"], [])
