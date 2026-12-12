"""Sales with a customer (B2-08, D-093): group prices, loyalty points on completion, points back
on a void, the customer's purchase list, and due collections in the shift's cash (M8)."""

from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Shift, Shop
from apps.catalog.models import CustomerGroup, GroupPrice
from apps.customers import selectors as customer_selectors
from apps.customers.models import Customer, DueCollection
from apps.sales.tests.integration.test_sales_api import SALES, SaleApiTestCase

D = Decimal


@tag("integration")
class SaleCustomerTests(SaleApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.wholesale = CustomerGroup.objects.create(shop_id=self.shop_a.id, name="Wholesale")
        GroupPrice.objects.create(
            shop_id=self.shop_a.id,
            customer_group=self.wholesale,
            variant_id=self.tea,
            price=D("40.00"),
        )
        self.rahim = Customer.objects.create(
            shop_id=self.shop_a.id, name="Rahim", phone="01711000000", customer_group=self.wholesale
        )
        Shop.objects.filter(id=self.shop_a.id).update(enabled_modules={"loyalty": True})

    def points(self) -> int:
        return Customer.objects.get(id=self.rahim.id).loyalty_points

    def test_group_price_and_points(self) -> None:
        # 2 x 40 (group price) + 15% VAT = 92; 92 / 100 = 0 points, so sell 6: 276 -> 2 points.
        sale = self.sell(
            customer_id=str(self.rahim.id),
            lines=[self.line("6")],
            payments=[self.cash_pay("276.00")],
        )
        self.assertEqual(sale.status_code, 201, sale.data)
        self.assertEqual(
            (sale.data["lines"][0]["unit_price"], sale.data["customer"]["name"]), ("40.00", "Rahim")
        )
        self.assertEqual(self.points(), 2)
        self.assertEqual(customer_selectors.ledger_mismatches(), [])
        history = self.owner.get(f"/api/v1/customers/{self.rahim.id}/sales").data["results"]
        self.assertEqual([h["bill_no"] for h in history], [sale.data["bill_no"]])

    def test_lookup_uses_the_customers_group(self) -> None:
        (item,) = self.till.get(
            "/api/v1/variants/lookup", {"q": "tea", "customer_id": str(self.rahim.id)}
        ).data
        self.assertEqual((item["price"], item["price_source"]), ("40.00", "group"))

    def test_void_takes_the_points_back(self) -> None:
        sale = self.sell(
            customer_id=str(self.rahim.id),
            lines=[self.line("6")],
            payments=[self.cash_pay("276.00")],
        ).data
        void = self.till.post(f"{SALES}/{sale['id']}/void", {"reason": "x"}, format="json")
        self.assertEqual(void.status_code, 200, void.data)
        self.assertEqual(self.points(), 0)
        self.assertEqual(customer_selectors.ledger_mismatches(), [])

    def test_no_points_without_the_module(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(enabled_modules={})
        self.sell(
            customer_id=str(self.rahim.id),
            lines=[self.line("6")],
            payments=[self.cash_pay("276.00")],
        )
        self.assertEqual(self.points(), 0)

    def test_inactive_or_unknown_customer(self) -> None:
        Customer.objects.filter(id=self.rahim.id).update(status="inactive")
        for customer_id in (self.rahim.id, uuid4()):
            response = self.till.post(
                f"{SALES}/preview",
                {"lines": [self.line()], "customer_id": str(customer_id)},
                format="json",
            )
            self.assertEqual(self.error_code(response), "VALIDATION_ERROR")

    def test_due_collections_count_in_the_shift(self) -> None:
        shift = Shift.objects.get(user=self.alice, status="open")
        DueCollection.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a1,
            shift=shift,
            customer=self.rahim,
            payment_method_id=self.cash,
            amount=D("75.00"),
            client_request_id="dc-1",
            received_by=self.alice,
            received_at=timezone.now(),
        )
        summary = self.summary(self.till, shift.id)
        self.assertEqual(summary["due_collections"], "75.00")
        close = self.till.post(
            f"/api/v1/shifts/{shift.id}/close", {"counted_cash": "575.00"}, format="json"
        )
        self.assertEqual(close.data["shift"]["expected_cash"], "575.00")  # 500 + 75
