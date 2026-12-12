"""Purchasing (B2-10; FR-PU, D-048, D-060, D-094): landed cost, receipts against orders, returns
and the supplier ledger."""

from decimal import Decimal

from django.db import DatabaseError, transaction
from django.test import SimpleTestCase, tag
from django.utils import timezone

from apps.accounts.models import Branch, Membership, Register, Role, Shift, Shop, User
from apps.catalog.models import Product, ProductVariant, Unit, UnitConversion
from apps.core.testing import TenantTestCase
from apps.inventory.models import StockLevel
from apps.inventory.selectors import ledger_mismatches as stock_mismatches
from apps.purchasing import selectors, services
from apps.purchasing.models import PurchaseOrder, Supplier, SupplierLedger, SupplierPayment
from apps.sales.models import PaymentMethod
from apps.sales.services import add_default_payment_methods

D = Decimal


@tag("unit")
class LandedCostTests(SimpleTestCase):
    def test_spread_adds_up(self) -> None:
        shares = services.spread(D("10.00"), [D("10"), D("10"), D("10")])
        self.assertEqual((shares, sum(shares)), ([D("3.33"), D("3.33"), D("3.34")], D("10.00")))

    def test_discount_sd_and_unclaimable_vat_go_into_cost(self) -> None:
        # Two lines of 600 and 400; discount 100, SD 50, VAT 150.
        args = dict(discount=D("100"), sd=D("50"), vat=D("150"))
        claimable = services.landed_costs(
            [D("600"), D("400")], [D("12"), D("10")], vat_is_cost=False, **args
        )
        # 600 - 60 + 30 = 570 / 12 = 47.5; 400 - 40 + 20 = 380 / 10 = 38
        self.assertEqual(claimable, [D("47.5000"), D("38.0000")])
        not_claimable = services.landed_costs(
            [D("600"), D("400")], [D("12"), D("10")], vat_is_cost=True, **args
        )
        # + 90 and + 60 VAT
        self.assertEqual(not_claimable, [D("55.0000"), D("44.0000")])


class PurchasingTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a)
        shop = self.shop_a.id
        self.user = User.objects.create_user("01711111111", "x", full_name="Owner")
        role = Role.objects.create(shop_id=shop, name="Owner", is_owner=True)
        self.member = Membership.objects.create(
            shop_id=shop, user=self.user, role=role, all_branches=True
        )
        self.branch = Branch.objects.create(shop_id=shop, code="A1", name="Main")
        self.who = services.Who(self.user.id, shop, self.member.id, self.branch.id)
        self.pcs = Unit.objects.create(shop_id=shop, code="pcs", name="Piece")
        self.box = Unit.objects.create(shop_id=shop, code="box", name="Box")
        product = Product.objects.create(
            shop_id=shop, base_unit=self.pcs, name="Tea", product_type="simple"
        )
        self.tea = ProductVariant.objects.create(
            shop_id=shop, product=product, sku="TEA", sale_price=D("60"), cost_price=D("40")
        )
        UnitConversion.objects.create(
            shop_id=shop, variant=self.tea, unit=self.box, factor_to_base=D("12")
        )
        self.supplier = Supplier.objects.create(shop_id=shop, name="ACI")

    def receive(self, key="gr-1", qty="2", unit=None, cost="480.00", **extra):
        with transaction.atomic():
            return services.create_receipt(
                self.who,
                self.branch.id,
                key,
                {
                    "supplier_id": self.supplier.id,
                    "items": [
                        {
                            "variant_id": self.tea.id,
                            "unit_id": (unit or self.box).id,
                            "quantity": D(qty),
                            "unit_cost": D(cost),
                            **extra.pop("item", {}),
                        }
                    ],
                    **extra,
                },
            )

    def level(self) -> StockLevel:
        return StockLevel.objects.get(variant=self.tea, branch=self.branch)

    def payable(self) -> Decimal:
        return Supplier.objects.get(id=self.supplier.id).payable_balance


