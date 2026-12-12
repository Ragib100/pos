"""The expected-cash formula (D-038), one test per kind of cash flow, and the totals rules."""

from decimal import Decimal

from django.test import SimpleTestCase, tag

from apps.accounts import shifts

D = Decimal


@tag("unit")
class ExpectedCashTests(SimpleTestCase):
    def cash(self, **parts: str) -> Decimal:
        totals = shifts.add_totals(shifts.empty_totals(), {k: D(v) for k, v in parts.items()})
        return shifts.expected_cash(D("1000.00"), totals)

    def test_opening_cash_alone(self) -> None:
        self.assertEqual(self.cash(), D("1000.00"))

    def test_each_flow_moves_the_drawer_the_right_way(self) -> None:
        cases = {
            "cash_payments_in": "1100.00",  # cash sales in
            "cash_refunds_out": "900.00",  # cash refunds out
            "cash_due_collections": "1100.00",  # dues collected in cash
            "cash_in": "1100.00",  # float top-up
            "cash_out": "900.00",  # owner withdrawal
            "drawer_expenses": "900.00",  # expense paid from the drawer
            "drawer_supplier_payments": "900.00",  # supplier paid from the drawer
        }
        for key, expected in cases.items():
            with self.subTest(key=key):
                self.assertEqual(self.cash(**{key: "100.00"}), D(expected))

    def test_card_mfs_and_failed_payments_do_not_touch_the_drawer(self) -> None:
        totals = shifts.add_totals(
            shifts.empty_totals(),
            {
                "sales_total": D("500"),
                "failed_payments": D("50"),
                "tax_total": D("20"),
                "by_payment_method": {"card": D("500")},
            },
        )
        self.assertEqual(shifts.expected_cash(D("1000.00"), totals), D("1000.00"))

    def test_everything_together(self) -> None:
        self.assertEqual(
            self.cash(
                cash_payments_in="2500.50",
                cash_refunds_out="120.25",
                cash_due_collections="300",
                cash_in="500",
                cash_out="200",
                drawer_expenses="150",
                drawer_supplier_payments="1000",
            ),
            D("2830.25"),
        )


@tag("unit")
class TotalsTests(SimpleTestCase):
    def test_parts_add_up_and_methods_merge(self) -> None:
        totals = shifts.empty_totals()
        shifts.add_totals(totals, {"sales_count": 2, "by_payment_method": {"cash": D("10")}})
        shifts.add_totals(
            totals, {"sales_count": 1, "by_payment_method": {"cash": D("5"), "bkash": D("7")}}
        )
        summary = shifts.summary(D("0"), totals)
        self.assertEqual(summary["sales_count"], 3)
        self.assertEqual(
            summary["by_payment_method"],
            [{"method": "bkash", "amount": "7.00"}, {"method": "cash", "amount": "15.00"}],
        )
        self.assertEqual(summary["failed_payments"], "0.00")

    def test_an_unknown_key_is_refused(self) -> None:
        with self.assertRaises(ValueError):
            shifts.add_totals(shifts.empty_totals(), {"sales_totl": D("1")})
