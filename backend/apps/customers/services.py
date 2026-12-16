"""Write operations of the customers app (API.md 4.11; FR-C; D-039, D-050, D-054, D-093).
Every function runs in the caller's transaction with the shop in the context.

Balances change only through `post_balance`, `post_points` and the gift card functions: each
locks the row, writes the ledger entry with its `balance_after` and updates the cached balance in
the same transaction (rule 5)."""

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_FLOOR, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone

from apps.accounts.selectors import module_enabled, shop_setting, shop_today
from apps.audit.services import record
from apps.customers.models import (
    Customer,
    CustomerLedger,
    DueCollection,
    GiftCard,
    GiftCardTransaction,
    LoyaltyTransaction,
)

ZERO = Decimal("0.00")
CENT = Decimal("0.01")
DELETED_NAME = "Deleted customer"
VOID_NOTE = "Sale voided"
RETURN_NOTE = "Sale returned"
# Methods a due can be paid with: money only, never credit, points, gift card or store credit.
DUE_METHODS = ("cash", "card", "bkash", "nagad", "rocket")


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


class Conflict(Exception):
    """The record is not in a state that allows this (`CONFLICT`)."""


@dataclass(frozen=True)
class Who:
    """Who makes the change, for ledger rows and audit."""

    user_id: UUID
    shop_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""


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


# ---- Customers (FR-C-01) ----------------------------------------------------------------------


def normalize_phone(phone: str) -> str:
    """Digits and a leading +, so "01711-000 000" and "01711000000" are the same customer."""
    phone = phone.strip()
    keep = "".join(c for c in phone if c.isdigit())
    return ("+" + keep) if phone.startswith("+") else keep


def _save(customer: Customer) -> Customer:
    try:
        with transaction.atomic():
            customer.save()
    except IntegrityError:
        raise InvalidInput("phone", "Another customer has this phone number.") from None
    return customer


def create_customer(who: Who, fields: dict[str, Any]) -> Customer:
    """`customers.create`."""
    phone = normalize_phone(fields.pop("phone"))
    if not phone:
        raise InvalidInput("phone", "Enter a phone number.")
    customer = _save(Customer(shop_id=who.shop_id, phone=phone, **fields))
    _audit(
        who,
        "customer.create",
        "customer",
        customer.id,
        {"credit_limit": str(customer.credit_limit)},
    )
    return customer


def update_customer(who: Who, customer: Customer, changes: dict[str, Any]) -> Customer:
    """`customers.update`. A deleted (anonymized) customer cannot be changed; a credit limit
    change is audited."""
    if customer.status == Customer.Status.DELETED:
        raise Conflict("This customer was deleted.")
    if "phone" in changes:
        changes["phone"] = normalize_phone(changes["phone"])
        if not changes["phone"]:
            raise InvalidInput("phone", "Enter a phone number.")
    old_limit = customer.credit_limit
    for key, value in changes.items():
        setattr(customer, key, value)
    _save(customer)
    if "credit_limit" in changes and changes["credit_limit"] != old_limit:
        _audit(
            who,
            "customer.credit_limit",
            "customer",
            customer.id,
            {"old": str(old_limit), "new": str(customer.credit_limit)},
        )
    return customer


def anonymize_customer(who: Who, customer: Customer, reason: str) -> None:
    """`customers.anonymize` (D-054): personal data is cleared, sales and ledgers stay. Refused
    while the customer owes money or holds store credit. The audit row keeps only the reason."""
    customer = Customer.objects.select_for_update().get(id=customer.id)
    if customer.status == Customer.Status.DELETED:
        raise Conflict("This customer was already deleted.")
    if customer.due_balance != 0 or customer.store_credit_balance != 0:
        raise Conflict("Settle the due and store credit first.")
    customer.name = DELETED_NAME
    customer.phone = ""
    customer.email = ""
    customer.address = ""
    customer.birthday = None
    customer.status = Customer.Status.DELETED
    customer.save()
    _audit(who, "customer.anonymize", "customer", customer.id, {"reason": reason})


