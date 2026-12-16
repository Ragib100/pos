"""Write operations of the sales app (API.md 4.8; FR-S, FR-P; D-026, D-032, D-042, D-049, D-052,
D-060, D-090, D-104). Every function runs in the request transaction with the shop in the context.

A completed sale is written in one transaction: the bill number, the lines with their snapshots,
the payments and the stock movements (rule 6, rule 7, D-049). A held sale touches no stock and has
no number until it is completed."""

from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F, ProtectedError
from django.utils import timezone

from apps.accounts.selectors import (
    OpenShift,
    module_enabled,
    open_shift,
    shift_is_open,
    shop_setting,
)
from apps.accounts.services import consume_approval, next_number
from apps.audit.services import record
from apps.catalog.selectors import SaleVariant, sale_variants, stock_variants, unit_price
from apps.catalog.services import image_kind
from apps.core import files
from apps.core.models import uuid7
from apps.customers import services as customers
from apps.customers.selectors import sale_customer
from apps.inventory import services as stock
from apps.inventory.selectors import batch_owners, on_hand_by_variant
from apps.promotions import selectors as promos
from apps.promotions import services as coupons
from apps.sales import bill
from apps.sales.models import (
    Expense,
    ExpenseCategory,
    Payment,
    PaymentMethod,
    ReceiptTemplate,
    Sale,
    SaleItem,
    SalePromotion,
)

QTY_STEP = Decimal("0.001")
VAT_REGIMES = ("standard", "reduced_no_credit")  # shops that charge VAT on bills (D-060)
CUSTOMER_METHODS = ("credit", "loyalty", "store_credit")  # need the bill's customer (B1-08)
POINTLESS_METHODS = ("gift_card", "loyalty", "store_credit")  # earn no points (D-050)


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


class Conflict(Exception):
    """The sale or payment is not in a state that allows this (`CONFLICT`)."""


class ShiftRequired(Exception):
    """No open shift on this register (`SHIFT_REQUIRED`)."""


class PaymentNotComplete(Exception):
    """The payments do not cover the bill (`PAYMENT_NOT_COMPLETE`)."""

    def __init__(self, grand_total: Decimal, paid: Decimal) -> None:
        super().__init__("The payments do not cover the bill.")
        self.grand_total = grand_total
        self.paid = paid


class CouponInvalid(Exception):
    """`COUPON_INVALID` (D-104): `reason_code` says why (`promotions.selectors.REASONS`)."""

    def __init__(self, message: str, reason_code: str) -> None:
        super().__init__(message)
        self.reason_code = reason_code


class NotVoidable(Exception):
    """`SALE_NOT_VOIDABLE`: not completed, or its shift is closed (rule 6)."""


class CreditLimitExceeded(Exception):
    """`CREDIT_LIMIT_EXCEEDED`: the credit would take the customer's due over their limit and no
    manager's `credit_limit` approval came with the call (FR-P-05)."""

    def __init__(self, credit_limit: Decimal, due_balance: Decimal, amount: Decimal) -> None:
        super().__init__("This credit is over the customer's credit limit.")
        self.credit_limit = credit_limit
        self.due_balance = due_balance
        self.amount = amount


@dataclass(frozen=True)
class Seller:
    """Who sells, where, and what their role allows (from the session, never the client)."""

    user_id: UUID
    shop_id: UUID
    membership_id: UUID
    branch_id: UUID
    register_id: UUID | None
    can_override_price: bool = False
    discount_limit: Decimal | None = Decimal("0")  # None: no limit (owner)
    void_needs_approval: bool = True
    credit_needs_approval: bool = True  # credit over the customer's limit (customer.credit)
    return_needs_approval: bool = True  # the role's return.create needs a manager (D-103)
    late_return_needs_approval: bool = True  # past the return window: everyone but owners
    ip_address: str = ""

    @property
    def customer_who(self) -> customers.Who:
        return customers.Who(self.user_id, self.shop_id, self.branch_id, self.ip_address)

    @property
    def who(self) -> stock.Who:
        return stock.Who(
            self.user_id, self.shop_id, self.membership_id, self.branch_id, self.ip_address
        )


@dataclass(frozen=True)
class LineRequest:
    variant_id: UUID
    unit_id: UUID
    quantity: Decimal
    batch_id: UUID | None = None
    discount: bill.Discount | None = None
    unit_price: Decimal | None = None  # an override, only with sale.price_override


@dataclass(frozen=True)
class PaymentRequest:
    payment_method_id: UUID
    amount: Decimal
    tendered: Decimal | None = None
    transaction_ref: str = ""
    confirmed: bool = False
    gift_card_code: str = ""  # with the gift_card method
    points: int | None = None  # with the loyalty method
    sale_return_id: UUID | None = None  # an exchange's bill paid with its return's refund


@dataclass(frozen=True)
class Buyer:
    name: str = ""
    address: str = ""
    bin: str = ""


@dataclass
class PricedLine:
    request: LineRequest
    variant: SaleVariant
    unit_factor: Decimal
    unit_price: Decimal
    overridden: bool
    result: bill.LineOut


@dataclass
class Priced:
    lines: list[PricedLine]
    totals: bill.BillOut
    warnings: list[dict[str, str]] = field(default_factory=list)
    taken: tuple[promos.OfferTaken, ...] = ()  # promotions and the coupon's, in order
    coupon_id: UUID | None = None
    coupon_code: str = ""

    def over_limit(self, limit: Decimal | None) -> bool:
        return limit is not None and self.totals.manual_discount_percent > limit


