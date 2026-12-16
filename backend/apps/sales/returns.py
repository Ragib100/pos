"""Customer returns and refunds (API.md 4.12, B1-09; FR-R-01, FR-R-02; D-026, D-032, D-039, D-050,
D-051, D-060, D-096, D-103). Every function runs in the request transaction with the shop in the
context.

A return is written in one transaction: its number (and credit note number for a sale with a
buyer BIN), its lines, the stock coming back, the customer's ledgers and the refund. Nothing is
recalculated: each line refunds its share of what the sale line recorded, VAT and SD included,
and the refund is split over the ways the sale was paid in proportion (D-103)."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from decimal import ROUND_FLOOR, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone

from apps.accounts.selectors import shop_setting
from apps.accounts.services import consume_approval, next_number
from apps.customers import services as customers
from apps.customers.selectors import sale_takes
from apps.inventory import services as stock
from apps.sales import bill
from apps.sales.models import Payment, PaymentMethod, Sale, SaleItem, SaleReturn, SaleReturnItem
from apps.sales.services import (
    QTY_STEP,
    Buyer,
    Conflict,
    InvalidInput,
    LineRequest,
    PaymentRequest,
    Seller,
    _audit,
    _shift_here,
    create_sale,
    price,
)

ZERO = Decimal("0.00")
RETURNABLE = (Sale.Status.COMPLETED, Sale.Status.PARTIALLY_RETURNED)


class NotFound(Exception):
    """No such sale in this shop (`NOT_FOUND`)."""


class WindowExceeded(Exception):
    """`RETURN_WINDOW_EXCEEDED`: the sale is older than the shop's `return_days` and no
    manager's `return_window` approval came with the call."""

    def __init__(self, window_ends_at: datetime) -> None:
        super().__init__("The time for returns on this sale has passed.")
        self.window_ends_at = window_ends_at


@dataclass(frozen=True)
class ReturnLineRequest:
    sale_item_id: UUID
    quantity: Decimal
    condition: str  # good or damaged


@dataclass(frozen=True)
class ExchangeRequest:
    """The new bill of an exchange: a `sales.create` body, always completed."""

    client_request_id: str
    lines: list[LineRequest]
    payments: list[PaymentRequest] = field(default_factory=list)
    bill_discount: bill.Discount | None = None
    customer_id: UUID | None = None
    coupon_code: str = ""
    buyer: Buyer | None = None
    note: str = ""
    approval_id: UUID | None = None


@dataclass(frozen=True)
class ReturnableLine:
    sale_item_id: UUID
    name: str
    sold_qty: Decimal
    returned_qty: Decimal
    returnable_qty: Decimal
    unit_price: Decimal


@dataclass(frozen=True)
class Returnable:
    within_window: bool
    window_ends_at: datetime
    lines: list[ReturnableLine]


# ---- What can come back --------------------------------------------------------------------


def window_ends_at(sale: Sale) -> datetime:
    """The end of the sale's return window: its sale time plus the shop's `return_days`."""
    assert sale.sold_at is not None
    return sale.sold_at + timedelta(days=int(shop_setting(sale.shop_id, "return_days")))


def returned_quantities(sale_id: UUID) -> dict[UUID, Decimal]:
    """Per sale line, the quantity its returns have taken back so far."""
    rows = (
        SaleReturnItem.objects.filter(sale_return__sale_id=sale_id)
        .values("sale_item_id")
        .annotate(q=Sum("quantity"))
    )
    return {row["sale_item_id"]: row["q"] for row in rows}


def _returnable_sale(sale_id: UUID, *, lock: bool = False) -> Sale:
    rows = Sale.objects.select_for_update() if lock else Sale.objects.all()
    sale = rows.filter(id=sale_id).first()
    if sale is None:
        raise NotFound("Not found.")
    if sale.status not in RETURNABLE:
        if sale.status == Sale.Status.RETURNED:
            raise Conflict("Everything on this sale has already been returned.")
        raise Conflict("Only a completed sale can be returned.")
    return sale