# ---- Due and store credit (customer_ledger, D-039) -------------------------------------------


def post_balance(
    who: Who,
    customer_id: UUID,
    balance_type: str,
    entry_type: str,
    amount: Decimal,
    *,
    sale_id: UUID | None = None,
    due_collection_id: UUID | None = None,
    sale_return_id: UUID | None = None,
    note: str = "",
) -> CustomerLedger:
    """Change a customer's due (+ owes more) or store credit (+ holds more) with a ledger row.
    Neither balance may go below zero."""
    if amount == 0:
        raise InvalidInput("amount", "The amount must not be zero.")
    customer = Customer.objects.select_for_update().get(id=customer_id)
    field = (
        "due_balance" if balance_type == CustomerLedger.BalanceType.DUE else "store_credit_balance"
    )
    after: Decimal = getattr(customer, field) + amount
    if after < 0:
        raise InvalidInput("amount", "This is more than the customer's balance.")
    setattr(customer, field, after)
    customer.save(update_fields=[field, "updated_at"])
    return CustomerLedger.objects.create(
        shop_id=customer.shop_id,
        customer=customer,
        balance_type=balance_type,
        entry_type=entry_type,
        amount=amount,
        balance_after=after,
        sale_id=sale_id,
        due_collection_id=due_collection_id,
        sale_return_id=sale_return_id,
        note=note,
        created_by_id=who.user_id,
    )


# ---- Loyalty points (D-050) -------------------------------------------------------------------


def post_points(
    who: Who,
    customer_id: UUID,
    entry_type: str,
    delta: int,
    *,
    sale_id: UUID | None = None,
    sale_return_id: UUID | None = None,
    note: str = "",
    allow_negative: bool = False,
) -> LoyaltyTransaction:
    """Change a customer's points with a ledger row. The balance may go below zero only for a
    reversal (a void or a return after the points were spent)."""
    if delta == 0:
        raise InvalidInput("points_delta", "The change must not be zero.")
    customer = Customer.objects.select_for_update().get(id=customer_id)
    after = customer.loyalty_points + delta
    if after < 0 and not allow_negative:
        raise InvalidInput("points_delta", "The customer does not have that many points.")
    customer.loyalty_points = after
    customer.save(update_fields=["loyalty_points", "updated_at"])
    return LoyaltyTransaction.objects.create(
        shop_id=customer.shop_id,
        customer=customer,
        sale_id=sale_id,
        sale_return_id=sale_return_id,
        entry_type=entry_type,
        points_delta=delta,
        balance_after=after,
        note=note,
        created_by_id=who.user_id,
    )


def points_for(shop_id: UUID, amount: Decimal) -> int:
    """Points earned on an amount (D-050): one point per `points_per_amount` taka, whole
    points, rounded down. 0 when the loyalty module is off."""
    if amount <= 0 or not module_enabled(shop_id, "loyalty"):
        return 0
    per = Decimal(str(shop_setting(shop_id, "loyalty_rule")["points_per_amount"]))
    if per <= 0:
        return 0
    return int((amount / per).to_integral_value(rounding=ROUND_FLOOR))


def earn_for_sale(who: Who, customer_id: UUID, sale_id: UUID, amount: Decimal) -> int:
    """Points for a completed sale, on the amount paid by methods other than points, gift card
    and store credit (the caller sums it, D-050). Returns the points given."""
    points = points_for(who.shop_id, amount)
    if points:
        post_points(who, customer_id, LoyaltyTransaction.EntryType.EARN, points, sale_id=sale_id)
    return points


