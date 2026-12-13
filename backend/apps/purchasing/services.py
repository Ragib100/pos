"""Write operations of the purchasing app (API.md 4.13; FR-PU; D-032, D-048, D-060, D-094).
Every function runs in the request transaction with the shop in the context.

A goods receipt posts on create: the receipt, its lines, the stock (at landed cost, so the average
cost includes the supplier's discount, SD and any VAT the shop cannot claim back), the supplier
ledger and the order's received quantities, all in one transaction."""

from dataclasses import dataclass
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.selectors import is_owner, needs_approval, open_shift, shop_setting
from apps.accounts.services import consume_approval, next_number
from apps.audit.services import record
from apps.catalog.selectors import StockVariant, stock_variants, unit_factor
from apps.inventory import services as stock
from apps.purchasing.models import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseReturn,
    PurchaseReturnItem,
    Supplier,
    SupplierLedger,
    SupplierPayment,
)

CENT = Decimal("0.01")
QTY = Decimal("0.001")
LANDED = Decimal("0.0001")
ZERO = Decimal("0.00")
CLAIMS_VAT = ("standard",)  # regimes where purchase VAT is input credit, not cost (D-060)


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


class Conflict(Exception):
    """The document is not in a state that allows this (`CONFLICT`)."""


@dataclass(frozen=True)
class Who:
    user_id: UUID
    shop_id: UUID
    membership_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""

    @property
    def stock(self) -> stock.Who:
        return stock.Who(
            self.user_id, self.shop_id, self.membership_id, self.branch_id, self.ip_address
        )


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _audit(who: Who, action: str, entity: str, entity_id: UUID, new: Any = None) -> None:
    record(
        action,
        entity,
        entity_id,
        actor_user_id=who.user_id,
        shop_id=who.shop_id,
        branch_id=who.branch_id,
        new_data=new,
        ip_address=who.ip_address,
    )


# ---- Suppliers and their ledger (FR-PU-01) ------------------------------------------------------


def save_supplier(who: Who, supplier: Supplier | None, fields: dict[str, Any]) -> Supplier:
    """`suppliers.create` / `update`."""
    if supplier is None:
        supplier = Supplier(shop_id=who.shop_id)
    for key, value in fields.items():
        setattr(supplier, key, value)
    supplier.save()
    return supplier


def post_ledger(
    who: Who,
    supplier_id: UUID,
    entry_type: str,
    amount: Decimal,
    *,
    goods_receipt_id: UUID | None = None,
    supplier_payment_id: UUID | None = None,
    purchase_return_id: UUID | None = None,
) -> SupplierLedger:
    """Change what the shop owes a supplier (+ owes more) with a ledger row (rule 5). The
    balance may go below zero: a return larger than what is owed leaves a credit with the
    supplier."""
    if amount == 0:
        raise InvalidInput("amount", "The amount must not be zero.")
    supplier = Supplier.objects.select_for_update().get(id=supplier_id)
    supplier.payable_balance += amount
    supplier.save(update_fields=["payable_balance", "updated_at"])
    return SupplierLedger.objects.create(
        shop_id=supplier.shop_id,
        supplier=supplier,
        entry_type=entry_type,
        amount=amount,
        balance_after=supplier.payable_balance,
        goods_receipt_id=goods_receipt_id,
        supplier_payment_id=supplier_payment_id,
        purchase_return_id=purchase_return_id,
        created_by_id=who.user_id,
    )


def _active_supplier(supplier_id: UUID) -> Supplier:
    supplier = Supplier.objects.filter(id=supplier_id).first()
    if supplier is None:
        raise InvalidInput("supplier_id", "No such supplier.")
    if supplier.status != Supplier.Status.ACTIVE:
        raise InvalidInput("supplier_id", "This supplier is inactive.")
    return supplier


@dataclass(frozen=True)
class _Line:
    variant: StockVariant
    unit_id: UUID
    factor: Decimal