@tag("unit")
class ReceiptTests(PurchasingTestCase):
    def test_receipt_posts_stock_cost_and_ledger_once(self) -> None:
        receipt, created = self.receive(discount_total=D("60"), vat_total=D("90"))
        self.assertTrue(created)
        # 2 boxes = 24 pcs; 960 - 60 discount = 900; VAT is claimable (standard) -> 37.50 a piece
        self.assertEqual(
            (self.level().quantity_on_hand, self.level().avg_cost), (D("24"), D("37.50"))
        )
        self.assertEqual((receipt.total, self.payable()), (D("990.00"), D("990.00")))
        again, created = self.receive()
        self.assertEqual((again.id, created), (receipt.id, False))
        self.assertEqual(self.level().quantity_on_hand, D("24"))
        self.assertEqual((selectors.ledger_mismatches(), stock_mismatches()), ([], []))

    def test_vat_is_cost_without_input_credit(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"vat_regime": "reduced_no_credit"})
        self.receive(vat_total=D("96"))
        self.assertEqual(self.level().avg_cost, D("44.00"))  # (960 + 96) / 24

    def test_average_cost_weighs_receipts(self) -> None:
        self.receive(key="a", qty="12", unit=self.pcs, cost="40.00")
        self.receive(key="b", qty="12", unit=self.pcs, cost="50.00")
        self.assertEqual(self.level().avg_cost, D("45.00"))

    def test_partial_receipts_move_the_order(self) -> None:
        with transaction.atomic():
            order = services.create_po(
                self.who,
                self.branch.id,
                {
                    "supplier_id": self.supplier.id,
                    "order_date": timezone.localdate(),
                    "items": [
                        {
                            "variant_id": self.tea.id,
                            "unit_id": self.box.id,
                            "qty_ordered": D("3"),
                            "unit_cost": D("480"),
                        }
                    ],
                },
            )
        self.assertEqual(
            (order.po_no, order.total, order.status), ("A1-PO-1", D("1440.00"), "draft")
        )
        line = order.items.get()
        with self.assertRaises(services.Conflict):  # not sent yet
            self.receive(purchase_order_id=order.id, item={"purchase_order_item_id": line.id})
        services.send_po(self.who, order)
        self.receive(
            key="p1",
            qty="12",
            unit=self.pcs,
            cost="40.00",
            purchase_order_id=order.id,
            item={"purchase_order_item_id": line.id},
        )
        order.refresh_from_db()
        line.refresh_from_db()
        self.assertEqual((order.status, line.qty_received), ("partially_received", D("1.000")))
        self.receive(
            key="p2", qty="2", purchase_order_id=order.id, item={"purchase_order_item_id": line.id}
        )
        order.refresh_from_db()
        self.assertEqual(order.status, PurchaseOrder.Status.RECEIVED)
        with self.assertRaises(services.Conflict):
            services.cancel_po(self.who, order)

    def test_the_supplier_ledger_is_append_only(self) -> None:
        self.receive()
        entry = SupplierLedger.objects.get()
        for change in (
            lambda: SupplierLedger.objects.filter(id=entry.id).update(amount=D("1")),
            lambda: SupplierLedger.objects.filter(id=entry.id).delete(),
        ):
            with self.assertRaises(DatabaseError), transaction.atomic():
                change()


@tag("unit")
class ReturnTests(PurchasingTestCase):
    def ret(self, qty: str, receipt=None):
        with transaction.atomic():
            return services.create_return(
                self.who,
                self.branch.id,
                {
                    "supplier_id": self.supplier.id,
                    "goods_receipt_id": receipt.id if receipt else None,
                    "items": [
                        {"variant_id": self.tea.id, "quantity": D(qty), "unit_cost": D("40.00")}
                    ],
                    "reason": "Damaged",
                },
            )

    def test_return_reduces_stock_and_payable(self) -> None:
        receipt, _ = self.receive()
        back = self.ret("4", receipt)
        self.assertEqual((back.return_no, back.total), ("A1-PR-1", D("160.00")))
        self.assertEqual((self.level().quantity_on_hand, self.payable()), (D("20"), D("800.00")))
        with self.assertRaises(services.InvalidInput):
            self.ret("21", receipt)  # only 20 left of this receipt
        self.assertEqual((selectors.ledger_mismatches(), stock_mismatches()), ([], []))

    def test_block_policy_applies(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"stock_policy": "block"})
        from apps.inventory.services import OutOfStock

        with self.assertRaises(OutOfStock):
            self.ret("1")


@tag("unit")
class ShiftAndIsolationTests(PurchasingTestCase):
    def test_drawer_payments_count_in_the_shift(self) -> None:
        register = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.branch,
            code="R1",
            name="C1",
            device_token_hash="1" * 64,
        )
        shift = Shift.objects.create(
            shop_id=self.shop_a.id,
            branch=self.branch,
            register=register,
            user=self.user,
            membership=self.member,
            client_request_id="s1",
            opening_cash=D("0"),
        )
        add_default_payment_methods(self.shop_a.id, "generic", {})
        SupplierPayment.objects.create(
            shop_id=self.shop_a.id,
            supplier=self.supplier,
            branch=self.branch,
            shift=shift,
            payment_method=PaymentMethod.objects.get(code="cash"),
            amount=D("300"),
            client_request_id="sp1",
            paid_by=self.user,
            paid_at=timezone.now(),
        )
        self.assertEqual(
            selectors.shift_totals(shift.id), {"drawer_supplier_payments": D("300.00")}
        )

    def test_another_shop_sees_nothing(self) -> None:
        self.receive()
        self.use_shops(self.shop_b)
        for table in ("suppliers", "goods_receipts", "goods_receipt_items", "supplier_ledger"):
            self.assertOnlyShops(table)