def reverse_sale_points(who: Who, sale_id: UUID) -> None:
    """A void takes back the sale's points (earned and redeemed), with opposite entries."""
    rows = (
        LoyaltyTransaction.objects.filter(sale_id=sale_id)
        .values("customer_id", "entry_type")
        .annotate(total=Sum("points_delta"))
    )
    for row in rows:
        if row["total"]:
            post_points(
                who,
                row["customer_id"],
                row["entry_type"],
                -row["total"],
                sale_id=sale_id,
                note="Sale voided",
                allow_negative=True,
            )


def adjust_points(who: Who, customer: Customer, delta: int, reason: str) -> int:
    """`customers.loyalty_adjust`: a manual change with a reason, audited."""
    if customer.status == Customer.Status.DELETED:
        raise Conflict("This customer was deleted.")
    entry = post_points(who, customer.id, LoyaltyTransaction.EntryType.ADJUST, delta, note=reason)
    _audit(
        who, "loyalty.adjust", "customer", customer.id, {"points_delta": delta, "reason": reason}
    )
    return entry.balance_after


# ---- Gift cards (FR-P-05) ---------------------------------------------------------------------


def _new_code() -> str:
    """A 16-digit code nobody can guess from another card's."""
    while True:
        code = "".join(secrets.choice("0123456789") for _ in range(16))
        if not GiftCard.objects.filter(code=code).exists():
            return code


def _card_txn(
    who: Who,
    card: GiftCard,
    kind: str,
    delta: Decimal,
    sale_id: UUID | None,
    sale_return_id: UUID | None = None,
) -> None:
    GiftCardTransaction.objects.create(
        shop_id=card.shop_id,
        gift_card=card,
        sale_id=sale_id,
        sale_return_id=sale_return_id,
        entry_type=kind,
        amount_delta=delta,
        balance_after=card.balance,
        created_by_id=who.user_id,
    )


def issue_gift_card(
    who: Who,
    *,
    initial_value: Decimal,
    code: str = "",
    customer_id: UUID | None = None,
    expires_at: date | None = None,
) -> GiftCard:
    """`gift_cards.create`: a card with its value, and the `issue` entry."""
    if initial_value <= 0:
        raise InvalidInput("initial_value", "The value must be more than zero.")
    if expires_at is not None and expires_at < shop_today(who.shop_id):
        raise InvalidInput("expires_at", "The expiry date has passed.")
    if (
        customer_id is not None
        and not Customer.objects.filter(id=customer_id, status=Customer.Status.ACTIVE).exists()
    ):
        raise InvalidInput("customer_id", "No active customer with this id.")
    code = code.strip().upper() or _new_code()
    card = GiftCard(
        shop_id=who.shop_id,
        code=code,
        customer_id=customer_id,
        initial_value=initial_value,
        balance=initial_value,
        expires_at=expires_at,
        created_by_id=who.user_id,
    )
    try:
        with transaction.atomic():
            card.save()
    except IntegrityError:
        raise InvalidInput("code", "A card with this code exists.") from None
    _card_txn(who, card, GiftCardTransaction.EntryType.ISSUE, initial_value, None)
    _audit(who, "gift_card.issue", "gift_card", card.id, {"initial_value": str(initial_value)})
    return card


def update_gift_card(who: Who, card: GiftCard, changes: dict[str, Any]) -> GiftCard:
    """`gift_cards.update`: cancel it, or change its expiry. A cancelled card stays cancelled."""
    card = GiftCard.objects.select_for_update().get(id=card.id)
    if card.status == GiftCard.Status.CANCELLED:
        raise Conflict("This card is cancelled.")
    if "expires_at" in changes:
        card.expires_at = changes["expires_at"]
    if changes.get("status") == GiftCard.Status.CANCELLED:
        card.status = GiftCard.Status.CANCELLED
    card.save()
    _audit(
        who,
        "gift_card.update",
        "gift_card",
        card.id,
        {"status": card.status, "expires_at": str(card.expires_at) if card.expires_at else None},
    )
    return card


