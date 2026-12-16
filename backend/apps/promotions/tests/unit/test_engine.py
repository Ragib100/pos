"""The promotion engine (B1-11, D-052, D-104): pure functions, no database."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from django.test import SimpleTestCase, tag

from apps.promotions import engine
from apps.promotions.engine import ConfigError, Line, Offer, Target

D = Decimal
BRANCH, OTHER_BRANCH = uuid4(), uuid4()
TEA, COFFEE, RICE = uuid4(), uuid4(), uuid4()
DRINKS, FOOD = uuid4(), uuid4()


def offer(
    promo_type: str,
    scope: str = "bill",
    priority: int = 0,
    stack: bool = False,
    *,
    targets: tuple[Target, ...] = (),
    **config: object,
) -> Offer:
    return Offer(uuid4(), promo_type, promo_type, scope, config, priority, stack, targets)


def item(*variants: UUID) -> tuple[Target, ...]:
    return tuple(Target(variant_id=v) for v in variants)


def line(variant: UUID, price: str, qty: str, *cats: UUID) -> Line:
    return Line(variant, engine.money(D(price) * D(qty)), D(qty), frozenset(cats))


BILL = [line(TEA, "50", "2", DRINKS), line(COFFEE, "100", "1", DRINKS), line(RICE, "80", "3", FOOD)]


def run(*offers: Offer, coupon: Offer | None = None, lines=BILL, branch=BRANCH):
    return engine.evaluate(lines, offers, branch, coupon)


@tag("unit")
class OfferTypeTests(SimpleTestCase):
    def test_percent_on_items_and_categories(self) -> None:
        out = run(offer("percent", "item", targets=item(TEA), percent="10"))
        self.assertEqual(out.line_discounts, (D("10.00"), D("0.00"), D("0.00")))
        out = run(offer("percent", "category", targets=(Target(category_id=DRINKS),), percent="10"))
        self.assertEqual(out.line_discounts, (D("10.00"), D("10.00"), D("0.00")))

    def test_fixed_is_per_unit_for_items_and_once_for_the_bill(self) -> None:
        out = run(offer("fixed", "item", targets=item(TEA, RICE), amount="5"))
        self.assertEqual(out.line_discounts, (D("10.00"), D("0.00"), D("15.00")))
        out = run(offer("fixed", "bill", amount="44"))  # spread over 100, 100 and 240
        self.assertEqual(out.line_discounts, (D("10.00"), D("10.00"), D("24.00")))
        out = run(offer("fixed", "item", targets=item(COFFEE), amount="500"))
        self.assertEqual(out.line_discounts[1], D("100.00"))  # never below zero

    def test_bogo_frees_the_cheapest_whole_units(self) -> None:
        lines = [line(TEA, "50", "3"), line(COFFEE, "100", "2"), line(RICE, "10", "0.5")]
        out = run(
            offer("bogo", "item", targets=item(TEA, COFFEE, RICE), buy_qty=1, free_qty=1),
            lines=lines,
        )
        # 5 whole units pool into 2 pairs: the 2 cheapest (tea) are free
        self.assertEqual(out.line_discounts, (D("100.00"), D("0.00"), D("0.00")))
        out = run(offer("bogo", "item", targets=item(TEA), buy_qty=2, free_qty=1), lines=lines)
        self.assertEqual(out.line_discounts[0], D("50.00"))

    def test_min_purchase_needs_the_amount(self) -> None:
        big = offer("min_purchase", min_amount="400", percent="10")
        self.assertEqual(run(big).line_discounts, (D("10.00"), D("10.00"), D("24.00")))
        too_big = offer("min_purchase", min_amount="500", amount="50")
        self.assertEqual(run(too_big).applied, ())
        drinks = offer(
            "min_purchase",
            "category",
            targets=(Target(category_id=DRINKS),),
            min_amount="200",
            amount="30",
        )
        self.assertEqual(run(drinks).line_discounts, (D("15.00"), D("15.00"), D("0.00")))

    def test_branch_targets(self) -> None:
        here = offer(
            "percent",
            "item",
            targets=(Target(variant_id=TEA, branch_id=OTHER_BRANCH),),
            percent="10",
        )
        self.assertEqual(run(here).applied, ())
        bill = offer("percent", "bill", targets=(Target(branch_id=BRANCH),), percent="10")
        self.assertEqual(run(bill).line_discounts, (D("10.00"), D("10.00"), D("24.00")))


@tag("unit")
class OrderTests(SimpleTestCase):
    def test_priority_order_and_stacking(self) -> None:
        first = offer("percent", "item", 1, True, targets=item(TEA), percent="10")
        then = offer("fixed", "bill", 2, True, amount="44")
        out = run(then, first)
        self.assertEqual([a.offer for a in out.applied], [first, then])
        # the bill amount is spread over what the first offer left: 90, 100, 240
        self.assertEqual(out.line_discounts, (D("19.21"), D("10.23"), D("24.56")))
        self.assertEqual(sum(out.line_discounts), D("54.00"))

    def test_a_non_stackable_offer_stops_the_chain(self) -> None:
        closing = offer("percent", "item", 1, False, targets=item(TEA), percent="10")
        later = offer("percent", "bill", 2, True, percent="50")
        out = run(closing, later)
        self.assertEqual(out.line_discounts, (D("10.00"), D("50.00"), D("120.00")))

    def test_a_non_stackable_offer_skips_lines_that_took_one(self) -> None:
        early = offer("percent", "item", 1, True, targets=item(TEA), percent="10")
        alone = offer("percent", "bill", 2, False, percent="50")
        out = run(early, alone)
        self.assertEqual(out.line_discounts, (D("10.00"), D("50.00"), D("120.00")))

    def test_the_coupon_comes_last(self) -> None:
        auto = offer("percent", "bill", 9, True, percent="10")
        coupon = offer("fixed", "bill", 0, True, amount="10")
        out = run(auto, coupon=coupon)
        self.assertEqual(out.coupon.offer, coupon)  # type: ignore[union-attr]
        self.assertEqual(out.applied[-1].offer, coupon)
        self.assertEqual(sum(out.line_discounts), D("54.00"))

    def test_a_coupon_on_closed_lines_takes_nothing(self) -> None:
        auto = offer("percent", "bill", 0, False, percent="10")
        coupon = offer("percent", "bill", 0, True, percent="10")
        self.assertIsNone(run(auto, coupon=coupon).coupon)


@tag("unit")
class StoredFormTests(SimpleTestCase):
    def test_config(self) -> None:
        self.assertEqual(
            engine.check_config("percent", "bill", {"percent": 12.5}), {"percent": "12.50"}
        )
        self.assertEqual(
            engine.check_config("min_purchase", "bill", {"min_amount": "500", "amount": "50"}),
            {"min_amount": "500.00", "amount": "50.00"},
        )
        bad = [
            ("percent", "bill", {"percent": "101"}, "config.percent"),
            ("percent", "bill", {"percent": "0"}, "config.percent"),
            ("fixed", "item", {"amount": "1.005"}, "config.amount"),
            ("bogo", "bill", {"buy_qty": 1, "free_qty": 1}, "scope"),
            ("bogo", "item", {"buy_qty": 1.5, "free_qty": 1}, "config.buy_qty"),
            ("min_purchase", "bill", {"min_amount": "5"}, "config"),
            ("min_purchase", "bill", {"min_amount": "5", "percent": "1", "amount": "1"}, "config"),
            ("fixed", "bill", {"amount": "5", "percent": "1"}, "config"),
            ("free", "bill", {}, "promo_type"),
        ]
        for promo_type, scope, config, field in bad:
            with self.subTest(config=config), self.assertRaises(ConfigError) as caught:
                engine.check_config(promo_type, scope, config)
            self.assertEqual(caught.exception.field, field)

    def test_schedule(self) -> None:
        self.assertIsNone(engine.check_schedule(None))
        self.assertEqual(
            engine.check_schedule(
                {"weekdays": [5, 1, 5], "from_time": "22:00", "to_time": "02:00"}
            ),
            {"weekdays": [1, 5], "from_time": "22:00", "to_time": "02:00"},
        )
        for bad in (
            {},
            {"weekdays": [0]},
            {"from_time": "09:00"},
            {"from_time": "9:00", "to_time": "10:00"},
            {"from_time": "09:00", "to_time": "09:00"},
            {"days": [1]},
        ):
            with self.subTest(bad=bad), self.assertRaises(ConfigError):
                engine.check_schedule(bad)

    def test_in_schedule(self) -> None:
        night = {"weekdays": [1], "from_time": "22:00", "to_time": "02:00"}
        monday = datetime(2026, 12, 14, 23, 0)  # a Monday
        self.assertTrue(engine.in_schedule(night, monday))
        self.assertTrue(engine.in_schedule(night, monday.replace(hour=1)))
        self.assertFalse(engine.in_schedule(night, monday.replace(hour=12)))
        self.assertFalse(engine.in_schedule(night, datetime(2026, 12, 15, 23, 0)))
        self.assertTrue(engine.in_schedule(None, monday))


@tag("unit")
class BaseUnitTests(SimpleTestCase):
    """B2-11 review (D-105): the engine counts in the variant's base unit, whatever unit the line
    was sold in, so a pack, a weighed line and loose pieces behave the same way."""

    def test_a_pack_counts_as_its_pieces(self) -> None:
        box = Line(TEA, D("550.00"), D("12"))  # 1 box of 12 at 550, sold as a box
        bogo = offer("bogo", "item", targets=item(TEA), buy_qty=1, free_qty=1)
        self.assertEqual(run(bogo, lines=[box]).line_discounts, (D("275.00"),))  # 6 pieces free
        fixed = offer("fixed", "item", targets=item(TEA), amount="5")
        self.assertEqual(run(fixed, lines=[box]).line_discounts, (D("60.00"),))  # 5 a piece

    def test_a_weighed_line_counts_only_whole_base_units_for_bogo(self) -> None:
        rice = [line(RICE, "80", "2.5")]
        bogo = offer("bogo", "item", targets=item(RICE), buy_qty=1, free_qty=1)
        self.assertEqual(run(bogo, lines=rice).line_discounts, (D("80.00"),))  # 2 whole kg
        fixed = offer("fixed", "item", targets=item(RICE), amount="5")
        self.assertEqual(run(fixed, lines=rice).line_discounts, (D("12.50"),))  # 5 a kg
        under_one = [line(RICE, "80", "0.75")]
        self.assertEqual(run(bogo, lines=under_one).applied, ())

    def test_offers_never_take_a_line_below_zero_together(self) -> None:
        both = (
            offer("percent", "item", 1, True, targets=item(TEA), percent="60"),
            offer("fixed", "item", 2, True, targets=item(TEA), amount="30"),
        )
        out = run(*both, lines=[line(TEA, "50", "2")])
        self.assertEqual((out.line_discounts, out.remaining), ((D("100.00"),), (D("0.00"),)))
