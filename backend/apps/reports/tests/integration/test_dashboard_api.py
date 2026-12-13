"""The dashboard (API.md 4.10, B1-07, FR-RP-01, D-100) through APIClient as the app role, so RLS
applies. M7 exit criterion: a cashier cannot see profit."""

from decimal import Decimal

from django.test import tag

from apps.accounts.models import Membership, Permission, Register, RolePermission
from apps.catalog.models import BranchVariant
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

D = Decimal
DASHBOARD = "/api/v1/reports/dashboard"


@tag("integration")
class DashboardTests(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.sell()  # 2 tea: 115.00 cash, cost 80
        card = {
            "payment_method_id": self.card,
            "amount": "58.00",
            "transaction_ref": "T1",
            "confirmed": True,
        }
        self.sell(lines=[self.line("1")], payments=[card])  # 1 tea: 58.00 card, cost 40
        self.sell(status="held")  # not counted
        voided = self.sell().data  # counted only until voided
        self.till.post(f"{SALES}/{voided['id']}/void", {"reason": "x"}, format="json")

    def test_owner_sees_the_day(self) -> None:
        data = self.owner.get(DASHBOARD).data
        self.assertEqual(
            (data["scope"], data["sales_total"], data["bills_count"], data["average_bill"]),
            ("all", "173.00", 2, "86.50"),
        )
        self.assertEqual(data["profit"], "30.00")  # 150 without VAT - 120 cost
        self.assertEqual(len(data["sales_by_hour"]), 24)
        self.assertEqual(sum(D(h["total"]) for h in data["sales_by_hour"]), D("173.00"))
        self.assertEqual(
            data["payment_split"],
            [{"method": "card", "amount": "58.00"}, {"method": "cash", "amount": "115.00"}],
        )
        (shift,) = data["open_shifts"]
        self.assertEqual((shift["user"], shift["register"]), ("Alice", "Counter 1"))

    def test_low_stock(self) -> None:
        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, variant_id=self.tea, min_stock=D("20")
        )
        (row,) = self.owner.get(DASHBOARD).data["low_stock"]
        self.assertEqual(
            (row["variant"]["sku"], row["quantity"], row["min_stock"]), ("TEA-1", "7.000", "20.000")
        )

    def test_a_cashier_sees_only_their_sales_and_no_profit(self) -> None:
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
        data = bob.get(DASHBOARD).data
        self.assertEqual(
            (data["scope"], data["sales_total"], data["bills_count"], data["profit"]),
            ("own", "58.00", 1, None),
        )
        self.assertEqual((data["open_shifts"], data["low_stock"]), ([], []))

    def test_other_days_branches_and_permission(self) -> None:
        empty = self.owner.get(DASHBOARD, {"date": "2020-01-01"}).data
        self.assertEqual(
            (empty["sales_total"], empty["bills_count"], empty["average_bill"]), ("0.00", 0, "0.00")
        )
        a2 = self.owner.get(DASHBOARD, {"branch_id": str(self.a2.id)}).data
        self.assertEqual(a2["bills_count"], 0)
        self.use_shops(self.shop_b)
        other = self.b1.id
        self.use_shops(self.shop_a)
        refused = self.owner.get(DASHBOARD, {"branch_id": str(other)})
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")
        self.assertEqual(self.error_code(self.cashier().get(DASHBOARD)), "PERMISSION_DENIED")

    def test_another_shop_sees_none_of_it(self) -> None:
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        data = shop_b.get(DASHBOARD).data
        self.assertEqual(
            (data["sales_total"], data["bills_count"], data["open_shifts"]), ("0.00", 0, [])
        )