def usable_status(card: GiftCard, today: date) -> str:
    """The card's status as the till sees it: an active card past its date is expired."""
    if card.status == GiftCard.Status.ACTIVE and card.expires_at and card.expires_at < today:
        return GiftCard.Status.EXPIRED
    return card.status


def redeem_gift_card(who: Who, code: str, amount: Decimal, sale_id: UUID) -> GiftCard:
    """Spend from a card as a payment (used by B1-08 inside the sale's transaction)."""
    card = GiftCard.objects.select_for_update().filter(code=code.strip().upper()).first()
    if card is None:
        raise InvalidInput("gift_card_code", "No gift card with this code.")
    if usable_status(card, shop_today(who.shop_id)) != GiftCard.Status.ACTIVE:
        raise InvalidInput("gift_card_code", "This gift card cannot be used.")
    if amount <= 0 or amount > card.balance:
        raise InvalidInput("amount", f"The card holds {card.balance}.")
    card.balance -= amount
    if card.balance == 0:
        card.status = GiftCard.Status.USED
    card.save()
    _card_txn(who, card, GiftCardTransaction.EntryType.REDEEM, -amount, sale_id)
    return card


def refund_gift_card(
    who: Who,
    card_id: UUID,
    amount: Decimal,
    sale_id: UUID,
    sale_return_id: UUID | None = None,
) -> GiftCard:
    """Put money back on a card (a void or a return of a sale it paid for)."""
    card = GiftCard.objects.select_for_update().get(id=card_id)
    if amount <= 0 or card.balance + amount > card.initial_value:
        raise InvalidInput("amount", "More than the card ever held.")
    card.balance += amount
    if card.status == GiftCard.Status.USED:
        card.status = GiftCard.Status.ACTIVE
    card.save()
    _card_txn(who, card, GiftCardTransaction.EntryType.REFUND, amount, sale_id, sale_return_id)
    return card


def refund_sale_gift_cards(who: Who, sale_id: UUID) -> None:
    """A void puts back on each card what the sale took from it (B1-08)."""
    rows = (
        GiftCardTransaction.objects.filter(sale_id=sale_id)
        .values("gift_card_id")
        .annotate(total=Sum("amount_delta"))
        .order_by("gift_card_id")
    )
    for row in rows:
        if row["total"] < 0:
            refund_gift_card(who, row["gift_card_id"], -row["total"], sale_id)


# ---- Payments inside a sale (B1-08; FR-P-05, FR-P-06; D-039, D-050) ---------------------------
# The sales app calls these inside the sale's transaction, after it checked that the sale's
# customer is active and that the payments add up to the bill.


def charge_credit(
    who: Who,
    customer_id: UUID,
    sale_id: UUID,
    amount: Decimal,
    on_over_limit: Callable[[Decimal, Decimal], None],
) -> CustomerLedger:
    """A credit sale: the amount is added to the customer's due (`credit_sale`). When the new due
    would pass the credit limit, `on_over_limit(credit_limit, due_balance)` is called with the
    customer locked: it raises to refuse, or returns once a manager has approved."""
    customer = Customer.objects.select_for_update().get(id=customer_id)
    if customer.due_balance + amount > customer.credit_limit:
        on_over_limit(customer.credit_limit, customer.due_balance)
    return post_balance(
        who,
        customer_id,
        CustomerLedger.BalanceType.DUE,
        CustomerLedger.EntryType.CREDIT_SALE,
        amount,
        sale_id=sale_id,
    )


def spend_store_credit(
    who: Who, customer_id: UUID, sale_id: UUID, amount: Decimal
) -> CustomerLedger:
    """Store credit used as a payment (`store_credit_used`); never more than the customer holds."""
    try:
        return post_balance(
            who,
            customer_id,
            CustomerLedger.BalanceType.STORE_CREDIT,
            CustomerLedger.EntryType.STORE_CREDIT_USED,
            -amount,
            sale_id=sale_id,
        )
    except InvalidInput:
        raise InvalidInput("amount", "This is more than the customer's store credit.") from None