# ---- Pricing (sales.preview and every write) ------------------------------------------------


def _customer_group(customer_id: UUID | None) -> UUID | None:
    """The sale's customer must be active; their group prices the bill (D-008, D-093)."""
    if customer_id is None:
        return None
    customer = sale_customer(customer_id)
    if customer is None:
        raise InvalidInput("customer_id", "No active customer with this id.")
    return customer.group_id


def _service_vat_percent(shop_id: UUID) -> Decimal:
    """The shop's default VAT rate, charged on a service charge (D-047)."""
    try:
        tax = shop_setting(shop_id, "tax") or {}
    except KeyError:
        tax = {}
    return Decimal(str(tax.get("default_vat_percent", "15.00")))


def _check_batch(
    index: int, line: LineRequest, owners: dict[UUID, UUID], kinds: dict[UUID, Any]
) -> None:
    """A chosen batch must be one of this item's, and only items with batches take one (B2-05).
    Without one, batch items are sold first-expiring-first-out (B1-03)."""
    if line.batch_id is None:
        return
    kind = kinds.get(line.variant_id)
    if kind is None or not kind.needs_batch:
        raise InvalidInput(f"lines[{index}].batch_id", "This item has no batches.")
    if owners.get(line.batch_id) != line.variant_id:
        raise InvalidInput(f"lines[{index}].batch_id", "This batch is not of this item.")


def _quantity(index: int, quantity: Decimal, allows_decimal: bool) -> None:
    where = f"lines[{index}].quantity"
    if quantity <= 0:
        raise InvalidInput(where, "The quantity must be more than zero.")
    if quantity != quantity.quantize(QTY_STEP):
        raise InvalidInput(where, "Use at most three decimals.")
    if not allows_decimal and quantity != quantity.to_integral_value():
        raise InvalidInput(where, "This unit is sold in whole numbers.")


def price(
    seller: Seller,
    lines: list[LineRequest],
    *,
    bill_discount: bill.Discount | None = None,
    customer_id: UUID | None = None,
    coupon_code: str = "",
) -> Priced:
    """Price a bill at the seller's branch (D-008, D-052, D-047, D-060). No side effects."""
    group_id = _customer_group(customer_id)
    if not lines:
        raise InvalidInput("lines", "Add at least one item.")
    variants = sale_variants([line.variant_id for line in lines], seller.branch_id, group_id)
    chosen = [line.batch_id for line in lines if line.batch_id is not None]
    owners = batch_owners(chosen) if chosen else {}
    kinds = stock_variants({line.variant_id for line in lines}) if chosen else {}
    priced_inputs: list[tuple[LineRequest, SaleVariant, Decimal, Decimal, bool]] = []
    for i, line in enumerate(lines):
        variant = variants.get(line.variant_id)
        if variant is None or not variant.sellable:
            raise InvalidInput(f"lines[{i}].variant_id", "This item is not for sale here.")
        unit = variant.units.get(line.unit_id)
        if unit is None:
            raise InvalidInput(f"lines[{i}].unit_id", "This item is not sold in this unit.")
        _quantity(i, line.quantity, unit.allows_decimal)
        _check_batch(i, line, owners, kinds)
        if line.unit_price is not None:
            if not seller.can_override_price:
                raise InvalidInput(f"lines[{i}].unit_price", "Your role may not change prices.")
            if line.unit_price < 0:
                raise InvalidInput(f"lines[{i}].unit_price", "A price cannot be negative.")
            amount, overridden = line.unit_price, True
        else:
            amount = unit_price(variant.price, unit.factor_to_base, unit.pack_price)
            overridden = False
        priced_inputs.append((line, variant, unit.factor_to_base, amount, overridden))

    try:  # D-052 steps 1 and 2: automatic offers, then the coupon
        evaluation = promos.evaluate_bill(
            seller.shop_id,
            seller.branch_id,
            [
                promos.BillLine(variant.id, bill.money(amount * line.quantity), line.quantity * f)
                for line, variant, f, amount, _ in priced_inputs
            ],
            at=timezone.now(),
            coupon_code=coupon_code.strip(),
            customer_id=customer_id,
        )
    except promos.CouponInvalid as exc:
        raise CouponInvalid(str(exc), exc.reason_code) from None
    regime = shop_setting(seller.shop_id, "vat_regime")
    try:
        totals = bill.compute(
            [
                bill.LineIn(
                    unit_price=amount,
                    quantity=line.quantity,
                    tax=bill.Tax(
                        variant.tax.tax_type,
                        variant.tax.rate_percent,
                        variant.tax.sd_percent,
                        variant.tax.is_inclusive,
                    ),
                    discount=line.discount,
                    promotion_discount=evaluation.line_discounts[i],
                )
                for i, (line, variant, _, amount, _) in enumerate(priced_inputs)
            ],
            bill_discount=bill_discount,
            charge_vat=regime in VAT_REGIMES,
            service_charge_percent=Decimal(
                str(shop_setting(seller.shop_id, "service_charge_percent"))
            ),
            service_vat_percent=_service_vat_percent(seller.shop_id),
        )
    except bill.BillError as exc:
        raise InvalidInput(exc.field, str(exc)) from None

    priced = Priced(
        lines=[
            PricedLine(line, variant, factor, amount, overridden, result)
            for (line, variant, factor, amount, overridden), result in zip(
                priced_inputs, totals.lines, strict=True
            )
        ],
        totals=totals,
        taken=evaluation.taken,
        coupon_id=evaluation.coupon_id,
        coupon_code=evaluation.coupon_code,
    )
    priced.warnings = _warnings(seller, priced)
    return priced


