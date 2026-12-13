"""Every test class is tagged `unit` or `integration` (D-030). CI runs the two tags separately
(`make test-unit`, `make test-integration`), so an untagged class would never run there."""

import importlib
import inspect
import unittest
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase, tag

APPS_DIR = Path(settings.BASE_DIR) / "apps"


def _test_classes() -> list[type]:
    found = []
    for module_path in sorted(APPS_DIR.glob("*/tests/**/test_*.py")):
        dotted = ".".join(module_path.relative_to(settings.BASE_DIR).with_suffix("").parts)
        module = importlib.import_module(dotted)
        for _, obj in inspect.getmembers(module, inspect.isclass):
            if (
                obj.__module__ == dotted
                and issubclass(obj, unittest.TestCase)
                and any(name.startswith("test") for name in dir(obj))
            ):
                found.append(obj)
    return found


@tag("unit")
class TestTagsTests(SimpleTestCase):
    def test_every_test_class_is_tagged(self) -> None:
        untagged = [
            f"{cls.__module__}.{cls.__name__}"
            for cls in _test_classes()
            if not {"unit", "integration"} & set(getattr(cls, "tags", set()))
        ]
        self.assertEqual(untagged, [], "Add @tag('unit') or @tag('integration')")
