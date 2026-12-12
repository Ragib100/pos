"""Write operations of the customers app (API.md 4.11; FR-C; D-039, D-050, D-054, D-093).
Every function runs in the caller's transaction with the shop in the context.

Balances change only through `post_balance`, `post_points` and the gift card functions: each
locks the row, writes the ledger entry with its `balance_after` and updates the cached balance in
the same transaction (rule 5)."""

import secrets
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_FLOOR, Decimal
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Sum

from apps.accounts.selectors import module_enabled, shop_setting, shop_today
from apps.audit.services import record
from apps.customers.models import (
    Customer,
    CustomerLedger,
    GiftCard,
    GiftCardTransaction,
    LoyaltyTransaction,
)

ZERO = Decimal("0.00")
DELETED_NAME = "Deleted customer"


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
    note: str = "",
    allow_negative: bool = False,
) -> LoyaltyTransaction:
    """Change a customer's points with a ledger row. The balance may go below zero only for a
    reversal (a void after the points were spent)."""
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


def _card_txn(who: Who, card: GiftCard, kind: str, delta: Decimal, sale_id: UUID | None) -> None:
    GiftCardTransaction.objects.create(
        shop_id=card.shop_id,
        gift_card=card,
        sale_id=sale_id,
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


def refund_gift_card(who: Who, card_id: UUID, amount: Decimal, sale_id: UUID) -> GiftCard:
    """Put money back on a card (a void or a return of a sale it paid for)."""
    card = GiftCard.objects.select_for_update().get(id=card_id)
    if amount <= 0 or card.balance + amount > card.initial_value:
        raise InvalidInput("amount", "More than the card ever held.")
    card.balance += amount
    if card.status == GiftCard.Status.USED:
        card.status = GiftCard.Status.ACTIVE
    card.save()
    _card_txn(who, card, GiftCardTransaction.EntryType.REFUND, amount, sale_id)
    return card