def returnable(sale_id: UUID) -> Returnable:
    """`sales.returnable`: the window and, per line, what is left to return."""
    sale = _returnable_sale(sale_id)
    ends = window_ends_at(sale)
    returned = returned_quantities(sale.id)
    lines = []
    for item in SaleItem.objects.filter(sale_id=sale.id).order_by("line_no"):
        done = returned.get(item.id, Decimal("0"))
        lines.append(
            ReturnableLine(
                sale_item_id=item.id,
                name=item.name_snapshot,
                sold_qty=item.quantity,
                returned_qty=done,
                returnable_qty=item.quantity - done,
                unit_price=item.unit_price,
            )
        )
    return Returnable(timezone.now() <= ends, ends, lines)


# ---- Amounts (D-026, D-050, D-103) ---------------------------------------------------------


def _share(amount: Decimal, part: Decimal, whole: Decimal) -> Decimal:
    return amount if part == whole else bill.money(amount * part / whole)


def line_refund(item: SaleItem, before: Decimal, quantity: Decimal) -> tuple[Decimal, ...]:
    """(refund, SD, VAT) for `quantity` more of a sale line after `before` came back already:
    the difference between the line's recorded amounts' shares before and after, so the
    returns of a whole line add up to exactly what it recorded and nothing is re-rounded."""
    after = before + quantity
    return tuple(
        _share(amount, after, item.quantity) - _share(amount, before, item.quantity)
        for amount in (item.line_total, item.sd_amount, item.tax_amount)
    )


def _points(points: int, refunded: Decimal, grand_total: Decimal) -> int:
    """The part of a sale's points that follows `refunded` of its total, in whole points
    rounded down; all of them once the whole sale came back."""
    if grand_total <= 0 or refunded >= grand_total:
        return points
    return int((points * refunded / grand_total).to_integral_value(rounding=ROUND_FLOOR))


@dataclass
class _Split:
    """How a return's refund is shared out over the ways the sale was paid (D-103)."""

    credit: Decimal = ZERO  # off the customer's due (credit and failed payments)
    store_credit: Decimal = ZERO  # back to store credit
    loyalty: Decimal = ZERO  # back as points
    gift_cards: dict[UUID, Decimal] = field(default_factory=dict)  # back on each card
    money: Decimal = ZERO  # paid out in the return's refund type
    points_back: int = 0  # redeemed points given back
    points_taken: int = 0  # earned points taken back


def _buckets(sale: Sale, gift_cards: dict[UUID, Decimal]) -> list[tuple[Any, Decimal]]:
    """What the sale was paid with, money last so it takes what rounding leaves."""
    paid: dict[str, Decimal] = {"credit": ZERO, "store_credit": ZERO, "loyalty": ZERO}
    money = ZERO
    payments = Payment.objects.filter(sale_id=sale.id, direction=Payment.Direction.IN)
    for p in payments.select_related("payment_method"):
        if p.verification_status == Payment.Verification.PENDING:
            raise Conflict("A payment on this sale is still pending. Settle it first.")
        code = p.payment_method.code
        if p.verification_status == Payment.Verification.FAILED:
            if sale.customer_id is None:
                raise Conflict("A payment on this sale failed and was never paid.")
            paid["credit"] += p.amount  # it became the customer's due (D-042)
        elif code in paid:
            paid[code] += p.amount
        elif code != "gift_card":
            money += p.amount
    return [
        *paid.items(),
        *sorted(gift_cards.items(), key=lambda kv: str(kv[0])),
        ("money", money),
    ]


def split_refund(sale: Sale, refunded_before: Decimal, refund: Decimal) -> _Split:
    """Share `refund` over the sale's payments in proportion, as the difference between the
    shares of everything refunded after and before it, so the returns of a whole sale give back
    exactly what each way of paying took (D-050, D-103)."""
    takes = sale_takes(sale.id)
    buckets = _buckets(sale, takes.gift_cards)
    weights = [amount for _, amount in buckets]
    after = refunded_before + refund
    shares = [
        now - then
        for now, then in zip(
            bill.spread(after, weights), bill.spread(refunded_before, weights), strict=True
        )
    ]
    out = _Split()
    for (key, _), share in zip(buckets, shares, strict=True):
        if key in ("credit", "store_credit", "loyalty", "money"):
            setattr(out, key, share)
        elif share:
            out.gift_cards[key] = share
    paid_loyalty = dict(buckets)["loyalty"]
    if paid_loyalty > 0:
        used = takes.points_redeemed
        out.points_back = _points(used, refunded_before + refund, sale.grand_total) - _points(
            used, refunded_before, sale.grand_total
        )
    out.points_taken = _points(takes.points_earned, after, sale.grand_total) - _points(
        takes.points_earned, refunded_before, sale.grand_total
    )
    return out