def _stock_lines(items: list[dict[str, Any]], qty_key: str) -> list[_Line]:
    """Each line's variant (active, keeps stock, not a combo) and its unit's factor."""
    variants = stock_variants({i["variant_id"] for i in items})
    out = []
    for index, item in enumerate(items):
        where = f"items[{index}]"
        variant = variants.get(item["variant_id"])
        if variant is None or not variant.is_active:
            raise InvalidInput(f"{where}.variant_id", "Item not found in this shop.")
        if not variant.track_stock or variant.is_combo:
            raise InvalidInput(f"{where}.variant_id", "This item does not keep stock.")
        factor = unit_factor(variant.id, item["unit_id"])
        if factor is None:
            raise InvalidInput(f"{where}.unit_id", "The item has no such unit.")
        if item[qty_key] <= 0:
            raise InvalidInput(f"{where}.{qty_key}", "The quantity must be more than zero.")
        if item.get("unit_cost", ZERO) < 0:
            raise InvalidInput(f"{where}.unit_cost", "A cost cannot be negative.")
        out.append(_Line(variant, item["unit_id"], factor))
    return out


# ---- Purchase orders (FR-PU-02) -----------------------------------------------------------------


def _write_po_items(order: PurchaseOrder, items: list[dict[str, Any]]) -> None:
    _stock_lines(items, "qty_ordered")
    PurchaseOrderItem.objects.bulk_create(
        PurchaseOrderItem(
            shop_id=order.shop_id,
            purchase_order=order,
            variant_id=item["variant_id"],
            unit_id=item["unit_id"],
            line_no=n,
            qty_ordered=item["qty_ordered"],
            unit_cost=item["unit_cost"],
        )
        for n, item in enumerate(items, start=1)
    )
    order.total = sum((money(i["qty_ordered"] * i["unit_cost"]) for i in items), ZERO)


def create_po(who: Who, branch_id: UUID, fields: dict[str, Any]) -> PurchaseOrder:
    """`purchase_orders.create`: a draft order for the session's branch."""
    _active_supplier(fields["supplier_id"])
    items = fields.pop("items")
    order = PurchaseOrder.objects.create(
        shop_id=who.shop_id,
        branch_id=branch_id,
        po_no=next_number(branch_id, "po").text,
        created_by_id=who.user_id,
        **fields,
    )
    _write_po_items(order, items)
    order.save(update_fields=["total", "updated_at"])
    return order


def _locked_po(order_id: UUID) -> PurchaseOrder:
    return PurchaseOrder.objects.select_for_update().get(id=order_id)


def update_po(who: Who, order: PurchaseOrder, fields: dict[str, Any]) -> PurchaseOrder:
    """`purchase_orders.update`: only a draft; `items` replaces the lines."""
    order = _locked_po(order.id)
    if order.status != PurchaseOrder.Status.DRAFT:
        raise Conflict("Only a draft order can be changed.")
    if "supplier_id" in fields:
        _active_supplier(fields["supplier_id"])
    items = fields.pop("items", None)
    for key, value in fields.items():
        setattr(order, key, value)
    if items is not None:
        PurchaseOrderItem.objects.filter(purchase_order=order).delete()
        _write_po_items(order, items)
    order.save()
    return order


def send_po(who: Who, order: PurchaseOrder) -> PurchaseOrder:
    """`purchase_orders.send`: the order is final; goods can be received against it."""
    order = _locked_po(order.id)
    if order.status != PurchaseOrder.Status.DRAFT:
        raise Conflict("Only a draft order can be sent.")
    order.status = PurchaseOrder.Status.SENT
    order.save(update_fields=["status", "updated_at"])
    _audit(who, "purchase_order.send", "purchase_order", order.id, {"po_no": order.po_no})
    return order


def cancel_po(who: Who, order: PurchaseOrder) -> PurchaseOrder:
    """`purchase_orders.cancel`: what was received stays; nothing more can be received."""
    order = _locked_po(order.id)
    if order.status in (PurchaseOrder.Status.RECEIVED, PurchaseOrder.Status.CANCELLED):
        raise Conflict("This order is already received or cancelled.")
    order.status = PurchaseOrder.Status.CANCELLED
    order.save(update_fields=["status", "updated_at"])
    _audit(who, "purchase_order.cancel", "purchase_order", order.id, {"po_no": order.po_no})
    return order


