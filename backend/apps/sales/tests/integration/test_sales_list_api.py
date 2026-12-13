"""Sales list and detail, the stock and price side of a mixed bill, and the 3-second bill
(API.md 4.8, B2-05, NFR-01, D-098) through APIClient as the app role, so RLS applies."""

import time
from decimal import Decimal
from uuid import uuid4

from django.db import connection
from django.test import tag
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import Membership, Permission, Register, RolePermission
from apps.catalog.models import ComboItem, UnitConversion
from apps.inventory.models import StockLevel
from apps.inventory.selectors import ledger_mismatches
from apps.sales.models import Sale
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

D = Decimal


class ListTestCase(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.r2 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a2,
            code="R2",
            name="Counter 2",
            device_token_hash="2" * 64,
        )
        for code in ("shift.use", "sale.create"):
            RolePermission.objects.create(
                shop_id=self.shop_a.id,
                role=self.cashier_a,
                permission=Permission.objects.get(code=code),
            )
        self.bob_till = self.at_register("01700000002", self.bob_a, self.a2, self.r2)
        self.open_shift(self.bob_till)

    def results(self, client, **query):
        response = client.get(SALES, query)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data["results"]


@tag("integration")
class ListAndGetTests(ListTestCase):
    def test_filters_and_newest_first(self) -> None:
        first = self.sell().data
        second = self.sell(lines=[self.line("1")], payments=[self.cash_pay("58.00")]).data
        held = self.sell(status="held").data
        rows = self.results(self.owner)
        self.assertEqual([r["id"] for r in rows], [held["id"], second["id"], first["id"]])
        self.assertEqual(rows[1]["cashier"]["name"], "Alice")
        self.assertEqual([r["id"] for r in self.results(self.owner, status="held")], [held["id"]])
        by_no = self.results(self.owner, bill_no=first["bill_no"])
        self.assertEqual([r["id"] for r in by_no], [first["id"]])
        self.assertEqual(len(self.results(self.owner, q="R1-2")), 1)
        today = str(Sale.objects.get(id=first["id"]).sold_at.date())
        self.assertEqual(len(self.results(self.owner, date_from=today, date_to=today)), 3)
        self.assertEqual(self.results(self.owner, date_from="2030-01-01"), [])
        detail = self.owner.get(f"{SALES}/{first['id']}").data
        self.assertEqual((detail["bill_no"], len(detail["lines"])), (first["bill_no"], 1))

    def test_a_cashier_sees_own_sales_and_held_bills_of_the_branch(self) -> None:
        mine = self.sell(client=self.bob_till).data
        alices = self.sell().data  # at A1
        held_here = Sale.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a2,
            register=self.r2,
            shift_id=mine["shift_id"],
            cashier=self.alice,
            client_request_id=str(uuid4()),
            status="held",
        )
        seen = {r["id"] for r in self.results(self.bob_till)}
        self.assertEqual(seen, {mine["id"], str(held_here.id)})
        self.assertEqual(self.error_code(self.bob_till.get(f"{SALES}/{alices['id']}")), "NOT_FOUND")
        everyone = {r["id"] for r in self.results(self.owner)}  # owners see all
        self.assertTrue({mine["id"], alices["id"], str(held_here.id)} <= everyone)
        own = {r["id"] for r in self.results(self.owner, mine="true")}
        self.assertEqual(own, {alices["id"], str(held_here.id)})  # Alice started the held bill

    def test_another_shop_sees_no_sales(self) -> None:
        sale = self.sell().data
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(self.results(shop_b), [])
        self.assertEqual(self.error_code(shop_b.get(f"{SALES}/{sale['id']}")), "NOT_FOUND")

    def test_permission(self) -> None:
        RolePermission.objects.filter(role=self.cashier_a, permission__code="sale.create").delete()
        nobody = self.cashier()  # Bob's role now holds neither sale.create nor sale.view_all
        self.assertEqual(self.error_code(nobody.get(SALES)), "PERMISSION_DENIED")


