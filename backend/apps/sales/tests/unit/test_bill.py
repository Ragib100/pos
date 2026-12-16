"""Bill arithmetic (D-026, D-037, D-047, D-052, D-060, D-090), with the worked examples of D-090."""

from decimal import Decimal

from django.test import SimpleTestCase, tag

from apps.sales.bill import BillError, Discount, LineIn, Tax, compute, round_bill_vat

D = Decimal
EXCL_15 = Tax("standard", D("15"), D("0"), False)
INCL_15 = Tax("standard", D("15"), D("0"), True)
ZERO_RATED = Tax("zero", D("0"), D("0"), False)


def line(price: str, qty: str = "1", tax: Tax = EXCL_15, discount: Discount | None = None):
    return LineIn(D(price), D(qty), tax, discount)


@tag("unit")
class RoundingTests(SimpleTestCase):
    def test_half_up_to_a_whole_taka(self) -> None:
        for raw, rounded in (
            ("13.49", "13.00"),
            ("13.50", "14.00"),
            ("13.51", "14.00"),
            ("0.49", "0.00"),
            ("0.00", "0.00"),
        ):
            self.assertEqual(round_bill_vat(D(raw)), D(rounded), raw)


@tag("unit")
class ExclusiveTests(SimpleTestCase):
    def test_worked_example_exclusive(self) -> None:
        """D-090 example 1: two VAT-exclusive lines; the bill's VAT is rounded once and the
        customer pays the rounded VAT."""
        bill = compute([line("33.33", "3"), line("10.10")])
        self.assertEqual([x.tax_amount for x in bill.lines], [D("15.00"), D("1.52")])
        self.assertEqual(
            (bill.subtotal, bill.line_vat, bill.tax_total, bill.grand_total),
            (D("110.09"), D("16.52"), D("17.00"), D("127.09")),
        )

    def test_vat_is_per_bill_not_per_line(self) -> None:
        # Each line's VAT is 0.45; rounding per line would give 0, per bill gives 1.
        bill = compute([line("3.00"), line("3.00")])
        self.assertEqual((bill.line_vat, bill.tax_total), (D("0.90"), D("1.00")))
        self.assertEqual(bill.grand_total, D("7.00"))

    def test_supplementary_duty_before_vat(self) -> None:
        sd = Tax("standard", D("15"), D("10"), False)
        bill = compute([line("100.00", tax=sd)])
        (only,) = bill.lines
        self.assertEqual((only.sd_amount, only.tax_amount), (D("10.00"), D("16.50")))
        self.assertEqual(
            (bill.sd_total, bill.tax_total, bill.grand_total), (D("10.00"), D("17.00"), D("127.00"))
        )


@tag("unit")
class InclusiveTests(SimpleTestCase):
    def test_worked_example_inclusive(self) -> None:
        """D-090 example 2: MRP goods. The customer pays the shelf price; the VAT inside it is
        13.04 and rounds to 13, so the difference stays with the shop."""
        bill = compute([line("100.00", tax=INCL_15)])
        (only,) = bill.lines
        self.assertEqual(
            (only.tax_amount, only.taxable, only.line_total), (D("13.04"), D("86.96"), D("100.00"))
        )
        self.assertEqual((bill.tax_total, bill.grand_total), (D("13.00"), D("100.00")))

    def test_inclusive_with_sd_extracts_vat_first(self) -> None:
        tax = Tax("standard", D("15"), D("10"), True)
        (only,) = compute([line("126.50", tax=tax)]).lines
        self.assertEqual(
            (only.tax_amount, only.sd_amount, only.taxable), (D("16.50"), D("10.00"), D("100.00"))
        )

    def test_mixed_bill_rounding_lands_on_the_added_vat(self) -> None:
        bill = compute([line("100.00", tax=INCL_15), line("10.10")])
        # VAT 13.04 + 1.52 = 14.56 -> 15. The customer pays 100 + 10.10 + (15 - 13.04).
        self.assertEqual((bill.tax_total, bill.grand_total), (D("15.00"), D("112.06")))