# ---- Goods receipts (FR-PU-03, FR-PU-06) --------------------------------------------------------


def spread(total: Decimal, weights: list[Decimal]) -> list[Decimal]:
    """Split `total` over lines in proportion to `weights`; the last weighted line takes what
    rounding leaves, so the shares add up exactly."""
    base = sum(weights, ZERO)
    shares = [ZERO for _ in weights]
    if total == 0 or base == 0:
        return shares
    last = max(i for i, w in enumerate(weights) if w > 0)
    given = ZERO
    for i, w in enumerate(weights):
        if i == last:
            shares[i] = total - given
        elif w > 0:
            shares[i] = money(total * w / base)
            given += shares[i]
    return shares


def landed_costs(
    line_totals: list[Decimal],
    base_quantities: list[Decimal],
    *,
    discount: Decimal,
    sd: Decimal,
    vat: Decimal,
    vat_is_cost: bool,
) -> list[Decimal]:
    """Cost per base unit of each line (D-094): its amount, less its share of the discount, plus
    its share of SD, plus its share of VAT when the shop cannot claim it back; shares in
    proportion to the line amounts."""
    d = spread(discount, line_totals)
    s = spread(sd, line_totals)
    v = spread(vat, line_totals) if vat_is_cost else [ZERO] * len(line_totals)
    return [
        ((total - d[i] + s[i] + v[i]) / base_quantities[i]).quantize(LANDED, rounding=ROUND_HALF_UP)
        for i, total in enumerate(line_totals)
    ]


def _po_status(order: PurchaseOrder) -> str:
    lines = list(PurchaseOrderItem.objects.filter(purchase_order=order))
    if all(line.qty_received >= line.qty_ordered for line in lines):
        return PurchaseOrder.Status.RECEIVED
    return PurchaseOrder.Status.PARTIALLY_RECEIVED