class MixedBillTestCase(SaleApiTestCase):
    """Tea by the piece and by the box of 12, rice by weight, a batch medicine and a combo."""

    def setUp(self) -> None:
        super().setUp()
        UnitConversion.objects.create(
            shop_id=self.shop_a.id,
            variant_id=self.tea,
            unit=self.box,
            factor_to_base=D("12"),
            sale_price=D("540.00"),
        )
        self.rice = self.product(
            name="Rice",
            base_unit_id=str(self.kg.id),
            is_weighted=True,
            variants=[{"sku": "RICE", "sale_price": "80.00", "cost_price": "60.00"}],
        ).data["variants"][0]["id"]
        self.napa = self.product(
            name="Napa",
            track_batches=True,
            has_expiry=True,
            variants=[{"sku": "NAPA", "sale_price": "2.00", "cost_price": "1.00"}],
        ).data["variants"][0]["id"]
        self.pack = self.product(
            name="Tea pack",
            product_type="combo",
            track_stock=False,
            variants=[{"sku": "PACK", "sale_price": "95.00"}],
        ).data["variants"][0]["id"]
        ComboItem.objects.create(
            shop_id=self.shop_a.id,
            combo_variant_id=self.pack,
            component_variant_id=self.tea,
            quantity=D("2"),
        )
        for body in (
            {"variant_id": self.tea, "quantity": "40", "unit_cost": "40.00"},
            {
                "variant_id": self.rice,
                "unit_id": str(self.kg.id),
                "quantity": "50",
                "unit_cost": "60.00",
            },
            {
                "variant_id": self.napa,
                "quantity": "30",
                "unit_cost": "1.00",
                "batch_no": "N1",
                "expiry_date": "2027-01-31",
            },
            {
                "variant_id": self.napa,
                "quantity": "30",
                "unit_cost": "1.20",
                "batch_no": "N2",
                "expiry_date": "2027-06-30",
            },
        ):
            r = self.owner.post(
                "/api/v1/stock/opening",
                {"client_request_id": str(uuid4()), "items": [body]},
                format="json",
            )
            self.assertEqual(r.status_code, 201, r.data)

    def on(self, variant) -> Decimal:
        return sum(
            (
                r.quantity_on_hand
                for r in StockLevel.objects.filter(variant_id=variant, branch=self.a1)
            ),
            D("0"),
        )

    def mixed_lines(self):
        return [
            self.line("1"),  # 50
            {"variant_id": self.tea, "unit_id": str(self.box.id), "quantity": "1"},  # 540
            {"variant_id": self.rice, "unit_id": str(self.kg.id), "quantity": "2.250"},  # 180
            {"variant_id": self.napa, "unit_id": str(self.pcs.id), "quantity": "40"},  # 80
            {"variant_id": self.pack, "unit_id": str(self.pcs.id), "quantity": "1"},  # 95
        ]


@tag("integration")
class MixedBillTests(MixedBillTestCase):
    def test_every_stock_path_in_one_bill(self) -> None:
        preview = self.till.post(f"{SALES}/preview", {"lines": self.mixed_lines()}, format="json")
        self.assertEqual(preview.status_code, 200, preview.data)
        total = preview.data["grand_total"]
        sale = self.sell(lines=self.mixed_lines(), payments=[self.cash_pay(total)])
        self.assertEqual(sale.status_code, 201, sale.data)
        prices = [line["unit_price"] for line in sale.data["lines"]]
        self.assertEqual(prices, ["50.00", "540.00", "80.00", "2.00", "95.00"])
        # tea: 50 - 1 - 12 - 2 (combo) = 35; rice by weight; napa first-expiring first
        self.assertEqual(
            (self.on(self.tea), self.on(self.rice), self.on(self.napa)),
            (D("35"), D("47.75"), D("20")),
        )
        n1 = StockLevel.objects.get(variant_id=self.napa, batch__batch_no="N1").quantity_on_hand
        self.assertEqual(n1, D("0"))
        self.assertEqual(ledger_mismatches(), [])

    def test_a_chosen_batch_must_be_the_items(self) -> None:
        n2 = StockLevel.objects.get(variant_id=self.napa, batch__batch_no="N2").batch_id
        wrong_item = self.till.post(
            f"{SALES}/preview",
            {"lines": [self.line("1", batch_id=str(n2))]},
            format="json",
        )
        self.assertEqual(self.error_code(wrong_item), "VALIDATION_ERROR")
        unknown = self.till.post(
            f"{SALES}/preview",
            {
                "lines": [
                    {
                        "variant_id": self.napa,
                        "unit_id": str(self.pcs.id),
                        "quantity": "1",
                        "batch_id": str(uuid4()),
                    }
                ]
            },
            format="json",
        )
        self.assertEqual(self.error_code(unknown), "VALIDATION_ERROR")
        chosen = self.sell(
            lines=[
                {
                    "variant_id": self.napa,
                    "unit_id": str(self.pcs.id),
                    "quantity": "5",
                    "batch_id": str(n2),
                }
            ],
            payments=[self.cash_pay("10.00")],
        )
        self.assertEqual(chosen.status_code, 201, chosen.data)
        self.assertEqual(chosen.data["lines"][0]["batch"]["batch_no"], "N2")


@tag("integration")
class PerformanceTests(MixedBillTestCase):
    def test_a_ten_line_bill_completes_within_three_seconds(self) -> None:
        """NFR-01: a bill is completed within 3 seconds. The server's share is measured here
        (the test database, no network); the query count guards against slow regressions."""
        lines = self.mixed_lines() * 2  # ten lines
        total = self.till.post(f"{SALES}/preview", {"lines": lines}, format="json").data[
            "grand_total"
        ]
        started = time.perf_counter()
        with CaptureQueriesContext(connection) as queries:
            sale = self.sell(lines=lines, payments=[self.cash_pay(total)])
        elapsed = time.perf_counter() - started
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertLess(elapsed, 3.0, f"{elapsed:.2f}s")
        self.assertLess(len(queries), 150, f"{len(queries)} queries")  # 98 when written
