"""Suppliers and purchasing (API.md 4.13, B2-10) through APIClient as the app role, so RLS
applies. Covers the M10 exit criteria: a partial receipt moves the order and the stock, the
supplier balance equals its ledger, the average cost updates and purchase VAT is recorded."""

from decimal import Decimal
from uuid import uuid4

from django.test import tag
from django.utils import timezone

from apps.accounts.models import Membership, Shop
from apps.catalog.models import UnitConversion
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase
from apps.inventory.models import StockLevel
from apps.inventory.selectors import ledger_mismatches as stock_mismatches
from apps.purchasing.selectors import ledger_mismatches

D = Decimal


class PurchasingApiTestCase(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.tea = self.product().data["variants"][0]["id"]
        UnitConversion.objects.create(
            shop_id=self.shop_a.id, variant_id=self.tea, unit=self.box, factor_to_base=D("12")
        )
        self.napa = self.product(
            name="Napa",
            track_batches=True,
            has_expiry=True,
            variants=[{"sku": "NAPA", "sale_price": "2.00"}],
        ).data["variants"][0]["id"]
        supplier = self.owner.post("/api/v1/suppliers", {"name": "ACI"}, format="json")
        self.assertEqual(supplier.status_code, 201, supplier.data)
        self.supplier = supplier.data["id"]

    def item(self, variant=None, unit=None, **extra):
        return {
            "variant_id": variant or self.tea,
            "unit_id": str((unit or self.box).id),
            **extra,
        }

    def receive(self, items, key=None, **extra):
        body = {
            "client_request_id": key or str(uuid4()),
            "supplier_id": self.supplier,
            "items": items,
            **extra,
        }
        return self.owner.post("/api/v1/goods-receipts", body, format="json")

    def level(self, variant=None):
        rows = StockLevel.objects.filter(variant_id=variant or self.tea, branch=self.a1)
        return sum(r.quantity_on_hand for r in rows), rows.first().avg_cost

    def payable(self):
        return self.owner.get(f"/api/v1/suppliers/{self.supplier}").data["payable_balance"]


@tag("integration")
class SupplierTests(PurchasingApiTestCase):
    def test_crud_and_filters(self) -> None:
        self.owner.post("/api/v1/suppliers", {"name": "Square", "phone": "0171"}, format="json")

        def names(q):
            return [x["name"] for x in self.owner.get("/api/v1/suppliers", q).data["results"]]

        self.assertEqual(names({}), ["ACI", "Square"])
        self.assertEqual(names({"q": "squ"}), ["Square"])
        self.receive([self.item(quantity="1", unit_cost="480.00")])
        self.assertEqual(names({"has_payable": "true"}), ["ACI"])
        off = self.owner.patch(
            f"/api/v1/suppliers/{self.supplier}", {"status": "inactive"}, format="json"
        )
        self.assertEqual(off.data["status"], "inactive")
        refused = self.receive([self.item(quantity="1", unit_cost="1.00")])
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")
        self.assertEqual(
            self.error_code(self.cashier().get("/api/v1/suppliers")), "PERMISSION_DENIED"
        )


@tag("integration")
class OrderAndReceiptTests(PurchasingApiTestCase):
    def order(self, qty="3"):
        body = {
            "supplier_id": self.supplier,
            "order_date": str(timezone.localdate()),
            "items": [self.item(qty_ordered=qty, unit_cost="480.00")],
        }
        response = self.owner.post("/api/v1/purchase-orders", body, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def test_order_lifecycle_and_partial_receipts(self) -> None:
        po = self.order()
        self.assertEqual((po["po_no"], po["status"], po["total"]), ("A1-PO-1", "draft", "1440.00"))
        changed = self.owner.patch(
            f"/api/v1/purchase-orders/{po['id']}",
            {"items": [self.item(qty_ordered="4", unit_cost="480.00")]},
            format="json",
        )
        self.assertEqual(changed.data["total"], "1920.00")
        line = changed.data["items"][0]["id"]
        sent = self.owner.post(f"/api/v1/purchase-orders/{po['id']}/send")
        self.assertEqual(sent.data["status"], "sent")
        late = self.owner.patch(f"/api/v1/purchase-orders/{po['id']}", {"note": "x"}, format="json")
        self.assertEqual(self.error_code(late), "CONFLICT")

        first = self.receive(
            [self.item(quantity="1", unit_cost="480.00", purchase_order_item_id=line)],
            purchase_order_id=po["id"],
        )
        self.assertEqual(first.status_code, 201, first.data)
        after = self.owner.get(f"/api/v1/purchase-orders/{po['id']}").data
        self.assertEqual(
            (after["status"], after["items"][0]["qty_received"]), ("partially_received", "1.000")
        )
        self.assertEqual(self.level()[0], D("12"))
        self.receive(
            [self.item(quantity="3", unit_cost="480.00", purchase_order_item_id=line)],
            purchase_order_id=po["id"],
        )
        done = self.owner.get(f"/api/v1/purchase-orders/{po['id']}").data
        self.assertEqual(done["status"], "received")
        cancel = self.owner.post(f"/api/v1/purchase-orders/{po['id']}/cancel")
        self.assertEqual(self.error_code(cancel), "CONFLICT")
        printed = self.owner.get(f"/api/v1/purchase-orders/{po['id']}/print").data
        self.assertEqual(
            (printed["po_no"], printed["supplier"]["name"], printed["lines"][0]["unit"]["code"]),
            ("A1-PO-1", "ACI", "box"),
        )

    def test_receipt_is_idempotent_and_records_vat(self) -> None:
        body = [self.item(quantity="2", unit_cost="480.00")]
        first = self.receive(body, key="gr-1", discount_total="60.00", vat_total="90.00")
        self.assertEqual(first.status_code, 201, first.data)
        data = first.data
        self.assertEqual(
            (data["receipt_no"], data["subtotal"], data["vat_total"], data["total"]),
            ("A1-GR-1", "960.00", "90.00", "990.00"),
        )
        self.assertEqual(data["items"][0]["landed_unit_cost"], "37.5000")
        again = self.receive(body, key="gr-1", discount_total="60.00", vat_total="90.00")
        self.assertEqual((again.status_code, again.data["id"]), (200, data["id"]))
        self.assertEqual(self.level(), (D("24"), D("37.50")))
        self.assertEqual(self.payable(), "990.00")
        (entry,) = self.owner.get(f"/api/v1/suppliers/{self.supplier}/ledger").data["results"]
        self.assertEqual(
            (entry["entry_type"], entry["amount"], entry["balance_after"]),
            ("receipt", "990.00", "990.00"),
        )
        self.assertEqual((ledger_mismatches(), stock_mismatches()), ([], []))

    def test_vat_without_input_credit_is_cost(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"vat_regime": "reduced_no_credit"})
        self.receive([self.item(quantity="2", unit_cost="480.00")], vat_total="96.00")
        self.assertEqual(self.level()[1], D("44.00"))

    def test_batch_items_need_batch_and_expiry(self) -> None:
        pill = self.item(variant=self.napa, unit=self.pcs, quantity="100", unit_cost="1.50")
        self.assertEqual(self.error_code(self.receive([pill])), "VALIDATION_ERROR")
        ok = self.receive([{**pill, "batch_no": "N1", "expiry_date": "2027-06-30"}])
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertIsNotNone(ok.data["items"][0]["batch_id"])
        self.assertEqual(self.level(self.napa)[0], D("100"))


@tag("integration")
class ReturnTests(PurchasingApiTestCase):
    def test_return_reduces_stock_and_payable(self) -> None:
        receipt = self.receive([self.item(quantity="2", unit_cost="480.00")]).data
        body = {
            "supplier_id": self.supplier,
            "goods_receipt_id": receipt["id"],
            "items": [{"variant_id": self.tea, "quantity": "4", "unit_cost": "40.00"}],
            "reason": "Damaged",
        }
        back = self.owner.post("/api/v1/purchase-returns", body, format="json")
        self.assertEqual(back.status_code, 201, back.data)
        self.assertEqual((back.data["return_no"], back.data["total"]), ("A1-PR-1", "160.00"))
        self.assertEqual((self.level()[0], self.payable()), (D("20"), "800.00"))
        too_many = {
            **body,
            "items": [{"variant_id": self.tea, "quantity": "21", "unit_cost": "40"}],
        }
        self.assertEqual(
            self.error_code(self.owner.post("/api/v1/purchase-returns", too_many, format="json")),
            "VALIDATION_ERROR",
        )
        listed = self.owner.get("/api/v1/purchase-returns").data["results"]
        self.assertEqual([r["return_no"] for r in listed], ["A1-PR-1"])
        self.assertEqual(ledger_mismatches(), [])

    def test_block_policy_refuses_a_return_without_stock(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"stock_policy": "block"})
        body = {
            "supplier_id": self.supplier,
            "items": [{"variant_id": self.tea, "quantity": "1", "unit_cost": "40.00"}],
        }
        response = self.owner.post("/api/v1/purchase-returns", body, format="json")
        self.assertEqual(self.error_code(response), "OUT_OF_STOCK")


@tag("integration")
class IsolationTests(PurchasingApiTestCase):
    def test_another_shop_sees_nothing(self) -> None:
        receipt = self.receive([self.item(quantity="1", unit_cost="480.00")]).data
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        self.assertEqual(shop_b.get("/api/v1/suppliers").data["results"], [])
        self.assertEqual(shop_b.get("/api/v1/goods-receipts").data["results"], [])
        self.assertEqual(
            self.error_code(shop_b.get(f"/api/v1/goods-receipts/{receipt['id']}")), "NOT_FOUND"
        )
        stolen = shop_b.post(
            "/api/v1/goods-receipts",
            {
                "client_request_id": "x",
                "supplier_id": self.supplier,
                "items": [self.item(quantity="1", unit_cost="1")],
            },
            format="json",
        )
        self.assertEqual(self.error_code(stolen), "VALIDATION_ERROR")
        for table in (
            "suppliers",
            "purchase_orders",
            "purchase_order_items",
            "goods_receipts",
            "goods_receipt_items",
            "purchase_returns",
            "purchase_return_items",
            "supplier_payments",
            "supplier_ledger",
        ):
            self.assertOnlyShops(table)