def create_receipt(
    who: Who, branch_id: UUID, client_request_id: str, fields: dict[str, Any]
) -> tuple[GoodsReceipt, bool]:
    """`goods_receipts.create`, posted on create and idempotent (D-032). Returns
    (receipt, created)."""
    existing = GoodsReceipt.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        return existing, False
    supplier = _active_supplier(fields["supplier_id"])
    items: list[dict[str, Any]] = fields["items"]
    order = None
    po_lines: dict[UUID, PurchaseOrderItem] = {}
    if fields.get("purchase_order_id"):
        order = (
            PurchaseOrder.objects.select_for_update().filter(id=fields["purchase_order_id"]).first()
        )
        if order is None:
            raise InvalidInput("purchase_order_id", "No such order.")
        if order.supplier_id != supplier.id or order.branch_id != branch_id:
            raise InvalidInput("purchase_order_id", "The order is for another supplier or branch.")
        if order.status not in (PurchaseOrder.Status.SENT, PurchaseOrder.Status.PARTIALLY_RECEIVED):
            raise Conflict("Goods can be received only against a sent order.")
        po_lines = {
            line.id: line
            for line in PurchaseOrderItem.objects.select_for_update().filter(purchase_order=order)
        }
    lines = _stock_lines(items, "quantity")
    for index, item in enumerate(items):
        po_item_id = item.get("purchase_order_item_id")
        if po_item_id is None:
            continue
        po_line = po_lines.get(po_item_id)
        if po_line is None or po_line.variant_id != item["variant_id"]:
            raise InvalidInput(
                f"items[{index}].purchase_order_item_id", "Not a line of this order for this item."
            )

    line_totals = [money(i["quantity"] * i["unit_cost"]) for i in items]
    base_qty = [
        (i["quantity"] * line.factor).quantize(QTY) for i, line in zip(items, lines, strict=True)
    ]
    subtotal = sum(line_totals, ZERO)
    discount = fields.get("discount_total", ZERO)
    sd, vat = fields.get("sd_total", ZERO), fields.get("vat_total", ZERO)
    if discount > subtotal:
        raise InvalidInput("discount_total", "The discount is more than the goods.")
    vat_is_cost = shop_setting(who.shop_id, "vat_regime") not in CLAIMS_VAT
    landed = landed_costs(
        line_totals, base_qty, discount=discount, sd=sd, vat=vat, vat_is_cost=vat_is_cost
    )

    batches: list[UUID | None] = []
    for index, (item, line) in enumerate(zip(items, lines, strict=True)):
        if not line.variant.needs_batch:
            batches.append(None)
            continue
        if not item.get("batch_no"):
            raise InvalidInput(f"items[{index}].batch_no", "This item needs a batch number.")
        if line.variant.has_expiry and not item.get("expiry_date"):
            raise InvalidInput(f"items[{index}].expiry_date", "This item needs an expiry date.")
        try:
            batch = stock.batch_for(
                who.shop_id,
                line.variant.id,
                item["batch_no"],
                item.get("expiry_date"),
                item.get("manufactured_date"),
                money(landed[index]),
            )
        except stock.InvalidInput as exc:
            raise InvalidInput(f"items[{index}].{exc.field}", str(exc)) from None
        batches.append(batch.id)

    received_at: datetime = fields.get("received_at") or timezone.now()
    try:
        with transaction.atomic():  # the unique key decides a race between two retries
            receipt = GoodsReceipt.objects.create(
                shop_id=who.shop_id,
                branch_id=branch_id,
                supplier=supplier,
                purchase_order=order,
                receipt_no=next_number(branch_id, "receipt").text,
                client_request_id=client_request_id,
                supplier_invoice_no=fields.get("supplier_invoice_no", ""),
                subtotal=subtotal,
                discount_total=discount,
                sd_total=sd,
                vat_total=vat,
                total=subtotal - discount + sd + vat,
                received_by_id=who.user_id,
                received_at=received_at,
            )
    except IntegrityError:
        again = GoodsReceipt.objects.filter(client_request_id=client_request_id).first()
        if again is None:
            raise
        return again, False
    GoodsReceiptItem.objects.bulk_create(
        GoodsReceiptItem(
            shop_id=who.shop_id,
            goods_receipt=receipt,
            purchase_order_item_id=item.get("purchase_order_item_id"),
            variant_id=item["variant_id"],
            unit_id=item["unit_id"],
            batch_id=batches[n],
            line_no=n + 1,
            batch_no=item.get("batch_no", "") or "",
            expiry_date=item.get("expiry_date"),
            quantity=item["quantity"],
            unit_factor=lines[n].factor,
            base_quantity=base_qty[n],
            unit_cost=item["unit_cost"],
            line_total=line_totals[n],
            landed_unit_cost=landed[n],
        )
        for n, item in enumerate(items)
    )
    try:
        stock.post_changes(
            who.stock,
            branch_id,
            "purchase",
            "goods_receipt",
            receipt.id,
            [
                stock.StockChange(line.variant.id, base_qty[n], batches[n], landed[n])
                for n, line in enumerate(lines)
            ],
            check_policy=False,
        )
    except stock.InvalidInput as exc:
        raise InvalidInput(f"items.{exc.field}", str(exc)) from None
    if receipt.total != 0:
        post_ledger(who, supplier.id, "receipt", receipt.total, goods_receipt_id=receipt.id)
    if order is not None:
        for n, item in enumerate(items):
            po_line = po_lines.get(item.get("purchase_order_item_id"))  # type: ignore[arg-type]
            if po_line is None:
                continue
            ordered_factor = unit_factor(po_line.variant_id, po_line.unit_id) or Decimal("1")
            po_line.qty_received = (po_line.qty_received + base_qty[n] / ordered_factor).quantize(
                QTY
            )
            po_line.save(update_fields=["qty_received", "updated_at"])
        order.status = _po_status(order)
        order.save(update_fields=["status", "updated_at"])
    _audit(
        who,
        "goods_receipt.create",
        "goods_receipt",
        receipt.id,
        {"receipt_no": receipt.receipt_no, "total": str(receipt.total)},
    )
    return receipt, True