def _warnings(seller: Seller, priced: Priced) -> list[dict[str, str]]:
    out = []
    needed: dict[UUID, Decimal] = {}
    for line in priced.lines:
        needed[line.variant.id] = (
            needed.get(line.variant.id, Decimal("0")) + line.request.quantity * line.unit_factor
        )
    on_hand = on_hand_by_variant(seller.branch_id, list(needed))
    seen: set[UUID] = set()
    for line in priced.lines:
        vid, have = line.variant.id, on_hand.get(line.variant.id)
        if have is not None and have < needed[vid] and vid not in seen:
            seen.add(vid)
            out.append(
                {
                    "code": "LOW_STOCK",
                    "message": f"{line.variant.name}: {have.normalize():f} in stock.",
                }
            )
    if priced.over_limit(seller.discount_limit):
        out.append(
            {
                "code": "DISCOUNT_OVER_LIMIT",
                "message": "The discount is over your limit; a manager must approve it.",
            }
        )
    return out


# ---- Writing a sale ---------------------------------------------------------------------------


def _shift_here(seller: Seller) -> OpenShift:
    """The seller's open shift, which must be on this session's register (rule 9)."""
    shift = open_shift(seller.user_id)
    if (
        shift is None
        or seller.register_id is None
        or shift.register_id != seller.register_id
        or shift.branch_id != seller.branch_id
    ):
        raise ShiftRequired("Open a shift on this register first.")
    return shift


def _approve_discount(seller: Seller, priced: Priced, approval_id: UUID | None) -> bool:
    """Use the approval for a discount over the role's limit. Returns whether it was used."""
    if priced.over_limit(seller.discount_limit):
        consume_approval(
            approval_id,
            "discount_over_limit",
            requested_by=seller.user_id,
            branch_id=seller.branch_id,
        )
        return True
    return False


def _write_lines(sale: Sale, priced: Priced) -> list[SaleItem]:
    items = []
    for n, line in enumerate(priced.lines, start=1):
        r = line.result
        items.append(
            SaleItem(
                shop_id=sale.shop_id,
                sale=sale,
                variant_id=line.variant.id,
                batch_id=line.request.batch_id,
                line_no=n,
                name_snapshot=line.variant.name,
                name_bn_snapshot=line.variant.name_bn,
                sku_snapshot=line.variant.sku,
                unit_id=line.request.unit_id,
                quantity=line.request.quantity,
                unit_factor=line.unit_factor,
                base_quantity=(line.request.quantity * line.unit_factor).quantize(QTY_STEP),
                unit_price=bill.money(line.unit_price),
                discount_amount=r.discount_amount,
                tax_type=line.variant.tax.tax_type,
                sd_percent=line.variant.tax.sd_percent,
                sd_amount=r.sd_amount,
                tax_rate_percent=line.variant.tax.rate_percent,
                tax_amount=r.tax_amount,
                line_total=r.line_total,
                price_overridden=line.overridden,
            )
        )
    items = SaleItem.objects.bulk_create(items)
    rows = []
    for taken in priced.taken:  # D-104: per line, or once for a whole-bill offer
        if taken.scope == "bill":
            rows.append(
                SalePromotion(
                    shop_id=sale.shop_id,
                    sale=sale,
                    promotion_id=taken.promotion_id,
                    discount_amount=taken.total,
                )
            )
            continue
        rows.extend(
            SalePromotion(
                shop_id=sale.shop_id,
                sale=sale,
                sale_item=item,
                promotion_id=taken.promotion_id,
                discount_amount=amount,
            )
            for item, amount in zip(items, taken.amounts, strict=True)
            if amount > 0
        )
    SalePromotion.objects.bulk_create(rows)
    return items


def _clear_lines(sale: Sale) -> None:
    """A held bill is a draft: its lines and offers go before they are written again."""
    SalePromotion.objects.filter(sale=sale).delete()
    SaleItem.objects.filter(sale=sale).delete()


def _set_totals(sale: Sale, priced: Priced) -> None:
    t = priced.totals
    sale.subtotal = t.subtotal
    sale.discount_total = t.discount_total
    sale.sd_total = t.sd_total
    sale.tax_total = t.tax_total
    sale.service_charge = t.service_charge
    sale.grand_total = t.grand_total


