"""Return arithmetic (D-026, D-050, D-103): refunds are shares of what the sale recorded, so the
returns of a whole line or bill add up to it exactly and nothing is re-rounded."""

from decimal import Decimal

from django.test import SimpleTestCase, tag

from apps.sales.bill import spread
from apps.sales.models import SaleItem
from apps.sales.returns import _points, line_refund

D = Decimal


def item(quantity: str, line_total: str, tax: str, sd: str = "0.00") -> SaleItem:
    return SaleItem(
        quantity=D(quantity), line_total=D(line_total), tax_amount=D(tax), sd_amount=D(sd)
    )


@tag("unit")
class LineRefundTests(SimpleTestCase):
    def test_returns_of_a_line_add_up_to_what_it_recorded(self) -> None:
        sold = item("3", "100.00", "13.04", "1.01")
        parts = [line_refund(sold, D(before), D("1")) for before in ("0", "1", "2")]
        self.assertEqual(
            parts,
            [
                (D("33.33"), D("0.34"), D("4.35")),
                (D("33.34"), D("0.33"), D("4.34")),
                (D("33.33"), D("0.34"), D("4.35")),
            ],
        )
        for i in range(3):
            self.assertEqual(sum(p[i] for p in parts), (D("100.00"), D("1.01"), D("13.04"))[i])

    def test_the_whole_line_at_once_is_exactly_the_line(self) -> None:
        sold = item("2.5", "137.80", "17.97")
        self.assertEqual(line_refund(sold, D("0"), D("2.5")), (D("137.80"), D("0"), D("17.97")))

    def test_decimal_quantities(self) -> None:
        sold = item("1.250", "100.00", "0.00")
        self.assertEqual(line_refund(sold, D("0"), D("0.333"))[0], D("26.64"))


@tag("unit")
class PointsTests(SimpleTestCase):
    def test_points_follow_the_refund_rounded_down(self) -> None:
        self.assertEqual(_points(15, D("57.50"), D("115.00")), 7)
        self.assertEqual(_points(15, D("115.00"), D("115.00")), 15)
        self.assertEqual(_points(1, D("114.99"), D("115.00")), 0)
        self.assertEqual(_points(0, D("50.00"), D("115.00")), 0)


@tag("unit")
class SplitTests(SimpleTestCase):
    def test_shares_of_the_refund_never_drift(self) -> None:
        weights = [D("100.00"), D("15.00")]
        before = spread(D("33.33"), weights)
        after = spread(D("115.00"), weights)
        self.assertEqual(
            [a - b for a, b in zip(after, before, strict=True)], [D("71.02"), D("10.65")]
        )
        self.assertEqual(after, weights)