# ---- Purchase returns (FR-PU-04) ----------------------------------------------------------------


def _returnable(receipt: GoodsReceipt) -> dict[tuple[UUID, UUID | None], Decimal]:
    """Base quantity per (variant, batch) received on a receipt, less what was returned."""
    left: dict[tuple[UUID, UUID | None], Decimal] = {}
    for item in GoodsReceiptItem.objects.filter(goods_receipt=receipt):
        key = (item.variant_id, item.batch_id)
        left[key] = left.get(key, ZERO) + item.base_quantity
    returned = PurchaseReturnItem.objects.filter(purchase_return__goods_receipt=receipt)
    for back in returned:
        key = (back.variant_id, back.batch_id)
        left[key] = left.get(key, ZERO) - back.quantity
    return left


def create_return(
    who: Who, branch_id: UUID, fields: dict[str, Any], approval_id: UUID | None = None
) -> PurchaseReturn:
    """`purchase_returns.create`: stock goes out (the shop's negative-stock policy applies) and
    the amount owed goes down, in one transaction. Quantities and costs are per base unit."""
    supplier = _active_supplier(fields["supplier_id"])
    _approve(who, "purchase.manage", "purchase_return", branch_id, approval_id)  # D-097
    items: list[dict[str, Any]] = fields["items"]
    receipt = None
    if fields.get("goods_receipt_id"):
        receipt = GoodsReceipt.objects.filter(id=fields["goods_receipt_id"]).first()
        if receipt is None or receipt.supplier_id != supplier.id or receipt.branch_id != branch_id:
            raise InvalidInput("goods_receipt_id", "No such receipt from this supplier here.")
    variants = stock_variants({i["variant_id"] for i in items})
    for index, item in enumerate(items):
        variant = variants.get(item["variant_id"])
        if variant is None or not variant.track_stock:
            raise InvalidInput(f"items[{index}].variant_id", "Item not found in this shop.")
        if variant.needs_batch and not item.get("batch_id"):
            raise InvalidInput(f"items[{index}].batch_id", "Say which batch goes back.")
        if item["quantity"] <= 0:
            raise InvalidInput(f"items[{index}].quantity", "The quantity must be more than zero.")
    if receipt is not None:
        left = _returnable(receipt)
        for index, item in enumerate(items):
            key = (item["variant_id"], item.get("batch_id"))
            left[key] = left.get(key, ZERO) - item["quantity"]
            if left[key] < 0:
                raise InvalidInput(
                    f"items[{index}].quantity", "More than was received on this receipt."
                )
    total = sum((money(i["quantity"] * i["unit_cost"]) for i in items), ZERO)
    purchase_return = PurchaseReturn.objects.create(
        shop_id=who.shop_id,
        branch_id=branch_id,
        supplier=supplier,
        goods_receipt=receipt,
        return_no=next_number(branch_id, "purchase_return").text,
        total=total,
        reason=fields.get("reason", ""),
        created_by_id=who.user_id,
    )
    PurchaseReturnItem.objects.bulk_create(
        PurchaseReturnItem(
            shop_id=who.shop_id,
            purchase_return=purchase_return,
            variant_id=item["variant_id"],
            batch_id=item.get("batch_id"),
            line_no=n,
            quantity=item["quantity"],
            unit_cost=item["unit_cost"],
        )
        for n, item in enumerate(items, start=1)
    )
    try:
        stock.post_changes(
            who.stock,
            branch_id,
            "purchase_return",
            "purchase_return",
            purchase_return.id,
            [stock.StockChange(i["variant_id"], -i["quantity"], i.get("batch_id")) for i in items],
        )
    except stock.InvalidInput as exc:
        raise InvalidInput(f"items.{exc.field}", str(exc)) from None
    if total != 0:
        post_ledger(who, supplier.id, "return", -total, purchase_return_id=purchase_return.id)
    _audit(
        who,
        "purchase_return.create",
        "purchase_return",
        purchase_return.id,
        {"return_no": purchase_return.return_no, "total": str(total)},
    )
    return purchase_return