def _check_payment(sale: Sale, where: str, method: PaymentMethod, p: PaymentRequest) -> None:
    """What each method needs besides the amount (B1-08)."""
    if p.gift_card_code.strip() and method.code != "gift_card":
        raise InvalidInput(f"{where}.gift_card_code", "Only a gift card payment has a code.")
    if p.points is not None and method.code != "loyalty":
        raise InvalidInput(f"{where}.points", "Only a loyalty payment uses points.")
    if method.code in CUSTOMER_METHODS and sale.customer_id is None:
        raise InvalidInput(f"{where}.payment_method_id", "Add the customer to the bill first.")
    if method.code == "credit" and not module_enabled(sale.shop_id, "credit_sales"):
        raise InvalidInput(
            f"{where}.payment_method_id", "Credit sales are switched off for this shop."
        )
    if method.code == "gift_card" and not p.gift_card_code.strip():
        raise InvalidInput(f"{where}.gift_card_code", "Enter the gift card code.")
    if method.code == "loyalty" and p.points is None:
        raise InvalidInput(f"{where}.points", "Enter the points to use.")


def _charge_credit(seller: Seller, sale: Sale, amount: Decimal, approval_id: UUID | None) -> None:
    """Add the credit to the customer's due. Over the limit it needs a manager's `credit_limit`
    approval, unless the role holds `customer.credit` freely (then it is only audited)."""
    assert sale.customer_id is not None
    customer_id = sale.customer_id

    def over_limit(credit_limit: Decimal, due_balance: Decimal) -> None:
        if seller.credit_needs_approval:
            if approval_id is None:
                raise CreditLimitExceeded(credit_limit, due_balance, amount)
            consume_approval(
                approval_id,
                "credit_limit",
                requested_by=seller.user_id,
                branch_id=sale.branch_id,
                entity_id=customer_id,
            )
        _audit(
            seller,
            "sale.credit_over_limit",
            "customer",
            customer_id,
            {
                "sale_id": str(sale.id),
                "amount": str(amount),
                "credit_limit": str(credit_limit),
                "due_balance": str(due_balance),
                "approval_id": str(approval_id) if approval_id else None,
            },
        )

    customers.charge_credit(seller.customer_who, customer_id, sale.id, amount, over_limit)


def _post_to_customer(
    seller: Seller,
    sale: Sale,
    taken: list[tuple[int, PaymentMethod, PaymentRequest]],
    credit_approval_id: UUID | None,
) -> None:
    """Write the ledgers behind credit, store credit, points and gift card payments, in the
    sale's transaction (D-039, D-050)."""
    who = seller.customer_who
    credit = sum((p.amount for _, m, p in taken if m.code == "credit"), Decimal("0.00"))
    if credit > 0:
        _charge_credit(seller, sale, credit, credit_approval_id)
    for i, method, p in taken:
        try:
            if method.code == "store_credit":
                assert sale.customer_id is not None
                customers.spend_store_credit(who, sale.customer_id, sale.id, p.amount)
            elif method.code == "loyalty":
                assert sale.customer_id is not None and p.points is not None
                customers.redeem_points(who, sale.customer_id, sale.id, p.points, p.amount)
            elif method.code == "gift_card":
                customers.redeem_gift_card(who, p.gift_card_code, p.amount, sale.id)
        except customers.InvalidInput as e:
            raise InvalidInput(f"payments[{i}].{e.field}", str(e)) from None


def _take_payments(
    seller: Seller,
    sale: Sale,
    shift_id: UUID,
    payments: list[PaymentRequest],
    credit_approval_id: UUID | None = None,
) -> None:
    """Check and write the payments (FR-P-02, FR-P-05, FR-P-06, D-042). They must add up to the
    bill exactly; cash change comes from `tendered`. A credit payment is a payment row in the
    `credit` method and the sale's `due_amount`; `paid_total` is what was paid otherwise."""
    methods = {
        m.id: m
        for m in PaymentMethod.objects.filter(
            id__in=[p.payment_method_id for p in payments], is_active=True
        )
    }
    rows, paid, change = [], Decimal("0.00"), Decimal("0.00")
    taken: list[tuple[int, PaymentMethod, PaymentRequest]] = []
    now = timezone.now()
    for i, p in enumerate(payments):
        where = f"payments[{i}]"
        method = methods.get(p.payment_method_id)
        if method is None:
            raise InvalidInput(f"{where}.payment_method_id", "This payment method is not active.")
        if p.amount <= 0:
            raise InvalidInput(f"{where}.amount", "The amount must be more than zero.")
        _check_payment(sale, where, method, p)
        verification = Payment.Verification.NONE
        if method.requires_reference:
            if not p.transaction_ref.strip():
                raise InvalidInput(f"{where}.transaction_ref", "Enter the transaction ID.")
            if not p.confirmed:
                raise InvalidInput(f"{where}.confirmed", "Confirm the slip or the MFS message.")
            verification = Payment.Verification.VERIFIED
        if p.tendered is not None:
            if method.code != "cash":
                raise InvalidInput(f"{where}.tendered", "Only cash is tendered.")
            if p.tendered < p.amount:
                raise InvalidInput(f"{where}.tendered", "Less than the amount.")
            change += p.tendered - p.amount
        paid += p.amount
        taken.append((i, method, p))
        rows.append(
            Payment(
                shop_id=sale.shop_id,
                branch_id=sale.branch_id,
                shift_id=shift_id,
                sale=sale,
                payment_method=method,
                direction=Payment.Direction.IN,
                amount=p.amount,
                tendered=p.tendered,
                transaction_ref=p.transaction_ref.strip(),
                verification_status=verification,
                paid_at=now,
                sale_return_id=p.sale_return_id,
            )
        )
    if paid < sale.grand_total:
        raise PaymentNotComplete(sale.grand_total, paid)
    if paid > sale.grand_total:
        raise InvalidInput(
            "payments",
            "The payments are more than the bill. Enter the cash handed over as tendered.",
        )
    _post_to_customer(seller, sale, taken, credit_approval_id)
    Payment.objects.bulk_create(rows)
    credit = sum((p.amount for _, m, p in taken if m.code == "credit"), Decimal("0.00"))
    sale.paid_total = paid - credit
    sale.change_given = change
    sale.due_amount = credit


