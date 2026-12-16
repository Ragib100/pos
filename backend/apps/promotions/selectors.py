"""Read queries of the promotions app, for other apps and views (B1-11, D-104).

`evaluate_bill` is what `sales` calls to price a bill: the automatic offers active now at the
branch, then the coupon's offer. A promotion that has any coupon is applied only with one of its
coupons; one with none is applied automatically."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from django.db.models import Exists, OuterRef, Q, QuerySet

from apps.accounts.selectors import shop_timezone
from apps.catalog.selectors import customer_group_of, sale_variants, unit_price, variant_categories
from apps.promotions import engine
from apps.promotions.models import Coupon, CouponRedemption, Promotion

REASONS = {
    "NOT_FOUND": "No coupon with this code.",
    "INACTIVE": "This coupon is not active.",
    "NOT_STARTED": "This coupon is not valid yet.",
    "NOT_NOW": "This coupon's offer is not on at this time.",
    "EXPIRED": "This coupon has expired.",
    "USED_UP": "This coupon has been used up.",
    "CUSTOMER_REQUIRED": "Choose the customer first; this coupon is limited per customer.",
    "CUSTOMER_LIMIT": "This customer has used this coupon as often as allowed.",
    "NOT_APPLICABLE": "Nothing on this bill qualifies for this coupon.",
}


class CouponInvalid(Exception):
    """`COUPON_INVALID`: `reason_code` is one of `REASONS`."""

    def __init__(self, reason_code: str) -> None:
        super().__init__(REASONS[reason_code])
        self.reason_code = reason_code


def normalize_code(code: str) -> str:
    return code.strip().upper()


def _has_coupons() -> Exists:
    return Exists(Coupon.objects.filter(promotion_id=OuterRef("pk")))


def promotions_with_flags() -> QuerySet[Promotion]:
    """Promotions with `has_coupons` (True: applied only with a coupon)."""
    return Promotion.objects.annotate(has_coupons=_has_coupons())


def _on_at(promotion: Promotion, at: datetime, tz: object) -> str | None:
    """None if the promotion is on at `at`, otherwise the reason it is not."""
    if promotion.status != "active":
        return "INACTIVE"
    if promotion.starts_at > at:
        return "NOT_STARTED"
    if promotion.ends_at is not None and promotion.ends_at <= at:
        return "EXPIRED"
    if not engine.in_schedule(promotion.schedule, at.astimezone(tz)):  # type: ignore[arg-type]
        return "NOT_NOW"
    return None


def _offer(p: Promotion) -> engine.Offer:
    return engine.Offer(
        id=p.id,
        name=p.name,
        promo_type=p.promo_type,
        scope=p.scope,
        config=p.config,
        priority=p.priority,
        is_stackable=p.is_stackable,
        targets=tuple(
            engine.Target(t.variant_id, t.category_id, t.branch_id) for t in p.targets.all()
        ),
    )


def _runs_at(branch_id: UUID, p: Promotion) -> bool:
    """A promotion whose targets all name other branches does not run here."""
    branches = {t.branch_id for t in p.targets.all()}
    return not branches or None in branches or branch_id in branches


def automatic_promotions(shop_id: UUID, branch_id: UUID, at: datetime) -> list[Promotion]:
    """Automatic promotions on at `at` at this branch, in the order they apply (D-052)."""
    tz = shop_timezone(shop_id)
    rows = (
        Promotion.objects.filter(~_has_coupons(), status="active", starts_at__lte=at)
        .filter(Q(ends_at__isnull=True) | Q(ends_at__gt=at))
        .prefetch_related("targets")
        .order_by("priority", "created_at", "id")
    )
    return [p for p in rows if _on_at(p, at, tz) is None and _runs_at(branch_id, p)]


@dataclass(frozen=True)
class BillLine:
    variant_id: UUID
    gross: Decimal  # price x quantity, to the paisa
    base_quantity: Decimal


@dataclass(frozen=True)
class OfferTaken:
    promotion_id: UUID
    name: str
    scope: str  # "bill" offers are recorded once for the sale, the others per line
    amounts: tuple[Decimal, ...]  # per bill line

    @property
    def total(self) -> Decimal:
        return sum(self.amounts, engine.ZERO)


@dataclass(frozen=True)
class Evaluation:
    line_discounts: tuple[Decimal, ...]
    taken: tuple[OfferTaken, ...]
    coupon_id: UUID | None = None
    coupon_code: str = ""
    coupon_discount: Decimal = engine.ZERO


def usable_coupon(code: str, customer_id: UUID | None, at: datetime, shop_id: UUID) -> Coupon:
    """The coupon with this code if it may be used now by this customer, else `CouponInvalid`.
    Whether the bill qualifies is checked by `evaluate_bill`."""
    coupon = (
        Coupon.objects.select_related("promotion")
        .prefetch_related("promotion__targets")
        .filter(code=normalize_code(code))
        .first()
    )
    if coupon is None:
        raise CouponInvalid("NOT_FOUND")
    check_coupon(coupon, customer_id, at, shop_id)
    return coupon


def check_coupon(coupon: Coupon, customer_id: UUID | None, at: datetime, shop_id: UUID) -> None:
    """Status, dates and limits of a coupon and its promotion (`CouponInvalid`)."""
    if coupon.status != "active":
        raise CouponInvalid("INACTIVE")
    if coupon.valid_from is not None and coupon.valid_from > at:
        raise CouponInvalid("NOT_STARTED")
    if coupon.expires_at is not None and coupon.expires_at <= at:
        raise CouponInvalid("EXPIRED")
    reason = _on_at(coupon.promotion, at, shop_timezone(shop_id))
    if reason is not None:
        raise CouponInvalid(reason)
    check_limits(coupon, customer_id)


def check_limits(coupon: Coupon, customer_id: UUID | None) -> None:
    """A coupon's usage limits (`CouponInvalid`)."""
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise CouponInvalid("USED_UP")
    if coupon.per_customer_limit is not None:
        if customer_id is None:
            raise CouponInvalid("CUSTOMER_REQUIRED")
        used = CouponRedemption.objects.filter(coupon=coupon, customer_id=customer_id).count()
        if used >= coupon.per_customer_limit:
            raise CouponInvalid("CUSTOMER_LIMIT")