# ---- Supplier payments and approvals (B1-10; FR-PU-05, D-032, D-038, D-097) --------------------

LATER_METHODS = ("credit", "gift_card", "loyalty", "store_credit")  # customer-side methods


class ShiftRequired(Exception):
    """A drawer payment needs the payer's open shift in that branch (`SHIFT_REQUIRED`)."""


def payment_method(method_id: UUID) -> Any:
    """An active payment method a supplier can be paid with. `payment_methods` belongs to
    `sales`, a sibling app (D-034), so it is read through this table's foreign key, not
    imported."""
    model = SupplierPayment._meta.get_field("payment_method").related_model
    method: Any = model._default_manager.filter(id=method_id, is_active=True).first()
    if method is None or method.code in LATER_METHODS:
        raise InvalidInput("payment_method_id", "Pay with cash, card, bank or mobile money.")
    return method


def _approve(who: Who, code: str, action: str, branch_id: UUID, approval_id: UUID | None) -> None:
    """A manager's approval when the role holds `code` marked as needing one (D-083)."""
    if needs_approval(who.membership_id, code):
        consume_approval(approval_id, action, requested_by=who.user_id, branch_id=branch_id)


def create_payment(
    who: Who,
    supplier: Supplier,
    *,
    branch_id: UUID,
    client_request_id: str,
    amount: Decimal,
    payment_method_id: UUID,
    reference: str = "",
    from_drawer: bool = False,
    approval_id: UUID | None = None,
) -> tuple[SupplierPayment, bool]:
    """`supplier_payments.create`, idempotent (D-032). Paying more than is owed needs a
    `supplier_overpay` approval (owners excepted); otherwise a role whose `supplier.manage`
    needs approval needs a `supplier_payment` one (D-097). From the drawer it is cash, tied to the
    payer's open shift in that branch, and counts in its expected cash (D-038). Returns
    (payment, created)."""
    existing = SupplierPayment.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        return existing, False
    if amount <= 0:
        raise InvalidInput("amount", "The amount must be more than zero.")
    method = payment_method(payment_method_id)
    shift_id = None
    if from_drawer:
        if method.code != "cash":
            raise InvalidInput("payment_method_id", "Money from the drawer is cash.")
        shift = open_shift(who.user_id)
        if shift is None or shift.branch_id != branch_id:
            raise ShiftRequired("Open a shift in this branch to pay from its drawer.")
        shift_id = shift.id
    supplier = Supplier.objects.select_for_update().get(id=supplier.id)
    if amount > supplier.payable_balance:
        if not is_owner(who.membership_id):
            consume_approval(
                approval_id,
                "supplier_overpay",
                requested_by=who.user_id,
                branch_id=branch_id,
                entity_id=supplier.id,
            )
    else:
        _approve(who, "supplier.manage", "supplier_payment", branch_id, approval_id)
    try:
        with transaction.atomic():  # the unique key decides a race between two retries
            payment = SupplierPayment.objects.create(
                shop_id=who.shop_id,
                supplier=supplier,
                branch_id=branch_id,
                shift_id=shift_id,
                payment_method_id=method.id,
                amount=amount,
                reference=reference.strip(),
                client_request_id=client_request_id,
                paid_by_id=who.user_id,
                paid_at=timezone.now(),
            )
    except IntegrityError:
        again = SupplierPayment.objects.filter(client_request_id=client_request_id).first()
        if again is None:
            raise
        return again, False
    post_ledger(who, supplier.id, "payment", -amount, supplier_payment_id=payment.id)
    _audit(
        who,
        "supplier_payment.create",
        "supplier_payment",
        payment.id,
        {"supplier_id": str(supplier.id), "amount": str(amount), "from_drawer": from_drawer},
    )
    return payment, True