def _complete(
    seller: Seller,
    sale: Sale,
    shift: OpenShift,
    payments: list[PaymentRequest],
    credit_approval_id: UUID | None = None,
) -> None:
    """Number the bill, take the payments and the stock, and snapshot costs (D-049, B1-03). A
    coupon's use is recorded with its limits checked under a lock (D-104)."""
    if sale.coupon_id is not None:
        try:
            coupons.redeem(sale.shop_id, sale.coupon_id, sale.id, sale.customer_id)
        except coupons.CouponInvalid as exc:
            raise CouponInvalid(str(exc), exc.reason_code) from None
    sale.shift_id = shift.id
    sale.register_id = shift.register_id
    sale.cashier_id = seller.user_id
    _take_payments(seller, sale, shift.id, payments, credit_approval_id)
    items = list(sale.items.order_by("line_no"))
    costs = stock.post_sale(
        seller.who,
        sale.branch_id,
        sale.id,
        [stock.SaleLine(i.id, i.variant_id, i.base_quantity, i.batch_id) for i in items],
    )
    for item in items:
        cost = costs[item.id]
        item.cost_snapshot = bill.money(cost.unit_cost * item.unit_factor)
        own = {a.batch_id for a in cost.allocations if a.variant_id == item.variant_id}
        if item.batch_id is None and len(own) == 1:
            item.batch_id = own.pop()  # taken from one batch: show it on the line
    SaleItem.objects.bulk_update(items, ["cost_snapshot", "batch_id"])
    sale.bill_no = next_number(sale.branch_id, "bill", shift.register_id).text
    sale.status = Sale.Status.COMPLETED
    sale.sold_at = timezone.now()
    sale.save()
    if sale.customer_id is not None:  # loyalty points on what was paid in money (D-050)
        earned_on = sum(
            (
                p.amount
                for p in sale.payments.select_related("payment_method")
                if p.payment_method.code not in POINTLESS_METHODS
            ),
            Decimal("0.00"),
        )
        customers.earn_for_sale(seller.customer_who, sale.customer_id, sale.id, earned_on)


def create_sale(
    seller: Seller,
    *,
    client_request_id: str,
    status: str,
    lines: list[LineRequest],
    payments: list[PaymentRequest] | None = None,
    bill_discount: bill.Discount | None = None,
    customer_id: UUID | None = None,
    coupon_code: str = "",
    buyer: Buyer | None = None,
    note: str = "",
    approval_id: UUID | None = None,
) -> tuple[Sale, bool]:
    """`sales.create`. Repeating `client_request_id` returns the first sale (D-032).
    Returns (sale, created)."""
    existing = Sale.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        return existing, False
    shift = _shift_here(seller)
    priced = price(
        seller, lines, bill_discount=bill_discount, customer_id=customer_id, coupon_code=coupon_code
    )
    discount_approved = _approve_discount(seller, priced, approval_id)
    buyer = buyer or Buyer()
    try:
        with transaction.atomic():  # the unique key decides a race between two retries
            sale = Sale(
                shop_id=seller.shop_id,
                branch_id=seller.branch_id,
                register_id=shift.register_id,
                shift_id=shift.id,
                cashier_id=seller.user_id,
                customer_id=customer_id,
                coupon_id=priced.coupon_id,
                client_request_id=client_request_id,
                status=Sale.Status.HELD,
                buyer_name=buyer.name,
                buyer_address=buyer.address,
                buyer_bin=buyer.bin,
                note=note,
            )
            _set_totals(sale, priced)
            sale.save()
    except IntegrityError:
        again = Sale.objects.filter(client_request_id=client_request_id).first()
        if again is None:
            raise
        return again, False
    _write_lines(sale, priced)
    if status == Sale.Status.COMPLETED:  # the approval is single-use: the discount comes first
        _complete(seller, sale, shift, payments or [], None if discount_approved else approval_id)
    return sale, True


def _locked(sale_id: UUID) -> Sale:
    sale = Sale.objects.select_for_update().filter(id=sale_id).first()
    if sale is None:
        raise Conflict("This sale does not exist.")
    return sale


def update_held(
    seller: Seller,
    sale_id: UUID,
    *,
    lines: list[LineRequest],
    bill_discount: bill.Discount | None = None,
    customer_id: UUID | None = None,
    coupon_code: str = "",
    note: str = "",
    approval_id: UUID | None = None,
) -> Sale:
    """`sales.update_held`: replace a held bill's lines (FR-S-05)."""
    sale = _locked(sale_id)
    if sale.status != Sale.Status.HELD:
        raise Conflict("Only a held bill can be changed.")
    if sale.branch_id != seller.branch_id:
        raise Conflict("This bill is held at another branch.")
    priced = price(
        seller, lines, bill_discount=bill_discount, customer_id=customer_id, coupon_code=coupon_code
    )
    _approve_discount(seller, priced, approval_id)
    _clear_lines(sale)  # nothing was posted for a held bill
    _write_lines(sale, priced)
    _set_totals(sale, priced)
    sale.customer_id = customer_id
    sale.coupon_id = priced.coupon_id
    sale.note = note
    sale.save()
    return sale