def evaluate_bill(
    shop_id: UUID,
    branch_id: UUID,
    lines: Sequence[BillLine],
    *,
    at: datetime,
    coupon_code: str = "",
    customer_id: UUID | None = None,
) -> Evaluation:
    """What the offers take off each line (D-052 steps 1 and 2). A coupon that takes nothing off
    this bill is refused with `NOT_APPLICABLE`."""
    coupon = usable_coupon(coupon_code, customer_id, at, shop_id) if coupon_code else None
    categories = variant_categories({line.variant_id for line in lines})
    bill = [
        engine.Line(
            line.variant_id,
            line.gross,
            line.base_quantity,
            categories.get(line.variant_id, frozenset()),
        )
        for line in lines
    ]
    automatic = [_offer(p) for p in automatic_promotions(shop_id, branch_id, at)]
    outcome = engine.evaluate(
        bill, automatic, branch_id, _offer(coupon.promotion) if coupon else None
    )
    if coupon is not None and outcome.coupon is None:
        raise CouponInvalid("NOT_APPLICABLE")
    return Evaluation(
        line_discounts=outcome.line_discounts,
        taken=tuple(
            OfferTaken(a.offer.id, a.offer.name, a.offer.scope, a.amounts) for a in outcome.applied
        ),
        coupon_id=coupon.id if coupon else None,
        coupon_code=coupon.code if coupon else "",
        coupon_discount=outcome.coupon.total if outcome.coupon else engine.ZERO,
    )


def promotion_names(promotion_ids: Iterable[UUID]) -> dict[UUID, str]:
    """For `sales` (B1-11): the names of these promotions."""
    return dict(Promotion.objects.filter(id__in=set(promotion_ids)).values_list("id", "name"))