def points_value(shop_id: UUID, points: int) -> Decimal:
    """What `points` are worth as a payment (D-050: `point_value`, default 1 point = 1 taka)."""
    value = Decimal(str(shop_setting(shop_id, "loyalty_rule")["point_value"]))
    return (value * points).quantize(CENT)


def redeem_points(
    who: Who, customer_id: UUID, sale_id: UUID, points: int, amount: Decimal
) -> LoyaltyTransaction:
    """Points used as a payment (`redeem`). The amount must be exactly what the points are worth,
    and the shop's loyalty module must be on."""
    if not module_enabled(who.shop_id, "loyalty"):
        raise InvalidInput("points", "Loyalty points are switched off for this shop.")
    if points <= 0:
        raise InvalidInput("points", "Enter the points to use.")
    worth = points_value(who.shop_id, points)
    if amount != worth:
        raise InvalidInput("amount", f"{points} points are worth {worth}.")
    return post_points(
        who, customer_id, LoyaltyTransaction.EntryType.REDEEM, -points, sale_id=sale_id
    )


def reverse_sale_balances(who: Who, sale_id: UUID) -> None:
    """A void takes the sale's credit back off the customer's due and gives back the store credit
    it used, with opposite entries of the same type. Raises InvalidInput when the customer has
    already paid off part of that credit, since the due cannot go below zero."""
    rows = (
        CustomerLedger.objects.filter(
            sale_id=sale_id,
            entry_type__in=[
                CustomerLedger.EntryType.CREDIT_SALE,
                CustomerLedger.EntryType.STORE_CREDIT_USED,
            ],
        )
        .values("customer_id", "balance_type", "entry_type")
        .annotate(total=Sum("amount"))
        .order_by("customer_id", "balance_type", "entry_type")
    )
    for row in rows:
        if row["total"]:
            post_balance(
                who,
                row["customer_id"],
                row["balance_type"],
                row["entry_type"],
                -row["total"],
                sale_id=sale_id,
                note=VOID_NOTE,
            )


def reduce_due_for_return(
    who: Who, customer_id: UUID, amount: Decimal, sale_id: UUID, sale_return_id: UUID
) -> Decimal:
    """A return takes its share of a credit sale off the customer's due (`return_credit`), but
    never more than they still owe: what they already paid off comes back as money (D-103).
    Returns the amount taken off."""
    customer = Customer.objects.select_for_update().get(id=customer_id)
    off = min(amount, customer.due_balance)
    if off > 0:
        post_balance(
            who,
            customer_id,
            CustomerLedger.BalanceType.DUE,
            CustomerLedger.EntryType.RETURN_CREDIT,
            -off,
            sale_id=sale_id,
            sale_return_id=sale_return_id,
            note=RETURN_NOTE,
        )
    return off


def credit_for_return(
    who: Who, customer_id: UUID, amount: Decimal, sale_id: UUID, sale_return_id: UUID
) -> None:
    """A return's refund (or the store credit the sale used) back as store credit."""
    post_balance(
        who,
        customer_id,
        CustomerLedger.BalanceType.STORE_CREDIT,
        CustomerLedger.EntryType.RETURN_CREDIT,
        amount,
        sale_id=sale_id,
        sale_return_id=sale_return_id,
        note=RETURN_NOTE,
    )


def points_for_return(
    who: Who,
    customer_id: UUID,
    sale_id: UUID,
    sale_return_id: UUID,
    *,
    earned_back: int,
    redeemed_back: int,
) -> None:
    """A return takes back the points earned on what came back and gives back the points used
    on it (D-050), as `earn` and `redeem` entries of the opposite sign. The balance may go below
    zero when the earned points were already spent, as with a void (D-093)."""
    for entry_type, delta in (
        (LoyaltyTransaction.EntryType.EARN, -earned_back),
        (LoyaltyTransaction.EntryType.REDEEM, redeemed_back),
    ):
        if delta:
            post_points(
                who,
                customer_id,
                entry_type,
                delta,
                sale_id=sale_id,
                sale_return_id=sale_return_id,
                note=RETURN_NOTE,
                allow_negative=True,
            )


