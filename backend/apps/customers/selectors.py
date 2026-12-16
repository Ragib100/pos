"""Read queries of the customers app, for other apps and views."""

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Q, QuerySet, Sum

from apps.customers.models import (
    Customer,
    CustomerLedger,
    DueCollection,
    GiftCard,
    GiftCardTransaction,
    LoyaltyTransaction,
)

ZERO = Decimal("0.00")


def customer_group_id(customer_id: UUID) -> UUID | None:
    """The customer's group, for prices (settings.VARIANT_LOOKUP_CUSTOMER_GROUP, D-087)."""
    return (
        Customer.objects.filter(id=customer_id).values_list("customer_group_id", flat=True).first()
    )


@dataclass(frozen=True)
class SaleCustomer:
    id: UUID
    name: str
    group_id: UUID | None
    credit_limit: Decimal
    due_balance: Decimal


def sale_customer(customer_id: UUID) -> SaleCustomer | None:
    """An active customer a sale may name, or None."""
    c = Customer.objects.filter(id=customer_id, status=Customer.Status.ACTIVE).first()
    if c is None:
        return None
    return SaleCustomer(c.id, c.name, c.customer_group_id, c.credit_limit, c.due_balance)


def customer_names(customer_ids: list[UUID]) -> dict[UUID, str]:
    return dict(Customer.objects.filter(id__in=customer_ids).values_list("id", "name"))


def search(rows: QuerySet[Customer], q: str) -> QuerySet[Customer]:
    """Name, phone or email contains `q` (phone digits match without separators)."""
    q = q.strip()
    digits = "".join(c for c in q if c.isdigit())
    match = Q(name__icontains=q) | Q(email__icontains=q)
    if digits:
        match |= Q(phone__contains=digits)
    return rows.filter(match)


def ledger_mismatches() -> list[UUID]:
    """Customers whose cached due, store credit or points differ from their ledgers (M8 exit
    criterion: a balance equals the sum of its ledger). Empty when all agree."""
    due = dict(
        CustomerLedger.objects.filter(balance_type=CustomerLedger.BalanceType.DUE)
        .values("customer_id")
        .annotate(s=Sum("amount"))
        .values_list("customer_id", "s")
    )
    credit = dict(
        CustomerLedger.objects.filter(balance_type=CustomerLedger.BalanceType.STORE_CREDIT)
        .values("customer_id")
        .annotate(s=Sum("amount"))
        .values_list("customer_id", "s")
    )
    points = dict(
        LoyaltyTransaction.objects.values("customer_id")
        .annotate(s=Sum("points_delta"))
        .values_list("customer_id", "s")
    )
    wrong = []
    for c in Customer.objects.only("id", "due_balance", "store_credit_balance", "loyalty_points"):
        if (
            c.due_balance != due.get(c.id, ZERO)
            or c.store_credit_balance != credit.get(c.id, ZERO)
            or c.loyalty_points != points.get(c.id, 0)
        ):
            wrong.append(c.id)
    return wrong


@dataclass(frozen=True)
class Due:
    customer: Customer
    due_balance: Decimal
    oldest_due_date: date | None
    days_overdue: int


def oldest_unpaid(entries: list[tuple[Decimal, date]], balance: Decimal) -> date | None:
    """The day of the oldest due still unpaid, paying the oldest dues first: walk the increases
    newest first until they cover the balance. `entries` are (increase, day), oldest first."""
    left = balance
    for amount, day in reversed(entries):
        left -= amount
        if left <= 0:
            return day
    return entries[0][1] if entries else None


