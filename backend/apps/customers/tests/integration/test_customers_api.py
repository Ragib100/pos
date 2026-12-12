"""Customers, loyalty and gift cards (API.md 4.11, B2-08) through APIClient as the app role, so
RLS applies."""

from decimal import Decimal

from django.test import tag

from apps.accounts.models import Membership, User
from apps.catalog.models import CustomerGroup
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase
from apps.customers import services
from apps.customers.models import Customer, CustomerLedger

D = Decimal
CUSTOMERS = "/api/v1/customers"
CARDS = "/api/v1/gift-cards"


class CustomerApiTestCase(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.wholesale = CustomerGroup.objects.create(shop_id=self.shop_a.id, name="Wholesale")

    def create(self, client=None, **extra):
        body = {"name": "Rahim", "phone": "01711-000000", **extra}
        return (client or self.owner).post(CUSTOMERS, body, format="json")

    def owe(self, customer_id, amount: str) -> None:
        who = services.Who(self.alice.id, self.shop_a.id)
        services.post_balance(who, customer_id, "due", "credit_sale", D(amount))


@tag("integration")
class CustomerTests(CustomerApiTestCase):
    def test_create_get_update(self) -> None:
        created = self.create(customer_group_id=str(self.wholesale.id), credit_limit="500.00")
        self.assertEqual(created.status_code, 201, created.data)
        data = created.data
        self.assertEqual(
            (data["phone"], data["group"]["name"], data["credit_limit"], data["due_balance"]),
            ("01711000000", "Wholesale", "500.00", "0.00"),
        )
        again = self.create()
        self.assertEqual(self.error_code(again), "VALIDATION_ERROR")  # same phone
        changed = self.owner.patch(
            f"{CUSTOMERS}/{data['id']}",
            {"credit_limit": "800.00", "status": "inactive"},
            format="json",
        )
        self.assertEqual(
            (changed.data["credit_limit"], changed.data["status"]), ("800.00", "inactive")
        )
        self.assertEqual(self.owner.get(f"{CUSTOMERS}/{data['id']}").data["name"], "Rahim")

    def test_list_filters(self) -> None:
        rahim = self.create().data
        self.create(name="Karim", phone="01811000000")
        self.owe(rahim["id"], "120.00")
        names = lambda q: [c["name"] for c in self.owner.get(CUSTOMERS, q).data["results"]]  # noqa: E731
        self.assertEqual(names({}), ["Karim", "Rahim"])
        self.assertEqual(names({"q": "karim"}), ["Karim"])
        self.assertEqual(names({"q": "0171"}), ["Rahim"])
        self.assertEqual(names({"has_due": "true"}), ["Rahim"])
        self.assertEqual(names({"has_due": "false"}), ["Karim"])

    def test_a_group_of_another_shop_is_refused(self) -> None:
        self.use_shops(self.shop_b)
        other = CustomerGroup.objects.create(shop_id=self.shop_b.id, name="B group")
        self.use_shops(self.shop_a)
        response = self.create(customer_group_id=str(other.id))
        self.assertEqual(self.error_code(response), "VALIDATION_ERROR")

    def test_group_with_customers_cannot_be_deleted(self) -> None:
        self.create(customer_group_id=str(self.wholesale.id))
        response = self.owner.delete(f"/api/v1/customer-groups/{self.wholesale.id}")
        self.assertEqual(self.error_code(response), "CONFLICT")

    def test_lookup_for_the_till(self) -> None:
        self.create()
        self.create(name="Karim", phone="01811000000", status="inactive")
        till = self.cashier("sale.create")
        (found,) = till.get(f"{CUSTOMERS}/lookup", {"phone": "01711 000000"}).data
        self.assertEqual((found["name"], found["loyalty_points"]), ("Rahim", 0))
        self.assertEqual(till.get(f"{CUSTOMERS}/lookup", {"q": "karim"}).data, [])  # inactive
        self.assertEqual(self.error_code(till.get(f"{CUSTOMERS}/lookup")), "VALIDATION_ERROR")
        self.assertEqual(self.error_code(till.get(CUSTOMERS)), "PERMISSION_DENIED")

    def test_anonymize(self) -> None:
        rahim = self.create(email="r@example.com").data
        self.owe(rahim["id"], "10.00")
        url = f"{CUSTOMERS}/{rahim['id']}/anonymize"
        self.assertEqual(
            self.error_code(self.owner.post(url, {"reason": "x"}, format="json")), "CONFLICT"
        )
        who = services.Who(self.alice.id, self.shop_a.id)
        services.post_balance(who, rahim["id"], "due", "due_payment", D("-10.00"))
        self.assertEqual(self.owner.post(url, {"reason": "Asked"}, format="json").status_code, 204)
        gone = self.owner.get(f"{CUSTOMERS}/{rahim['id']}").data
        self.assertEqual(
            (gone["name"], gone["phone"], gone["email"], gone["status"]),
            ("Deleted customer", "", "", "deleted"),
        )
        self.assertEqual(self.owner.get(CUSTOMERS).data["results"], [])
        self.assertEqual(len(self.owner.get(CUSTOMERS, {"status": "deleted"}).data["results"]), 1)
        ledger = self.owner.get(f"{CUSTOMERS}/{rahim['id']}/ledger").data["results"]
        self.assertEqual(len(ledger), 2)  # history stays


@tag("integration")
class LedgerAndLoyaltyTests(CustomerApiTestCase):
    def test_ledger_and_dues(self) -> None:
        rahim = self.create().data
        self.create(name="Karim", phone="01811000000")
        self.owe(rahim["id"], "150.00")
        (row,) = self.owner.get(f"{CUSTOMERS}/{rahim['id']}/ledger").data["results"]
        self.assertEqual(
            (row["balance_type"], row["entry_type"], row["amount"], row["balance_after"]),
            ("due", "credit_sale", "150.00", "150.00"),
        )
        dues = self.owner.get(f"{CUSTOMERS}/dues").data
        self.assertEqual(
            [(d["customer"]["name"], d["due_balance"], d["days_overdue"]) for d in dues["results"]],
            [("Rahim", "150.00", 0)],
        )
        self.assertIsNotNone(dues["results"][0]["oldest_due_date"])
        self.assertEqual(
            self.owner.get(f"{CUSTOMERS}/dues", {"overdue_days": 30}).data["results"], []
        )
        self.assertEqual(
            self.owner.get(f"{CUSTOMERS}/dues", {"min_amount": "200"}).data["results"], []
        )

    def test_loyalty_adjust_needs_its_permission(self) -> None:
        rahim = self.create().data
        url = f"{CUSTOMERS}/{rahim['id']}/loyalty-adjustments"
        added = self.owner.post(url, {"points_delta": 25, "reason": "Welcome"}, format="json")
        self.assertEqual((added.status_code, added.data["loyalty_points"]), (201, 25))
        too_many = self.owner.post(url, {"points_delta": -30, "reason": "x"}, format="json")
        self.assertEqual(self.error_code(too_many), "VALIDATION_ERROR")
        (entry,) = self.owner.get(f"{CUSTOMERS}/{rahim['id']}/loyalty").data["results"]
        self.assertEqual(
            (entry["entry_type"], entry["points_delta"], entry["note"]), ("adjust", 25, "Welcome")
        )
        viewer = self.cashier("customer.view")
        self.assertEqual(
            self.error_code(viewer.post(url, {"points_delta": 1, "reason": "x"}, format="json")),
            "PERMISSION_DENIED",
        )
        self.assertEqual(
            self.owner.get(f"{CUSTOMERS}/{rahim['id']}/due-collections").data["results"], []
        )


@tag("integration")
class GiftCardApiTests(CustomerApiTestCase):
    def test_issue_list_get_cancel_and_by_code(self) -> None:
        rahim = self.create().data
        created = self.owner.post(
            CARDS, {"initial_value": "500.00", "customer_id": rahim["id"]}, format="json"
        )
        self.assertEqual(created.status_code, 201, created.data)
        card = created.data
        self.assertEqual(
            (len(card["code"]), card["balance"], card["status"], card["customer"]["name"]),
            (16, "500.00", "active", "Rahim"),
        )
        self.assertEqual([t["entry_type"] for t in card["transactions"]], ["issue"])
        listed = self.owner.get(CARDS, {"status": "active"}).data["results"]
        self.assertEqual([c["id"] for c in listed], [card["id"]])
        till = self.cashier("sale.create")
        found = till.get(f"{CARDS}/by-code/{card['code']}").data
        self.assertEqual((found["balance"], found["status"]), ("500.00", "active"))
        self.assertEqual(self.error_code(till.get(f"{CARDS}/by-code/NOPE")), "NOT_FOUND")
        self.assertEqual(self.error_code(till.get(CARDS)), "PERMISSION_DENIED")
        cancelled = self.owner.patch(
            f"{CARDS}/{card['id']}", {"status": "cancelled"}, format="json"
        )
        self.assertEqual(cancelled.data["status"], "cancelled")
        again = self.owner.patch(f"{CARDS}/{card['id']}", {"status": "cancelled"}, format="json")
        self.assertEqual(self.error_code(again), "CONFLICT")

    def test_bad_cards(self) -> None:
        self.assertEqual(
            self.error_code(self.owner.post(CARDS, {"initial_value": "0"}, format="json")),
            "VALIDATION_ERROR",
        )
        self.owner.post(CARDS, {"initial_value": "10", "code": "EID1"}, format="json")
        dup = self.owner.post(CARDS, {"initial_value": "10", "code": "eid1"}, format="json")
        self.assertEqual(self.error_code(dup), "VALIDATION_ERROR")


@tag("integration")
class IsolationTests(CustomerApiTestCase):
    def test_another_shop_sees_nothing(self) -> None:
        rahim = self.create().data
        self.owe(rahim["id"], "50.00")
        self.owner.post(CARDS, {"initial_value": "100"}, format="json")
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(shop_b.get(CUSTOMERS).data["results"], [])
        self.assertEqual(self.error_code(shop_b.get(f"{CUSTOMERS}/{rahim['id']}")), "NOT_FOUND")
        self.assertEqual(shop_b.get(f"{CUSTOMERS}/lookup", {"phone": "01711000000"}).data, [])
        self.assertEqual(shop_b.get(CARDS).data["results"], [])
        for table in (
            "customers",
            "customer_ledger",
            "gift_cards",
            "gift_card_transactions",
            "loyalty_transactions",
            "due_collections",
        ):
            self.assertOnlyShops(table)
        self.assertEqual(Customer.objects.count(), 0)
        self.assertFalse(
            User.objects.filter(phone="01711000000").exists()
        )  # customers are not users
        self.assertEqual(CustomerLedger.objects.count(), 0)
