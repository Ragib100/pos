"""Bill arithmetic (D-026, D-037, D-047, D-052, D-060, D-090). Pure functions, no database: the
services gather prices and tax rates, and these turn them into line and bill amounts.

Per line: amount = price x quantity (to the paisa), less what the promotions and the coupon took
off (worked out by `promotions`, D-052 steps 1 and 2), then the line discount and the line's share
of the bill discount. Then supplementary duty, then VAT on amount plus SD (VAT-exclusive), or VAT
extracted first and then SD (VAT-inclusive). Every line keeps its VAT to two decimals; the bill's
VAT is rounded once, half up to a whole taka, by `round_bill_vat`. Nothing else is rounded.
"""

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")
TAKA = Decimal("1")
ZERO = Decimal("0.00")
HUNDRED = Decimal("100")


def money(value: Decimal) -> Decimal:
    """To the paisa, half up."""
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def round_bill_vat(total: Decimal) -> Decimal:
    """The one VAT rounding (D-026): a bill's VAT total, half up to a whole taka. A fraction
    below 0.5 rounds down, otherwise up. Returns and voids reuse the recorded VAT and never call
    this again."""
    return total.quantize(TAKA, rounding=ROUND_HALF_UP).quantize(CENT)


@dataclass(frozen=True)
class Discount:
    kind: str  # "percent" or "amount"
    value: Decimal


@dataclass(frozen=True)
class Tax:
    tax_type: str
    rate_percent: Decimal
    sd_percent: Decimal
    is_inclusive: bool


@dataclass(frozen=True)
class LineIn:
    unit_price: Decimal  # per unit sold, not rounded (a pack can be base price x factor)
    quantity: Decimal
    tax: Tax
    discount: Discount | None = None
    promotion_discount: Decimal = Decimal("0.00")  # offers and coupon, before manual discounts


@dataclass(frozen=True)
class LineOut:
    gross: Decimal  # price x quantity, to the paisa
    promotion_discount: Decimal  # offers and coupon (D-052 steps 1 and 2)
    manual_discount: Decimal  # the line's own discount
    bill_discount_share: Decimal
    discount_amount: Decimal  # all three together
    net: Decimal  # what the customer is charged for the line before VAT-exclusive taxes
    taxable: Decimal  # the amount without VAT and SD (service charge base)
    sd_amount: Decimal
    tax_amount: Decimal  # VAT, two decimals, not rounded to the taka
    line_total: Decimal  # net, plus SD and VAT when the price excludes them


@dataclass(frozen=True)
class BillOut:
    lines: list[LineOut]
    subtotal: Decimal  # sum of price x quantity, before any discount
    discount_total: Decimal
    sd_total: Decimal
    line_vat: Decimal  # the lines' and the service charge's VAT before rounding
    tax_total: Decimal  # rounded once (D-026)
    service_charge: Decimal
    grand_total: Decimal
    manual_discount_percent: Decimal  # manual discounts against the amount before them (D-052)
    promotion_total: Decimal = Decimal("0.00")
    warnings: list[str] = field(default_factory=list)


class BillError(ValueError):
    """An impossible bill (a discount larger than the amount). `field` names the input."""

    def __init__(self, field_name: str, message: str) -> None:
        super().__init__(message)
        self.field = field_name


def _discount(amount: Decimal, discount: Discount | None, field_name: str) -> Decimal:
    if discount is None or discount.value == 0:
        return ZERO
    if discount.value < 0:
        raise BillError(field_name, "A discount cannot be negative.")
    if discount.kind == "percent":
        if discount.value > HUNDRED:
            raise BillError(field_name, "A percent discount cannot be over 100.")
        return money(amount * discount.value / HUNDRED)
    value = money(discount.value)
    if value > amount:
        raise BillError(field_name, "The discount is larger than the amount.")
    return value


def _spread(total: Decimal, weights: list[Decimal]) -> list[Decimal]:
    """Split `total` over the lines in proportion to `weights` (D-047); the last line with a
    weight takes what rounding leaves, so the shares add up exactly."""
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