# ---- returns.create ------------------------------------------------------------------------


def _cash_method(method_id: UUID | None) -> PaymentMethod:
    """Refunds are paid in cash at launch, whatever the sale was paid with (D-051)."""
    rows = PaymentMethod.objects.filter(is_active=True, code="cash")
    method = rows.filter(id=method_id).first() if method_id else rows.first()
    if method is None:
        raise InvalidInput("refund_payment_method_id", "Refunds are paid in cash.")
    return method


def _approve(seller: Seller, sale: Sale, approval_id: UUID | None, within: bool) -> UUID | None:
    """Outside the window a manager's `return_window` approval for this sale (owners
    excepted); inside it a `return` approval when the role's `return.create` needs one (D-083,
    D-103). Returns who approved."""
    if not within:
        if not seller.late_return_needs_approval:
            return None
        if approval_id is None:
            raise WindowExceeded(window_ends_at(sale))
        action = "return_window"
    elif seller.return_needs_approval:
        action = "return"
    else:
        return None
    approval = consume_approval(
        approval_id,
        action,
        requested_by=seller.user_id,
        branch_id=seller.branch_id,
        entity_id=sale.id,
    )
    return approval.approved_by_id


def _lines(sale: Sale, lines: list[ReturnLineRequest]) -> list[tuple[SaleItem, Decimal, Any]]:
    """Each requested line with what came back of it before. Raises InvalidInput."""
    if not lines:
        raise InvalidInput("lines", "Add at least one line to return.")
    items = {i.id: i for i in SaleItem.objects.filter(sale_id=sale.id)}
    returned = returned_quantities(sale.id)
    seen: set[UUID] = set()
    out = []
    for i, line in enumerate(lines):
        item = items.get(line.sale_item_id)
        if item is None:
            raise InvalidInput(f"lines[{i}].sale_item_id", "This line is not on the sale.")
        if item.id in seen:
            raise InvalidInput(f"lines[{i}].sale_item_id", "This line is listed twice.")
        seen.add(item.id)
        if line.quantity <= 0 or line.quantity != line.quantity.quantize(QTY_STEP):
            raise InvalidInput(
                f"lines[{i}].quantity", "Enter more than zero, with at most three decimals."
            )
        before = returned.get(item.id, Decimal("0"))
        if line.quantity > item.quantity - before:
            raise InvalidInput(
                f"lines[{i}].quantity",
                f"More than was sold. {item.quantity - before} can still be returned.",
            )
        out.append((item, before, line))
    return out


def _exchange(
    seller: Seller,
    sale: Sale,
    sale_return: SaleReturn,
    exchange: ExchangeRequest,
    credit: Decimal,
    cash: PaymentMethod,
) -> Sale:
    """The exchange's new bill, paid with the return's refund (a cash payment in that points at
    the return, after the customer's own payments) and the rest by the body's payments. The
    return pays the whole refund out, so the drawer's net is what was handed back (D-103)."""
    customer_id = exchange.customer_id or sale.customer_id
    priced = price(
        seller,
        exchange.lines,
        bill_discount=exchange.bill_discount,
        customer_id=customer_id,
        coupon_code=exchange.coupon_code,
    )
    used = min(credit, priced.totals.grand_total)
    payments = list(exchange.payments)
    if used > 0:
        payments.append(
            PaymentRequest(payment_method_id=cash.id, amount=used, sale_return_id=sale_return.id)
        )
    new_sale, created = create_sale(
        seller,
        client_request_id=exchange.client_request_id,
        status=Sale.Status.COMPLETED,
        lines=exchange.lines,
        payments=payments,
        bill_discount=exchange.bill_discount,
        customer_id=customer_id,
        coupon_code=exchange.coupon_code,
        buyer=exchange.buyer,
        note=exchange.note,
        approval_id=exchange.approval_id,
    )
    if not created:
        raise InvalidInput("exchange_sale.client_request_id", "This bill was already made.")
    return new_sale


