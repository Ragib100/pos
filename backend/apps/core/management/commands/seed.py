"""`make seed`: demo shops for every preset (D-058). Refuses to run in production.

The command runs the steps listed in `settings.SEED_STEPS`, in order. Each step is a dotted path
to a function `step(rng: random.Random, log: Callable[[str], None]) -> None` in the app that owns
the data (presets in B2-01, demo shops in B1-01, catalogs in B2-13, ...). The random generator
has a fixed seed, so every run creates the same data (D-058).
"""

import random
from collections.abc import Callable
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.utils.module_loading import import_string

DEFAULT_RANDOM_SEED = 2026

SeedStep = Callable[[random.Random, Callable[[str], None]], None]


class Command(BaseCommand):
    help = "Create demo shops for every preset (development, CI and staging only; D-058)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--random-seed",
            type=int,
            default=DEFAULT_RANDOM_SEED,
            help="Seed for the random data (the default gives the same data on every run).",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        if settings.APP_ENV == "production":
            raise CommandError("Refusing to seed demo data in production (D-058).")
        steps: list[str] = list(getattr(settings, "SEED_STEPS", []))
        if not steps:
            self.stdout.write("No seed steps yet: they arrive with the presets and shops in M1.")
            return
        rng = random.Random(options["random_seed"])
        for path in steps:
            step: SeedStep = import_string(path)
            self.stdout.write(f"Seeding: {path}")
            step(rng, self.stdout.write)
        self.stdout.write(self.style.SUCCESS(f"Seeded {len(steps)} step(s) in {settings.APP_ENV}."))
