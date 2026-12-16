"""The promotion engine (B1-11, D-052, D-104). Pure functions, no database: the selectors gather
the bill's lines and the offers, and `evaluate` works out what each offer takes off each line.

Order (D-052): the automatic offers by `priority` (lower first), then the coupon's offer. Each
offer works on what earlier offers left of a line. A line that took a non-stackable offer takes no
more offers, and a non-stackable offer skips lines that already took one. Manual discounts come
after all of this, in `sales.bill`.

Offer types (`config` keys are decimal strings or whole numbers):
- `percent` (`percent`): that percent of each matched line.
- `fixed` (`amount`): for `item` and `category`, that amount off each base unit of a matched
  line; for `bill`, that amount once, spread over the lines in proportion to their amounts.
- `bogo` (`buy_qty`, `free_qty`; `item` and `category` only): the matched lines' whole base
  units are pooled; for every `buy_qty + free_qty` units, `free_qty` of the cheapest are free.
- `min_purchase` (`min_amount` and one of `percent` or `amount`): when the matched lines come to
  at least `min_amount`, that percent of them, or that amount spread over them.
No offer takes a line below zero.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime, time
from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any
from uuid import UUID

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
HUNDRED = Decimal("100")
MONEY_MAX = Decimal("999999999999.99")
TYPES = ("percent", "fixed", "bogo", "min_purchase")
SCOPES = ("item", "category", "bill")


def money(value: Decimal) -> Decimal:
    """To the paisa, half up."""
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class Target:
    variant_id: UUID | None = None
    category_id: UUID | None = None
    branch_id: UUID | None = None


@dataclass(frozen=True)
class Offer:
    id: UUID
    name: str
    promo_type: str
    scope: str
    config: Mapping[str, Any]
    priority: int = 0
    is_stackable: bool = False
    targets: tuple[Target, ...] = ()


@dataclass(frozen=True)
class Line:
    variant_id: UUID
    gross: Decimal  # price x quantity, to the paisa, before any discount
    base_quantity: Decimal  # quantity in the variant's base unit
    categories: frozenset[UUID] = frozenset()  # its category and the ones above it


@dataclass(frozen=True)
class Applied:
    offer: Offer
    amounts: tuple[Decimal, ...]  # taken off each line of the bill, 0.00 where it did not apply

    @property
    def total(self) -> Decimal:
        return sum(self.amounts, ZERO)


@dataclass(frozen=True)
class Outcome:
    line_discounts: tuple[Decimal, ...]  # all offers together, per line
    applied: tuple[Applied, ...]  # in the order they were applied; the coupon's comes last
    coupon: Applied | None = None
    remaining: tuple[Decimal, ...] = field(default=())


# ---- Checking what is stored ------------------------------------------------------------------


class ConfigError(ValueError):
    """An offer that cannot be stored. `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


def _decimal(config: Mapping[str, Any], key: str, *, upper: Decimal = MONEY_MAX) -> str:
    where = f"config.{key}"
    raw = config.get(key)
    if raw is None or isinstance(raw, bool):
        raise ConfigError(where, "This value is required.")
    try:
        value = Decimal(str(raw))
    except InvalidOperation:
        raise ConfigError(where, "Enter a number.") from None
    if not value.is_finite() or value <= 0:
        raise ConfigError(where, "Must be more than zero.")
    if value > upper:
        raise ConfigError(where, f"Must be at most {upper}.")
    if value != money(value):
        raise ConfigError(where, "Use at most two decimals.")
    return str(money(value))


def _whole(config: Mapping[str, Any], key: str) -> int:
    raw = config.get(key)
    if isinstance(raw, bool) or not isinstance(raw, int) or raw < 1 or raw > 1000:
        raise ConfigError(f"config.{key}", "Enter a whole number from 1 to 1000.")
    return raw


def check_config(promo_type: str, scope: str, config: Mapping[str, Any]) -> dict[str, Any]:
    """The stored form of an offer's `config`, or `ConfigError`."""
    if not isinstance(config, Mapping):
        raise ConfigError("config", "Must be an object.")
    out: dict[str, Any]
    if promo_type == "percent":
        out = {"percent": _decimal(config, "percent", upper=HUNDRED)}
    elif promo_type == "fixed":
        out = {"amount": _decimal(config, "amount")}
    elif promo_type == "bogo":
        if scope == "bill":
            raise ConfigError("scope", "Buy X get Y needs items or categories.")
        out = {"buy_qty": _whole(config, "buy_qty"), "free_qty": _whole(config, "free_qty")}
    elif promo_type == "min_purchase":
        out = {"min_amount": _decimal(config, "min_amount")}
        has_percent, has_amount = "percent" in config, "amount" in config
        if has_percent == has_amount:
            raise ConfigError("config", "Give either percent or amount with min_amount.")
        if has_percent:
            out["percent"] = _decimal(config, "percent", upper=HUNDRED)
        else:
            out["amount"] = _decimal(config, "amount")
    else:
        raise ConfigError("promo_type", "Unknown offer type.")
    extra = set(config) - set(out)
    if extra:
        raise ConfigError("config", f"Not used by this offer: {', '.join(sorted(extra))}.")
    return out


def _clock(raw: Any, where: str) -> time:
    if isinstance(raw, str) and len(raw) == 5:
        try:
            return time.fromisoformat(raw)
        except ValueError:
            pass
    raise ConfigError(where, "Use HH:MM.")


def check_schedule(schedule: Mapping[str, Any] | None) -> dict[str, Any] | None:
    """The stored form of a schedule: `weekdays` (1 = Monday to 7 = Sunday) and/or a daily
    window `from_time`-`to_time` (HH:MM in the shop's time zone; a window past midnight wraps)."""
    if schedule is None:
        return None
    if not isinstance(schedule, Mapping):
        raise ConfigError("schedule", "Must be an object.")
    extra = set(schedule) - {"weekdays", "from_time", "to_time"}
    if extra:
        raise ConfigError("schedule", f"Unknown keys: {', '.join(sorted(extra))}.")
    out: dict[str, Any] = {}
    if "weekdays" in schedule:
        days = schedule["weekdays"]
        if (
            not isinstance(days, list)
            or not days
            or any(isinstance(d, bool) or not isinstance(d, int) or not 1 <= d <= 7 for d in days)
        ):
            raise ConfigError("schedule.weekdays", "List days as 1 (Monday) to 7 (Sunday).")
        out["weekdays"] = sorted(set(days))
    if ("from_time" in schedule) != ("to_time" in schedule):
        raise ConfigError("schedule", "Give both from_time and to_time.")
    if "from_time" in schedule:
        start = _clock(schedule["from_time"], "schedule.from_time")
        end = _clock(schedule["to_time"], "schedule.to_time")
        if start == end:
            raise ConfigError("schedule.to_time", "Must differ from from_time.")
        out["from_time"], out["to_time"] = start.strftime("%H:%M"), end.strftime("%H:%M")
    if not out:
        raise ConfigError("schedule", "Give weekdays, a time window, or no schedule.")
    return out


def in_schedule(schedule: Mapping[str, Any] | None, local: datetime) -> bool:
    """Whether a stored schedule allows this moment (a shop-local time)."""
    if not schedule:
        return True
    if "weekdays" in schedule and local.isoweekday() not in schedule["weekdays"]:
        return False
    if "from_time" in schedule:
        now = local.time().replace(tzinfo=None)
        start = time.fromisoformat(schedule["from_time"])
        end = time.fromisoformat(schedule["to_time"])
        if start < end:
            return start <= now < end
        return now >= start or now < end
    return True


# ---- Working out a bill -----------------------------------------------------------------------


def matches(offer: Offer, line: Line, branch_id: UUID) -> bool:
    """Whether an offer covers a line at this branch."""
    if offer.scope == "bill" and not offer.targets:
        return True
    for t in offer.targets:
        if t.branch_id is not None and t.branch_id != branch_id:
            continue
        if offer.scope == "bill":
            return True
        if offer.scope == "item" and t.variant_id == line.variant_id:
            return True
        if offer.scope == "category" and t.category_id in line.categories:
            return True
    return False


def _spread(total: Decimal, weights: dict[int, Decimal]) -> dict[int, Decimal]:
    """Split `total` over lines in proportion to `weights`; the last line takes what rounding
    leaves, so the shares add up exactly (as `sales.bill`, D-047)."""
    base = sum(weights.values(), ZERO)
    if total <= 0 or base <= 0:
        return {}
    order = sorted(weights)
    out, given = {}, ZERO
    for i in order[:-1]:
        out[i] = money(total * weights[i] / base)
        given += out[i]
    out[order[-1]] = total - given
    return out


def _bogo(
    offer: Offer, idx: list[int], lines: Sequence[Line], rem: list[Decimal]
) -> dict[int, Decimal]:
    buy, free = offer.config["buy_qty"], offer.config["free_qty"]
    units: list[tuple[Decimal, int]] = []  # (value of one base unit now, line)
    for i in idx:
        whole = int(lines[i].base_quantity.to_integral_value(rounding=ROUND_FLOOR))
        if whole > 0:
            units.extend([(rem[i] / lines[i].base_quantity, i)] * whole)
    free_units = (len(units) // (buy + free)) * free
    counts: dict[int, int] = {}
    for _, i in sorted(units)[:free_units]:
        counts[i] = counts.get(i, 0) + 1
    return {i: min(rem[i], money(n * rem[i] / lines[i].base_quantity)) for i, n in counts.items()}


def _amounts(
    offer: Offer, idx: list[int], lines: Sequence[Line], rem: list[Decimal]
) -> dict[int, Decimal]:
    c = offer.config
    if offer.promo_type == "percent":
        rate = Decimal(c["percent"])
        return {i: money(rem[i] * rate / HUNDRED) for i in idx}
    if offer.promo_type == "fixed":
        amount = Decimal(c["amount"])
        if offer.scope == "bill":
            weights = {i: rem[i] for i in idx}
            return _spread(min(amount, sum(weights.values(), ZERO)), weights)
        return {i: min(rem[i], money(amount * lines[i].base_quantity)) for i in idx}
    if offer.promo_type == "bogo":
        return _bogo(offer, idx, lines, rem)
    if offer.promo_type == "min_purchase":
        weights = {i: rem[i] for i in idx}
        base = sum(weights.values(), ZERO)
        if base < Decimal(c["min_amount"]):
            return {}
        if "percent" in c:
            rate = Decimal(c["percent"])
            return {i: money(rem[i] * rate / HUNDRED) for i in idx}
        return _spread(min(Decimal(c["amount"]), base), weights)
    return {}


def evaluate(
    lines: Sequence[Line],
    automatic: Sequence[Offer],
    branch_id: UUID,
    coupon: Offer | None = None,
) -> Outcome:
    """Apply the automatic offers by priority, then the coupon's (D-052, D-104)."""
    rem = [line.gross for line in lines]
    took = [False] * len(lines)
    closed = [False] * len(lines)  # took a non-stackable offer

    def apply(offer: Offer) -> Applied | None:
        idx = [
            i
            for i, line in enumerate(lines)
            if rem[i] > 0
            and not closed[i]
            and (offer.is_stackable or not took[i])
            and matches(offer, line, branch_id)
        ]
        found = {i: a for i, a in _amounts(offer, idx, lines, rem).items() if a > 0}
        if not found:
            return None
        for i, a in found.items():
            rem[i] -= a
            took[i] = True
            closed[i] = closed[i] or not offer.is_stackable
        return Applied(offer, tuple(found.get(i, ZERO) for i in range(len(lines))))

    applied: list[Applied] = []
    for offer in sorted(automatic, key=lambda o: o.priority):
        done = apply(offer)
        if done is not None:
            applied.append(done)
    taken = apply(coupon) if coupon is not None else None
    if taken is not None:
        applied.append(taken)
    totals = tuple(line.gross - r for line, r in zip(lines, rem, strict=True))
    return Outcome(totals, tuple(applied), taken, tuple(rem))