def _prefixed(exc: InvalidInput, prefix: str) -> InvalidInput:
    return InvalidInput(f"{prefix}.{exc.field}", str(exc))


def create_return(
    seller: Seller,
    *,
    client_request_id: str,
    sale_id: UUID,
    lines: list[ReturnLineRequest],
    refund_type: str,
    refund_payment_method_id: UUID | None = None,
    exchange: ExchangeRequest | None = None,
    reason: str = "",
    approval_id: UUID | None = None,
) -> tuple[SaleReturn, bool]:
    """`returns.create`. Repeating `client_request_id` returns the first return (D-032).
    Returns (return, created)."""
    existing = SaleReturn.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        return existing, False
    shift = _shift_here(seller)
    sale = _returnable_sale(sale_id, lock=True)  # returns of one sale wait for each other
    if refund_type == SaleReturn.RefundType.EXCHANGE and exchange is None:
        raise InvalidInput("exchange_sale", "Add the new bill of the exchange.")
    if refund_type != SaleReturn.RefundType.EXCHANGE and exchange is not None:
        raise InvalidInput("exchange_sale", "Only an exchange has a new bill.")
    if refund_type == SaleReturn.RefundType.STORE_CREDIT and sale.customer_id is None:
        raise InvalidInput("refund_type", "Store credit needs the sale's customer.")
    if refund_type == SaleReturn.RefundType.STORE_CREDIT and refund_payment_method_id:
        raise InvalidInput("refund_payment_method_id", "Store credit is not paid out.")
    cash = _cash_method(refund_payment_method_id)
    wanted = _lines(sale, lines)
    within = timezone.now() <= window_ends_at(sale)
    approved_by = _approve(seller, sale, approval_id, within)

    amounts = [line_refund(item, before, line.quantity) for item, before, line in wanted]
    refunded_before = (
        SaleReturn.objects.filter(sale_id=sale.id).aggregate(s=Sum("refund_total"))["s"] or ZERO
    )
    returned = returned_quantities(sale.id)
    for item, _, line in wanted:
        returned[item.id] = returned.get(item.id, Decimal("0")) + line.quantity
    everything_back = all(
        returned.get(i.id, Decimal("0")) >= i.quantity
        for i in SaleItem.objects.filter(sale_id=sale.id).only("id", "quantity")
    )
    refund = sum((a[0] for a in amounts), ZERO)
    if everything_back:  # the last return also gives back the service charge and VAT rounding
        refund = sale.grand_total - refunded_before

    try:
        with transaction.atomic():  # the unique key decides a race between two retries
            sale_return = SaleReturn.objects.create(
                shop_id=seller.shop_id,
                branch_id=seller.branch_id,
                return_no=next_number(seller.branch_id, "return").text,
                credit_note_no=(
                    next_number(seller.branch_id, "credit_note").text if sale.buyer_bin else None
                ),
                sale=sale,
                shift_id=shift.id,
                processed_by_id=seller.user_id,
                approved_by_id=approved_by,
                refund_type=refund_type,
                refund_total=refund,
                client_request_id=client_request_id,
                reason=reason.strip(),
            )
    except IntegrityError:
        again = SaleReturn.objects.filter(client_request_id=client_request_id).first()
        if again is None:
            raise
        return again, False

    items = SaleReturnItem.objects.bulk_create(
        SaleReturnItem(
            shop_id=seller.shop_id,
            sale_return=sale_return,
            sale_item=item,
            variant_id=item.variant_id,
            batch_id=item.batch_id,
            quantity=line.quantity,
            refund_amount=amount[0],
            sd_amount=amount[1],
            tax_amount=amount[2],
            item_condition=line.condition,
        )
        for (item, _, line), amount in zip(wanted, amounts, strict=True)
    )
    try:
        _put_back(seller, sale, items, wanted)
    except stock.InvalidInput as exc:  # more than the sale took from its batches
        raise InvalidInput(exc.field.replace("base_quantity", "quantity"), str(exc)) from None

    money = _give_back(seller, sale, sale_return, split_refund(sale, refunded_before, refund))
    now = timezone.now()
    if refund_type == SaleReturn.RefundType.STORE_CREDIT and money > 0:
        assert sale.customer_id is not None
        customers.credit_for_return(
            seller.customer_who, sale.customer_id, money, sale.id, sale_return.id
        )
    elif refund_type != SaleReturn.RefundType.STORE_CREDIT and money > 0:
        Payment.objects.create(
            shop_id=seller.shop_id,
            branch_id=seller.branch_id,
            shift_id=shift.id,
            sale=sale,
            sale_return=sale_return,
            payment_method=cash,
            direction=Payment.Direction.OUT,
            amount=money,
            verification_status=Payment.Verification.NONE,
            paid_at=now,
        )
    if exchange is not None:
        try:
            new_sale = _exchange(seller, sale, sale_return, exchange, money, cash)
        except InvalidInput as exc:
            raise _prefixed(exc, "exchange_sale") from None
        sale_return.exchange_sale = new_sale
        sale_return.save(update_fields=["exchange_sale", "updated_at"])

    sale.status = Sale.Status.RETURNED if everything_back else Sale.Status.PARTIALLY_RETURNED
    sale.save(update_fields=["status", "updated_at"])
    _audit(
        seller,
        "sale.return",
        "sale_return",
        sale_return.id,
        {
            "sale_id": str(sale.id),
            "return_no": sale_return.return_no,
            "refund_total": str(refund),
            "refund_type": refund_type,
            "outside_window": not within,
            "approved_by": str(approved_by) if approved_by else None,
            "reason": sale_return.reason,
        },
    )
    return sale_return, True