def coupon_codes(coupon_ids: Iterable[UUID]) -> dict[UUID, str]:
    """For `sales` (B1-11): the codes of these coupons."""
    return dict(Coupon.objects.filter(id__in=set(coupon_ids)).values_list("id", "code"))


def coupon_promotions(coupon_ids: Iterable[UUID]) -> dict[UUID, tuple[str, UUID]]:
    """For `reports` (B2-11): the code and the promotion of each of these coupons."""
    return {
        cid: (code, pid)
        for cid, code, pid in Coupon.objects.filter(id__in=set(coupon_ids)).values_list(
            "id", "code", "promotion_id"
        )
    }


@dataclass(frozen=True)
class PromotionSummary:
    """What a promotion report says about each offer (B2-11)."""

    id: UUID
    name: str
    promo_type: str
    scope: str
    is_automatic: bool  # False: applied only with one of its coupons
    status: str
    starts_at: datetime
    ends_at: datetime | None


def promotion_summaries(promotion_ids: Iterable[UUID]) -> dict[UUID, PromotionSummary]:
    """For `reports` (B2-11): these promotions as a report shows them."""
    return {
        p.id: PromotionSummary(
            p.id,
            p.name,
            p.promo_type,
            p.scope,
            not p.has_coupons,  # type: ignore[attr-defined]
            p.status,
            p.starts_at,
            p.ends_at,
        )
        for p in promotions_with_flags().filter(id__in=set(promotion_ids))
    }


class LineError(ValueError):
    """A sale line `coupons.validate` cannot price. `field` names it."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


QTY_STEP = Decimal("0.001")


def _check_quantity(index: int, quantity: Decimal, allows_decimal: bool) -> None:
    """The same quantity rules as a sale line (B2-11): `coupons.validate` must not estimate a
    line the sale would refuse."""
    where = f"lines[{index}].quantity"
    if quantity <= 0:
        raise LineError(where, "The quantity must be more than zero.")
    if quantity != quantity.quantize(QTY_STEP):
        raise LineError(where, "Use at most three decimals.")
    if not allows_decimal and quantity != quantity.to_integral_value():
        raise LineError(where, "This unit is sold in whole numbers.")


@dataclass(frozen=True)
class SaleLine:
    variant_id: UUID
    unit_id: UUID
    quantity: Decimal


def estimate_coupon(
    shop_id: UUID,
    branch_id: UUID,
    code: str,
    *,
    at: datetime,
    customer_id: UUID | None = None,
    lines: Sequence[SaleLine] = (),
) -> tuple[Coupon, Decimal | None]:
    """`coupons.validate`: the coupon, and what it would take off these lines at shelf prices
    after the automatic offers (None without lines). Manual discounts come after the coupon
    (D-052), so they do not change this."""
    coupon = usable_coupon(code, customer_id, at, shop_id)
    if not lines:
        return coupon, None
    group = customer_group_of(customer_id) if customer_id else None
    variants = sale_variants([line.variant_id for line in lines], branch_id, group)
    bill: list[BillLine] = []
    for i, line in enumerate(lines):
        variant = variants.get(line.variant_id)
        if variant is None or not variant.sellable:
            raise LineError(f"lines[{i}].variant_id", "This item is not for sale here.")
        unit = variant.units.get(line.unit_id)
        if unit is None:
            raise LineError(f"lines[{i}].unit_id", "This item is not sold in this unit.")
        _check_quantity(i, line.quantity, unit.allows_decimal)
        price = unit_price(variant.price, unit.factor_to_base, unit.pack_price)
        bill.append(
            BillLine(
                variant.id, engine.money(price * line.quantity), line.quantity * unit.factor_to_base
            )
        )
    found = evaluate_bill(
        shop_id, branch_id, bill, at=at, coupon_code=coupon.code, customer_id=customer_id
    )
    return coupon, found.coupon_discount