def complete_held(
    seller: Seller,
    sale_id: UUID,
    payments: list[PaymentRequest],
    approval_id: UUID | None = None,
) -> Sale:
    """`sales.complete`: safe to retry. A completed bill comes back unchanged (D-032).
    `approval_id` is a manager's `credit_limit` approval for credit over the limit."""
    sale = _locked(sale_id)
    if sale.status == Sale.Status.COMPLETED:
        return sale
    if sale.status != Sale.Status.HELD:
        raise Conflict("This bill is not held.")
    if sale.branch_id != seller.branch_id:
        raise Conflict("This bill is held at another branch.")
    _complete(seller, sale, _shift_here(seller), payments, approval_id)
    return sale


def discard_held(sale_id: UUID) -> None:
    """`sales.discard_held`: only a held bill; completed sales are never deleted (rule 6)."""
    sale = _locked(sale_id)
    if sale.status != Sale.Status.HELD:
        raise Conflict("Only a held bill can be discarded.")
    _clear_lines(sale)
    sale.delete()


# ---- Void and failed payments (rule 6, D-042) -----------------------------------------------


def void_sale(seller: Seller, sale_id: UUID, reason: str, approval_id: UUID | None) -> Sale:
    """`sales.void`: only a completed sale whose shift is still open, with a reason and a
    manager's approval (rule 6). Puts the stock back and pays the money out on the sale's shift.
    Nothing is deleted."""
    sale = _locked(sale_id)
    if sale.status != Sale.Status.COMPLETED:
        raise NotVoidable("Only a completed sale can be voided.")
    if not shift_is_open(sale.shift_id):
        raise NotVoidable("This sale's shift is closed. Use a return.")
    if seller.void_needs_approval:
        consume_approval(
            approval_id,
            "void_sale",
            requested_by=seller.user_id,
            branch_id=sale.branch_id,
            entity_id=sale.id,
        )
    try:  # credit and store credit back first: a due already paid off cannot be undone here
        customers.reverse_sale_balances(seller.customer_who, sale.id)
    except customers.InvalidInput:
        raise NotVoidable(
            "The customer has already paid off part of this credit. Use a return."
        ) from None
    customers.refund_sale_gift_cards(seller.customer_who, sale.id)
    stock.reverse_sale(seller.who, sale.branch_id, sale.id)
    customers.reverse_sale_points(seller.customer_who, sale.id)
    now = timezone.now()
    paid_back = [
        Payment(
            shop_id=sale.shop_id,
            branch_id=sale.branch_id,
            shift_id=sale.shift_id,
            sale=sale,
            payment_method_id=p.payment_method_id,
            direction=Payment.Direction.OUT,
            amount=p.amount,
            verification_status=Payment.Verification.NONE,
            paid_at=now,
        )
        for p in sale.payments.filter(direction=Payment.Direction.IN).exclude(
            verification_status=Payment.Verification.FAILED
        )
    ]
    Payment.objects.bulk_create(paid_back)
    sale.status = Sale.Status.VOIDED
    sale.voided_by_id = seller.user_id
    sale.voided_at = now
    sale.void_reason = reason
    sale.save()
    _audit(seller, "sale.void", "sale", sale.id, {"bill_no": sale.bill_no, "reason": reason})
    return sale


def fail_payment(
    seller: Seller, payment_id: UUID, reason: str, approval_id: UUID | None
) -> Payment:
    """`payments.update`: a confirmed card or MFS payment found bad later (D-042). The sale is
    unchanged. With a customer on the sale the amount becomes their due (`failed_payment`);
    otherwise it is a loss on the payment's shift."""
    payment = Payment.objects.select_for_update().filter(id=payment_id).first()
    if payment is None:
        raise Conflict("This payment does not exist.")
    if payment.verification_status == Payment.Verification.FAILED:
        raise Conflict("This payment is already marked failed.")
    if payment.direction != Payment.Direction.IN or (
        payment.verification_status != Payment.Verification.VERIFIED
    ):
        raise Conflict("Only a confirmed card or MFS payment can be marked failed.")
    approval = consume_approval(
        approval_id,
        "payment_failed",
        requested_by=seller.user_id,
        branch_id=payment.branch_id,
        entity_id=payment.id,
    )
    payment.verification_status = Payment.Verification.FAILED
    payment.failed_by_id = approval.approved_by_id
    payment.failed_at = timezone.now()
    payment.failure_reason = reason
    payment.save()
    sale = payment.sale
    if sale is not None and sale.customer_id is not None:
        customers.failed_payment_due(seller.customer_who, sale.customer_id, sale.id, payment.amount)
    _audit(
        seller,
        "payment.failed",
        "payment",
        payment.id,
        {"amount": str(payment.amount), "reason": reason, "sale_id": str(payment.sale_id)},
    )
    return payment


def _audit(seller: Seller, action: str, entity: str, entity_id: UUID, new: Any) -> None:
    record(
        action,
        entity,
        entity_id,
        actor_user_id=seller.user_id,
        shop_id=seller.shop_id,
        branch_id=seller.branch_id,
        new_data=new,
        ip_address=seller.ip_address,
    )


