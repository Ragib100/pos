"""Write operations of the promotions app (API.md 4.14, B1-11, D-104). Other apps call these,
never its models directly. Every function runs in the request transaction with the shop in the
context."""

import re
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from django.db.models import F
from django.utils import timezone

from apps.accounts.selectors import existing_branch_ids
from apps.audit.services import record
from apps.catalog.selectors import existing_category_ids, existing_variant_ids
from apps.promotions import engine
from apps.promotions.models import Coupon, CouponRedemption, Promotion, PromotionTarget
from apps.promotions.selectors import CouponInvalid, check_limits, normalize_code

__all__ = ["CouponInvalid", "Conflict", "InvalidInput", "Who"]

CODE_PATTERN = re.compile(r"^[A-Z0-9_-]{3,50}$")
PROMOTION_FIELDS = (
    "name",
    "promo_type",
    "scope",
    "config",
    "starts_at",
    "ends_at",
    "schedule",
    "priority",
    "is_stackable",
    "status",
)


class InvalidInput(Exception):
    """A business validation problem (`VALIDATION_ERROR`); `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


class Conflict(Exception):
    """`CONFLICT`: the change does not fit what has already happened."""


@dataclass(frozen=True)
class Who:
    user_id: UUID
    shop_id: UUID
    branch_id: UUID | None = None
    ip_address: str = ""


def _audit(who: Who, action: str, entity: str, entity_id: UUID, new: Any) -> None:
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


# ---- Promotions ---------------------------------------------------------------------------------


def _targets(scope: str, rows: list[dict[str, Any]]) -> list[engine.Target]:
    """Check a promotion's targets against its scope (D-104) and the shop's data."""
    out: list[engine.Target] = []
    for i, row in enumerate(rows):
        where = f"targets[{i}]"
        variant, category = row.get("variant_id"), row.get("category_id")
        if scope == "item" and (variant is None or category is not None):
            raise InvalidInput(where, "An item offer's targets name a variant_id.")
        if scope == "category" and (category is None or variant is not None):
            raise InvalidInput(where, "A category offer's targets name a category_id.")
        if scope == "bill" and (variant is not None or category is not None):
            raise InvalidInput(where, "A whole-bill offer's targets name only a branch_id.")
        if scope == "bill" and row.get("branch_id") is None:
            raise InvalidInput(f"{where}.branch_id", "Name the branch.")
        target = engine.Target(variant, category, row.get("branch_id"))
        if target not in out:
            out.append(target)
    if scope != "bill" and not out:
        raise InvalidInput("targets", "Choose the items or categories this offer is for.")
    missing = [
        ("variant_id", {t.variant_id for t in out if t.variant_id} - _found(out, "variant_id")),
        ("category_id", {t.category_id for t in out if t.category_id} - _found(out, "category_id")),
        ("branch_id", {t.branch_id for t in out if t.branch_id} - _found(out, "branch_id")),
    ]
    for name, ids in missing:
        if ids:
            raise InvalidInput("targets", f"Unknown {name}: {', '.join(sorted(map(str, ids)))}.")
    return out


def _found(targets: list[engine.Target], kind: str) -> set[UUID]:
    ids = {getattr(t, kind) for t in targets if getattr(t, kind) is not None}
    if not ids:
        return set()
    if kind == "variant_id":
        return existing_variant_ids(ids)
    if kind == "category_id":
        return existing_category_ids(ids)
    return existing_branch_ids(ids)


def _check_promotion(values: dict[str, Any]) -> None:
    try:
        values["config"] = engine.check_config(
            values["promo_type"], values["scope"], values["config"]
        )
        values["schedule"] = engine.check_schedule(values.get("schedule"))
    except engine.ConfigError as exc:
        raise InvalidInput(exc.field, str(exc)) from None
    ends = values.get("ends_at")
    if ends is not None and ends <= values["starts_at"]:
        raise InvalidInput("ends_at", "Must be after starts_at.")


def _target_rows(p: Promotion) -> list[dict[str, Any]]:
    return [
        {"variant_id": t.variant_id, "category_id": t.category_id, "branch_id": t.branch_id}
        for t in p.targets.all()
    ]


def _snapshot(p: Promotion, targets: list[engine.Target]) -> dict[str, Any]:
    data = {key: getattr(p, key) for key in PROMOTION_FIELDS}
    for key in ("starts_at", "ends_at"):
        data[key] = None if data[key] is None else data[key].isoformat()
    data["targets"] = [
        {k: (None if v is None else str(v)) for k, v in vars(t).items()} for t in targets
    ]
    return data


def save_promotion(who: Who, promotion: Promotion | None, fields: dict[str, Any]) -> Promotion:
    """`promotions.create` / `update`. Targets are replaced when given; changing the scope checks
    the targets again."""
    creating = promotion is None
    promotion = promotion or Promotion(shop_id=who.shop_id)
    values = {key: getattr(promotion, key, None) for key in PROMOTION_FIELDS}
    if creating:
        values.update(
            config={}, schedule=None, ends_at=None, priority=0, is_stackable=False, status="active"
        )
    values.update({k: v for k, v in fields.items() if k in PROMOTION_FIELDS})
    _check_promotion(values)
    rows = fields["targets"] if "targets" in fields else _target_rows(promotion)
    targets = _targets(str(values["scope"]), rows)
    for key, value in values.items():
        setattr(promotion, key, value)
    promotion.save()
    if creating or "targets" in fields or "scope" in fields:
        PromotionTarget.objects.filter(promotion=promotion).delete()
        PromotionTarget.objects.bulk_create(
            PromotionTarget(
                shop_id=who.shop_id,
                promotion=promotion,
                variant_id=t.variant_id,
                category_id=t.category_id,
                branch_id=t.branch_id,
            )
            for t in targets
        )
    action = "promotion.create" if creating else "promotion.update"
    _audit(who, action, "promotion", promotion.id, _snapshot(promotion, targets))
    return promotion


def deactivate_promotion(who: Who, promotion: Promotion) -> None:
    """`promotions.delete`: offers are kept for history; a deactivated one stops applying."""
    if promotion.status != "inactive":
        promotion.status = "inactive"
        promotion.save(update_fields=["status", "updated_at"])
        _audit(who, "promotion.deactivate", "promotion", promotion.id, {"status": "inactive"})


# ---- Coupons ------------------------------------------------------------------------------------

COUPON_FIELDS = (
    "promotion_id",
    "code",
    "usage_limit",
    "per_customer_limit",
    "valid_from",
    "expires_at",
    "status",
)


def save_coupon(who: Who, coupon: Coupon | None, fields: dict[str, Any]) -> Coupon:
    """`coupons.create` / `update`. The code and the promotion of a used coupon stay as they
    are, so its redemptions keep their meaning."""
    creating = coupon is None
    coupon = coupon or Coupon(shop_id=who.shop_id)
    if "code" in fields:
        fields = {**fields, "code": normalize_code(fields["code"])}
        if not CODE_PATTERN.match(fields["code"]):
            raise InvalidInput("code", "Use 3 to 50 letters, digits, - or _.")
        if Coupon.objects.filter(code=fields["code"]).exclude(id=coupon.id).exists():
            raise InvalidInput("code", "Another coupon has this code.")
    if (
        "promotion_id" in fields
        and not Promotion.objects.filter(id=fields["promotion_id"]).exists()
    ):
        raise InvalidInput("promotion_id", "No promotion with this id.")
    if not creating and coupon.used_count > 0:
        for key in ("code", "promotion_id"):
            if key in fields and fields[key] != getattr(coupon, key):
                raise Conflict(f"This coupon has been used; its {key} cannot change.")
    for key in COUPON_FIELDS:
        if key in fields:
            setattr(coupon, key, fields[key])
    if (
        coupon.valid_from is not None
        and coupon.expires_at is not None
        and coupon.expires_at <= coupon.valid_from
    ):
        raise InvalidInput("expires_at", "Must be after valid_from.")
    coupon.save()
    data = {key: getattr(coupon, key) for key in COUPON_FIELDS}
    data = {
        k: (v.isoformat() if isinstance(v, datetime) else (str(v) if isinstance(v, UUID) else v))
        for k, v in data.items()
    }
    _audit(who, "coupon.create" if creating else "coupon.update", "coupon", coupon.id, data)
    return coupon


def deactivate_coupon(who: Who, coupon: Coupon) -> None:
    """`coupons.delete`: a deactivated coupon is refused; its redemptions stay."""
    if coupon.status != "inactive":
        coupon.status = "inactive"
        coupon.save(update_fields=["status", "updated_at"])
        _audit(who, "coupon.deactivate", "coupon", coupon.id, {"status": "inactive"})


def redeem(
    shop_id: UUID, coupon_id: UUID, sale_id: UUID, customer_id: UUID | None
) -> CouponRedemption:
    """For `sales` (B1-11): record a coupon's use as its sale completes. The coupon row is locked
    first, so its limits hold when sales race (M11). A held bill keeps the discount it was held
    with (D-090), so only the limits are checked again."""
    coupon = Coupon.objects.select_for_update(no_key=True).get(id=coupon_id)
    now = timezone.now()
    check_limits(coupon, customer_id)
    Coupon.objects.filter(id=coupon.id).update(used_count=F("used_count") + 1, updated_at=now)
    return CouponRedemption.objects.create(
        shop_id=shop_id, coupon=coupon, sale_id=sale_id, customer_id=customer_id, redeemed_at=now
    )