@tag("unit")
class DiscountTests(SimpleTestCase):
    def test_discounts_reduce_the_vat_base(self) -> None:
        bill = compute([line("200.00", discount=Discount("percent", D("10")))])
        (only,) = bill.lines
        self.assertEqual(
            (only.discount_amount, only.net, only.tax_amount), (D("20.00"), D("180.00"), D("27.00"))
        )
        self.assertEqual((bill.discount_total, bill.grand_total), (D("20.00"), D("207.00")))

    def test_bill_discount_spread_in_proportion(self) -> None:
        bill = compute(
            [
                line("100.00", tax=ZERO_RATED),
                line("50.00", tax=ZERO_RATED),
                line("50.00", tax=ZERO_RATED),
            ],
            bill_discount=Discount("amount", D("10.00")),
        )
        self.assertEqual(
            [x.bill_discount_share for x in bill.lines], [D("5.00"), D("2.50"), D("2.50")]
        )
        self.assertEqual(bill.grand_total, D("190.00"))

    def test_shares_add_up_exactly(self) -> None:
        bill = compute(
            [line("10.00", tax=ZERO_RATED)] * 3, bill_discount=Discount("amount", D("10.00"))
        )
        self.assertEqual(sum(x.bill_discount_share for x in bill.lines), D("10.00"))
        self.assertEqual(bill.grand_total, D("20.00"))

    def test_manual_discount_percent_for_the_limit(self) -> None:
        bill = compute(
            [line("100.00", tax=ZERO_RATED, discount=Discount("amount", D("5")))],
            bill_discount=Discount("percent", D("10")),
        )
        # 5 on the line, then 10% of 95 = 9.50: 14.50 of 100.
        self.assertEqual(bill.manual_discount_percent, D("14.5"))

    def test_impossible_discounts(self) -> None:
        with self.assertRaises(BillError):
            compute([line("10.00", discount=Discount("amount", D("11")))])
        with self.assertRaises(BillError):
            compute([line("10.00")], bill_discount=Discount("percent", D("101")))


@tag("unit")
class RegimeAndServiceTests(SimpleTestCase):
    def test_no_vat_for_turnover_tax_and_exempt_shops(self) -> None:
        bill = compute([line("100.00"), line("100.00", tax=INCL_15)], charge_vat=False)
        self.assertEqual((bill.tax_total, bill.grand_total), (D("0.00"), D("200.00")))

    def test_service_charge_is_vatable(self) -> None:
        bill = compute(
            [line("100.00")], service_charge_percent=D("10"), service_vat_percent=D("15")
        )
        # Lines: 100 + 15 VAT. Service: 10 + 1.50 VAT. VAT 16.50 -> 17.
        self.assertEqual(
            (bill.service_charge, bill.tax_total, bill.grand_total),
            (D("10.00"), D("17.00"), D("127.00")),
        )

    def test_pack_price_is_not_rounded_before_the_line(self) -> None:
        bill = compute([LineIn(D("3.3333333"), D("3"), ZERO_RATED)])
        self.assertEqual(bill.grand_total, D("10.00"))


@tag("unit")
class PromotionDiscountTests(SimpleTestCase):
    """Offers and the coupon come first; manual discounts work on what they leave (D-052)."""

    def test_offers_come_before_manual_discounts_and_lower_the_vat_base(self) -> None:
        offered = LineIn(D("100.00"), D("2"), EXCL_15, Discount("percent", D("10")), D("20.00"))
        bill = compute([offered], bill_discount=Discount("amount", D("18.00")))
        (only,) = bill.lines
        # 200 - 20 (offer) = 180; 10% manual = 18; bill discount 18 -> 144 taxable
        self.assertEqual(
            (only.promotion_discount, only.manual_discount, only.bill_discount_share),
            (D("20.00"), D("18.00"), D("18.00")),
        )
        self.assertEqual(only.discount_amount, D("56.00"))
        self.assertEqual(only.tax_amount, D("21.60"))
        self.assertEqual((bill.promotion_total, bill.discount_total), (D("20.00"), D("56.00")))
        # the role limit is checked on the manual part against what the offers left: 36 of 180
        self.assertEqual(bill.manual_discount_percent, D("20.00"))

    def test_an_offer_cannot_take_more_than_the_line(self) -> None:
        with self.assertRaises(BillError):
            compute([LineIn(D("10.00"), D("1"), EXCL_15, None, D("10.01"))])