# ---- Payment methods (FR-P-01) --------------------------------------------------------------

DEFAULT_METHODS = [
    ("cash", "Cash", "নগদ টাকা", False),
    ("card", "Card", "কার্ড", True),
    ("bkash", "bKash", "বিকাশ", True),
    ("nagad", "Nagad", "নগদ", True),
    ("rocket", "Rocket", "রকেট", True),
    ("credit", "Credit", "বাকি", False),  # B1-08: the four below need no transaction ID
    ("gift_card", "Gift card", "গিফট কার্ড", False),
    ("loyalty", "Loyalty points", "লয়্যালটি পয়েন্ট", False),
    ("store_credit", "Store credit", "স্টোর ক্রেডিট", False),
]


def add_default_payment_methods(shop_id: UUID, shop_type_code: str, preset: dict[str, Any]) -> None:
    """The sales app's shop-created step (settings.SHOP_CREATED_STEPS): cash, card, the MFS
    methods, and credit, gift card, loyalty and store credit (B1-08). Safe to run twice."""
    for code, name, name_bn, needs_ref in DEFAULT_METHODS:
        PaymentMethod.objects.get_or_create(
            shop_id=shop_id,
            code=code,
            defaults={"name": name, "name_bn": name_bn, "requires_reference": needs_ref},
        )


def save_payment_method(
    seller_shop_id: UUID, method: PaymentMethod | None, fields: dict[str, Any]
) -> PaymentMethod:
    """`payment_methods.create` / `update`. One row per code."""
    code = fields.get("code", method.code if method else "")
    needs_ref = fields.get("requires_reference", method.requires_reference if method else False)
    if needs_ref and code in (*CUSTOMER_METHODS, "gift_card"):
        raise InvalidInput(
            "requires_reference", "Only card and MFS payments have a transaction ID."
        )
    if method is None:
        if PaymentMethod.objects.filter(code=fields["code"]).exists():
            raise InvalidInput("code", "This method already exists.")
        return PaymentMethod.objects.create(shop_id=seller_shop_id, **fields)
    if "code" in fields and fields["code"] != method.code:
        raise InvalidInput("code", "The code of a method cannot change.")
    for key, value in fields.items():
        setattr(method, key, value)
    method.save()
    return method


# ---- Expenses (B1-12; FR-SH-04, D-038) ---------------------------------------------------------


@dataclass(frozen=True)
class Spender:
    """Who records an expense (from the session)."""

    user_id: UUID
    shop_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""


def _audit_spender(who: Spender, action: str, entity_id: UUID, new: Any) -> None:
    record(
        action,
        "expense",
        entity_id,
        actor_user_id=who.user_id,
        shop_id=who.shop_id,
        branch_id=who.branch_id,
        new_data=new,
        ip_address=who.ip_address,
    )


def save_expense_category(
    shop_id: UUID, category: ExpenseCategory | None, fields: dict[str, Any]
) -> ExpenseCategory:
    """`expense_categories.create` / `update`; names are unique in the shop."""
    category = category or ExpenseCategory(shop_id=shop_id)
    for key, value in fields.items():
        setattr(category, key, value)
    try:
        with transaction.atomic():
            category.save()
    except IntegrityError:
        raise InvalidInput("name", "A category with this name exists.") from None
    return category


def delete_expense_category(category: ExpenseCategory) -> None:
    try:
        with transaction.atomic():
            category.delete()
    except IntegrityError, ProtectedError:
        raise Conflict("Expenses use this category.") from None


def _drawer_shift(who: Spender, branch_id: UUID, method: PaymentMethod) -> UUID:
    """A drawer expense is cash from the spender's open shift in that branch (D-038)."""
    if method.code != "cash":
        raise InvalidInput("payment_method_id", "Money from the drawer is cash.")
    shift = open_shift(who.user_id)
    if shift is None or shift.branch_id != branch_id:
        raise ShiftRequired("Open a shift in this branch to pay from its drawer.")
    return shift.id


def _expense_fields(who: Spender, expense: Expense, fields: dict[str, Any]) -> None:
    if (
        "expense_category_id" in fields
        and not ExpenseCategory.objects.filter(id=fields["expense_category_id"]).exists()
    ):
        raise InvalidInput("expense_category_id", "No such category.")
    method_id = fields.get("payment_method_id", expense.payment_method_id)
    method = PaymentMethod.objects.filter(id=method_id, is_active=True).first()
    if method is None:
        raise InvalidInput("payment_method_id", "This payment method is not active.")
    from_drawer = fields.pop("from_drawer", expense.shift_id is not None)
    for key, value in fields.items():
        setattr(expense, key, value)
    if from_drawer and expense.shift_id is None:
        expense.shift_id = _drawer_shift(who, expense.branch_id, method)
    elif from_drawer and method.code != "cash":
        raise InvalidInput("payment_method_id", "Money from the drawer is cash.")
    elif not from_drawer:
        expense.shift_id = None


def _not_in_a_closed_shift(expense: Expense) -> None:
    if expense.shift_id is not None and not shift_is_open(expense.shift_id):
        raise Conflict("This expense was paid from a closed shift's drawer.")