def failed_payment_due(who: Who, customer_id: UUID, sale_id: UUID, amount: Decimal) -> None:
    """A card or MFS payment found bad after the sale becomes the customer's due (D-042)."""
    post_balance(
        who,
        customer_id,
        CustomerLedger.BalanceType.DUE,
        CustomerLedger.EntryType.FAILED_PAYMENT,
        amount,
        sale_id=sale_id,
    )


# ---- Due collections (FR-P-05, D-038) ---------------------------------------------------------


def _payment_method(method_id: UUID) -> Any:
    """The payment method row, read through the due collection's foreign key: the table belongs
    to `sales`, a higher layer this app may not import (D-034)."""
    method_model: Any = DueCollection._meta.get_field("payment_method").related_model
    return method_model.objects.filter(id=method_id, is_active=True).first()


def _due_after(collection_id: UUID) -> Decimal:
    entry = CustomerLedger.objects.filter(due_collection_id=collection_id).first()
    return entry.balance_after if entry else ZERO


def collect_due(
    who: Who,
    *,
    shift_id: UUID,
    customer_id: UUID,
    payment_method_id: UUID,
    amount: Decimal,
    transaction_ref: str,
    client_request_id: str,
) -> tuple[DueCollection, Decimal, bool]:
    """`due_collections.create`: a customer pays off part or all of their due at the counter, on
    the cashier's open shift (D-038). Repeating `client_request_id` returns the first collection
    (D-032). Returns (collection, due balance after it, created)."""
    existing = DueCollection.objects.filter(client_request_id=client_request_id).first()
    if existing is not None:
        return existing, _due_after(existing.id), False
    if who.branch_id is None:
        raise InvalidInput("branch_id", "Choose a branch first.")
    customer = Customer.objects.select_for_update().filter(id=customer_id).first()
    if customer is None:
        raise InvalidInput("customer_id", "No customer with this id.")
    if amount <= 0:
        raise InvalidInput("amount", "The amount must be more than zero.")
    if amount > customer.due_balance:
        raise InvalidInput("amount", f"The customer owes {customer.due_balance}.")
    method = _payment_method(payment_method_id)
    if method is None:
        raise InvalidInput("payment_method_id", "This payment method is not active.")
    if method.code not in DUE_METHODS:
        raise InvalidInput("payment_method_id", "A due is paid in cash, by card or by MFS.")
    transaction_ref = transaction_ref.strip()
    if method.requires_reference and not transaction_ref:
        raise InvalidInput("transaction_ref", "Enter the transaction ID.")
    try:
        with transaction.atomic():  # the unique key decides a race between two retries
            collection = DueCollection.objects.create(
                shop_id=who.shop_id,
                branch_id=who.branch_id,
                shift_id=shift_id,
                customer=customer,
                payment_method_id=method.id,
                amount=amount,
                transaction_ref=transaction_ref,
                client_request_id=client_request_id,
                received_by_id=who.user_id,
                received_at=timezone.now(),
            )
    except IntegrityError:
        again = DueCollection.objects.filter(client_request_id=client_request_id).first()
        if again is None:
            raise
        return again, _due_after(again.id), False
    entry = post_balance(
        who,
        customer.id,
        CustomerLedger.BalanceType.DUE,
        CustomerLedger.EntryType.DUE_PAYMENT,
        -amount,
        due_collection_id=collection.id,
    )
    _audit(
        who,
        "due_collection.create",
        "customer",
        customer.id,
        {
            "amount": str(amount),
            "method": method.code,
            "due_balance_after": str(entry.balance_after),
        },
    )
    return collection, entry.balance_after, True