def _taxes(net: Decimal, tax: Tax, charge_vat: bool) -> tuple[Decimal, Decimal, Decimal]:
    """(taxable, sd, vat) for one line (D-060). Inclusive: VAT extracted first, then SD."""
    vat_rate = tax.rate_percent if charge_vat else Decimal("0")
    if tax.is_inclusive:
        vat = money(net * vat_rate / (HUNDRED + vat_rate))
        rest = net - vat
        sd = money(rest * tax.sd_percent / (HUNDRED + tax.sd_percent))
        return rest - sd, sd, vat
    sd = money(net * tax.sd_percent / HUNDRED)
    vat = money((net + sd) * vat_rate / HUNDRED)
    return net, sd, vat


def compute(
    lines: list[LineIn],
    *,
    bill_discount: Discount | None = None,
    charge_vat: bool = True,
    service_charge_percent: Decimal = Decimal("0"),
    service_vat_percent: Decimal = Decimal("0"),
) -> BillOut:
    """Work out a bill. `charge_vat` is False for turnover-tax and exempt shops (D-060)."""
    gross = [money(line.unit_price * line.quantity) for line in lines]
    promo = [line.promotion_discount for line in lines]
    for i, (g, p) in enumerate(zip(gross, promo, strict=True)):
        if p < 0 or p > g:
            raise BillError(f"lines[{i}]", "An offer cannot take more than the line's amount.")
    offered = [g - p for g, p in zip(gross, promo, strict=True)]
    manual = [
        _discount(g, line.discount, f"lines[{i}].discount")
        for i, (g, line) in enumerate(zip(offered, lines, strict=True))
    ]
    after = [g - m for g, m in zip(offered, manual, strict=True)]
    bill_off = _discount(sum(after, ZERO), bill_discount, "bill_discount")
    shares = _spread(bill_off, after)

    out: list[LineOut] = []
    exclusive_vat = ZERO
    for i, line in enumerate(lines):
        net = after[i] - shares[i]
        taxable, sd, vat = _taxes(net, line.tax, charge_vat)
        total = net if line.tax.is_inclusive else net + sd + vat
        if not line.tax.is_inclusive:
            exclusive_vat += vat
        out.append(
            LineOut(
                gross=gross[i],
                promotion_discount=promo[i],
                manual_discount=manual[i],
                bill_discount_share=shares[i],
                discount_amount=promo[i] + manual[i] + shares[i],
                net=net,
                taxable=taxable,
                sd_amount=sd,
                tax_amount=vat,
                line_total=total,
            )
        )

    taxable_total = sum((line.taxable for line in out), ZERO)
    service = money(taxable_total * service_charge_percent / HUNDRED)
    service_vat = money(service * service_vat_percent / HUNDRED) if charge_vat else ZERO
    exclusive_vat += service_vat
    line_vat = sum((line.tax_amount for line in out), ZERO) + service_vat
    tax_total = round_bill_vat(line_vat)
    # Where the rounding difference lands (D-090): on the customer's bill when any VAT is added
    # on top of prices; when every price already includes VAT, the customer pays the shelf price
    # and the difference stays in the shop's revenue.
    difference = tax_total - line_vat if exclusive_vat > 0 else ZERO
    grand = sum((line.line_total for line in out), ZERO) + service + service_vat + difference

    subtotal = sum(gross, ZERO)
    promo_total = sum(promo, ZERO)
    manual_total = sum(manual, ZERO) + bill_off
    left = subtotal - promo_total  # D-052: the limit is checked against what offers left
    percent = (manual_total * HUNDRED / left) if left > 0 else Decimal("0")
    return BillOut(
        lines=out,
        subtotal=subtotal,
        discount_total=promo_total + manual_total,
        sd_total=sum((line.sd_amount for line in out), ZERO),
        line_vat=line_vat,
        tax_total=tax_total,
        service_charge=service,
        grand_total=grand,
        manual_discount_percent=percent,
        promotion_total=promo_total,
    )