def dues(today: date, tz: Any, overdue_days: int = 0, min_amount: Decimal = ZERO) -> list[Due]:
    """`customers.dues` (FR-C-05): customers who owe, with their oldest unpaid due, oldest
    first. `tz` is the shop's time zone, for the day of each entry."""
    owing = list(Customer.objects.filter(due_balance__gt=0, due_balance__gte=min_amount))
    increases: dict[UUID, list[tuple[Decimal, date]]] = {}
    rows = (
        CustomerLedger.objects.filter(
            customer_id__in=[c.id for c in owing],
            balance_type=CustomerLedger.BalanceType.DUE,
            amount__gt=0,
        )
        .order_by("created_at", "id")
        .values_list("customer_id", "amount", "created_at")
    )
    for customer_id, amount, created_at in rows:
        increases.setdefault(customer_id, []).append((amount, created_at.astimezone(tz).date()))
    out = []
    for c in owing:
        oldest = oldest_unpaid(increases.get(c.id, []), c.due_balance)
        days = (today - oldest).days if oldest else 0
        if days >= overdue_days:
            out.append(Due(c, c.due_balance, oldest, days))
    out.sort(key=lambda d: (-d.days_overdue, d.customer.name))
    return out


def shift_totals(shift_id: UUID) -> dict[str, Any]:
    """The due collections of a shift (settings.SHIFT_TOTALS_STEPS, D-038): all of them, and
    the cash part for the expected cash."""
    rows = DueCollection.objects.filter(shift_id=shift_id)
    total = rows.aggregate(s=Sum("amount"))["s"] or ZERO
    cash = rows.filter(payment_method__code="cash").aggregate(s=Sum("amount"))["s"] or ZERO
    return {"due_collections": total, "cash_due_collections": cash}


def gift_card_by_code(code: str) -> GiftCard | None:
    return GiftCard.objects.filter(code=code.strip().upper()).first()


def customer_exists(customer_id: UUID) -> bool:
    return Customer.objects.filter(id=customer_id).exists()


@dataclass(frozen=True)
class SaleTakes:
    """What a sale itself took from or gave a customer, before any return (B1-09, D-103): the
    points it earned and the points it redeemed, and what it took from each gift card."""

    points_earned: int
    points_redeemed: int
    gift_cards: dict[UUID, Decimal]


def sale_takes(sale_id: UUID) -> SaleTakes:
    own = Q(sale_id=sale_id, sale_return__isnull=True)
    points = {
        row["entry_type"]: row["total"] or 0
        for row in LoyaltyTransaction.objects.filter(own)
        .values("entry_type")
        .annotate(total=Sum("points_delta"))
    }
    cards = {
        row["gift_card_id"]: -row["total"]
        for row in GiftCardTransaction.objects.filter(
            own, entry_type=GiftCardTransaction.EntryType.REDEEM
        )
        .values("gift_card_id")
        .annotate(total=Sum("amount_delta"))
        .order_by("gift_card_id")
        if row["total"]
    }
    return SaleTakes(
        points_earned=int(points.get(LoyaltyTransaction.EntryType.EARN, 0)),
        points_redeemed=-int(points.get(LoyaltyTransaction.EntryType.REDEEM, 0)),
        gift_cards=cards,
    )


def dues_as_of(end: datetime, tz: Any) -> list[dict[str, Any]]:
    """For `reports.dues` (FR-RP-03, D-106): customers who owed something just before `end`, from
    the due ledger (the balance after their last entry before `end`), with the day of the oldest
    unpaid due as `dues` finds it. Largest first."""
    balance: dict[UUID, Decimal] = {}
    increases: dict[UUID, list[tuple[Decimal, date]]] = {}
    rows = (
        CustomerLedger.objects.filter(
            balance_type=CustomerLedger.BalanceType.DUE, created_at__lt=end
        )
        .order_by("created_at", "id")
        .values_list("customer_id", "amount", "balance_after", "created_at")
    )
    for customer_id, amount, after, created_at in rows:
        balance[customer_id] = after
        if amount > 0:
            increases.setdefault(customer_id, []).append((amount, created_at.astimezone(tz).date()))
    names = customer_names([k for k, v in balance.items() if v > 0])
    out: list[dict[str, Any]] = [
        {
            "id": k,
            "name": names.get(k, ""),
            "balance": v,
            "oldest_date": oldest_unpaid(increases.get(k, []), v),
        }
        for k, v in balance.items()
        if v > 0
    ]
    out.sort(key=lambda r: (-r["balance"], r["name"]))
    return out