def create_expense(who: Spender, fields: dict[str, Any]) -> Expense:
    """`expenses.create` (FR-SH-04)."""
    expense = Expense(shop_id=who.shop_id, created_by_id=who.user_id, branch_id=fields["branch_id"])
    _expense_fields(who, expense, fields)
    expense.save()
    _audit_spender(who, "expense.create", expense.id, _expense_data(expense))
    return expense


def update_expense(who: Spender, expense: Expense, fields: dict[str, Any]) -> Expense:
    """`expenses.update`. A drawer expense of a closed shift is frozen with its Z-report."""
    expense = Expense.objects.select_for_update().get(id=expense.id)
    _not_in_a_closed_shift(expense)
    if "branch_id" in fields and fields["branch_id"] != expense.branch_id:
        if expense.shift_id is not None:
            raise InvalidInput("branch_id", "A drawer expense stays in its branch.")
    _expense_fields(who, expense, fields)
    expense.save()
    _audit_spender(who, "expense.update", expense.id, _expense_data(expense))
    return expense


def delete_expense(who: Spender, expense: Expense) -> None:
    expense = Expense.objects.select_for_update().get(id=expense.id)
    _not_in_a_closed_shift(expense)
    data = _expense_data(expense)
    expense.delete()
    _audit_spender(who, "expense.delete", UUID(data["id"]), data)


def _expense_data(expense: Expense) -> dict[str, Any]:
    return {
        "id": str(expense.id),
        "amount": str(expense.amount),
        "expense_date": str(expense.expense_date),
        "category_id": str(expense.expense_category_id),
        "from_drawer": expense.shift_id is not None,
    }


# ---- Receipts (B1-06; FR-S-08 to 11, D-036, D-040, D-099) --------------------------------------

TEMPLATE_DEFAULTS: dict[str, Any] = {
    "paper_width": "80",
    "language": "en",
    "header_text": "",
    "footer_text": "",
    "logo_path": "",
    "show_qr": True,
    "layout": {},
}


def _level(branch_id: UUID | None) -> Any:
    rows = ReceiptTemplate.objects
    return rows.filter(branch_id=branch_id) if branch_id else rows.filter(branch__isnull=True)


def effective_template(branch_id: UUID | None) -> tuple[dict[str, Any], str]:
    """The template that applies: the branch's own, else the shop's, else the built-in
    defaults. Returns (values, level) with level `branch`, `shop` or `default`."""
    for key, level in ((branch_id, "branch"), (None, "shop")):
        if level == "branch" and key is None:
            continue
        template = _level(key).first()
        if template is not None:
            return {name: getattr(template, name) for name in TEMPLATE_DEFAULTS}, level
    return dict(TEMPLATE_DEFAULTS), "default"


def _template_row(shop_id: UUID, branch_id: UUID | None) -> ReceiptTemplate:
    row: ReceiptTemplate | None = _level(branch_id).select_for_update().first()
    if row is None:  # start from what applied before, so a new branch override copies the shop's
        values, _ = effective_template(branch_id)
        row = ReceiptTemplate(shop_id=shop_id, branch_id=branch_id, **values)
    return row


def put_template(who: Spender, branch_id: UUID | None, fields: dict[str, Any]) -> ReceiptTemplate:
    """`receipt_templates.put`: the shop's template, or one branch's (FR-S-08). Audited."""
    if fields.get("language", "en") != "en":
        raise InvalidInput("language", "Receipts print in English for now (D-040).")
    row = _template_row(who.shop_id, branch_id)
    for key, value in fields.items():
        setattr(row, key, value)
    row.save()
    record(
        "receipt_template.update",
        "receipt_template",
        row.id,
        actor_user_id=who.user_id,
        shop_id=who.shop_id,
        branch_id=branch_id,
        new_data={k: v for k, v in fields.items() if k != "layout"},
        ip_address=who.ip_address,
    )
    return row


def set_template_logo(who: Spender, branch_id: UUID | None, content: bytes) -> str:
    """`receipt_templates.logo`: a PNG or JPEG of up to 2 MB under the shop's folder (D-036);
    the old file is removed once the change is saved. Returns the storage path."""
    if len(content) > settings.UPLOAD_MAX_BYTES:
        raise InvalidInput("file", "The picture is larger than 2 MB.")
    kind = image_kind(content)
    if kind is None:
        raise InvalidInput("file", "Upload a PNG or JPEG picture.")
    row = _template_row(who.shop_id, branch_id)
    old = row.logo_path if row.pk else ""
    row.logo_path = files.save(f"{who.shop_id}/receipts/{uuid7()}.{kind}", content)
    row.save()
    if old and old != row.logo_path:
        transaction.on_commit(lambda: files.delete(old))
    return row.logo_path


def mark_printed(who: Spender, sale_id: UUID) -> int:
    """`receipts.printed`: count a print. The first is the original; every later one is a
    duplicate copy (FR-S-11), and reprints are audited. Returns the new count."""
    Sale.objects.filter(id=sale_id).update(print_count=F("print_count") + 1)
    count = Sale.objects.filter(id=sale_id).values_list("print_count", flat=True).get()
    if count > 1:
        record(
            "sale.reprint",
            "sale",
            sale_id,
            actor_user_id=who.user_id,
            shop_id=who.shop_id,
            branch_id=who.branch_id,
            new_data={"print_count": count},
            ip_address=who.ip_address,
        )
    return count
