"""Test runner that keeps tests on the limited app role (D-030, D-071).

The app role cannot create a database or tables, and its rights come from the migration role's
default privileges. So the runner creates and migrates the test database as the migration role,
exactly like a real deploy, then switches the `default` connection back to the app role. Every
test therefore runs as the app role, with RLS applying as in production.

Tests that need DDL (for example a throwaway table for the RLS coverage test) open their own
migration-role connection with `migrator_connection()`.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import psycopg
from django.conf import settings
from django.db import connections
from django.test.runner import DiscoverRunner


def _quote(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


@contextmanager
def _default_as_migrator() -> Iterator[None]:
    default = connections["default"]
    migrator = settings.DATABASES["migrator"]
    saved = default.settings_dict["USER"], default.settings_dict["PASSWORD"]
    default.close()
    default.settings_dict["USER"] = migrator["USER"]
    default.settings_dict["PASSWORD"] = migrator["PASSWORD"]
    try:
        yield
    finally:
        default.close()
        default.settings_dict["USER"], default.settings_dict["PASSWORD"] = saved


def migrator_connection() -> psycopg.Connection[Any]:
    """A plain autocommit connection to the current (test) database as the migration role, for
    test DDL. Not a Django connection, so Django's per-test database guard does not apply."""
    migrator = settings.DATABASES["migrator"]
    return psycopg.connect(
        host=migrator["HOST"],
        port=migrator["PORT"],
        dbname=connections["default"].settings_dict["NAME"],
        user=migrator["USER"],
        password=migrator["PASSWORD"],
        autocommit=True,
    )


class PosTestRunner(DiscoverRunner):
    def setup_test_environment(self, **kwargs: Any) -> None:
        super().setup_test_environment(**kwargs)
        from config.celery import app

        app.conf.task_always_eager = True  # tasks run in the test, no Redis needed

    def setup_databases(self, **kwargs: Any) -> Any:
        with _default_as_migrator():
            old_config = super().setup_databases(**kwargs)
            # Only in the throwaway test database: TransactionTestCase empties tables with
            # TRUNCATE between tests, which the app role may not do in a real database.
            app_role = _quote(settings.DB_APP_ROLE)
            with connections["default"].cursor() as cursor:
                cursor.execute(f"GRANT TRUNCATE ON ALL TABLES IN SCHEMA public TO {app_role}")
        return old_config

    def teardown_databases(self, old_config: Any, **kwargs: Any) -> None:
        with _default_as_migrator():
            super().teardown_databases(old_config, **kwargs)
