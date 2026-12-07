import random
from collections.abc import Callable
from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings, tag

CALLS: list[tuple[str, float]] = []


def first_step(rng: random.Random, log: Callable[[str], None]) -> None:
    CALLS.append(("first", rng.random()))


def second_step(rng: random.Random, log: Callable[[str], None]) -> None:
    CALLS.append(("second", rng.random()))


STEPS = [f"{__name__}.first_step", f"{__name__}.second_step"]


def run_seed(*args: str) -> str:
    out = StringIO()
    call_command("seed", *args, stdout=out)
    return out.getvalue()


@tag("unit")
class SeedCommandTests(SimpleTestCase):
    def setUp(self) -> None:
        CALLS.clear()

    @override_settings(APP_ENV="production", SEED_STEPS=STEPS)
    def test_refuses_production(self) -> None:
        with self.assertRaisesMessage(CommandError, "production"):
            run_seed()
        self.assertEqual(CALLS, [])

    @override_settings(APP_ENV="development", SEED_STEPS=[])
    def test_without_steps_does_nothing(self) -> None:
        self.assertIn("No seed steps yet", run_seed())

    @override_settings(APP_ENV="staging", SEED_STEPS=STEPS)
    def test_runs_the_steps_in_order(self) -> None:
        run_seed()
        self.assertEqual([name for name, _ in CALLS], ["first", "second"])

    @override_settings(APP_ENV="ci", SEED_STEPS=STEPS)
    def test_same_seed_gives_the_same_data(self) -> None:
        run_seed()
        first = list(CALLS)
        CALLS.clear()
        run_seed()
        self.assertEqual(CALLS, first)
        CALLS.clear()
        run_seed("--random-seed", "7")
        self.assertNotEqual(CALLS, first)