def _give_back(seller: Seller, sale: Sale, sale_return: SaleReturn, split: _Split) -> Decimal:
    """Write the customer's side of the refund (D-039, D-050, D-103): the credit share off their
    due, the store credit and the gift card value the sale used back where they came from, and
    the points. Returns the money left to refund in the return's refund type."""
    who = seller.customer_who
    money = split.money
    try:
        if split.credit > 0:
            off = ZERO
            if sale.customer_id is not None:
                off = customers.reduce_due_for_return(
                    who, sale.customer_id, split.credit, sale.id, sale_return.id
                )
            money += split.credit - off  # what they already paid off comes back as money
        if split.store_credit > 0:
            assert sale.customer_id is not None
            customers.credit_for_return(
                who, sale.customer_id, split.store_credit, sale.id, sale_return.id
            )
        for card_id, amount in split.gift_cards.items():
            if amount > 0:
                customers.refund_gift_card(who, card_id, amount, sale.id, sale_return.id)
        if sale.customer_id is not None and (split.points_back or split.points_taken):
            customers.points_for_return(
                who,
                sale.customer_id,
                sale.id,
                sale_return.id,
                earned_back=split.points_taken,
                redeemed_back=split.points_back,
            )
    except customers.InvalidInput as exc:  # a balance rule broke: a bug, not the caller's input
        raise Conflict(str(exc)) from None
    return money


def _put_back(
    seller: Seller,
    sale: Sale,
    items: list[SaleReturnItem],
    wanted: list[tuple[SaleItem, Decimal, Any]],
) -> None:
    """The returned items back into the batches they left, damaged ones out again (D-096)."""
    stock.post_return(
        seller.who,
        seller.branch_id,
        sale.id,
        [
            stock.ReturnLine(
                line_ref=r.id,
                variant_id=item.variant_id,
                base_quantity=(line.quantity * item.unit_factor).quantize(QTY_STEP),
                condition=line.condition,
                batch_id=item.batch_id,
            )
            for r, (item, _, line) in zip(items, wanted, strict=True)
        ],
    )
