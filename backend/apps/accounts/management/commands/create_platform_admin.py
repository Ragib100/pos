"""`manage.py create_platform_admin`: the first platform admin (D-063). There is no API for it.

    python manage.py create_platform_admin --phone 017... --full-name "Name" [--email ...]

The password is asked for interactively, or read from the environment variable
PLATFORM_ADMIN_PASSWORD on a server without a terminal. If a user with that phone exists, they
become a platform admin and keep their password. Writes a platform-level audit row.
"""

import getpass
import os
from typing import Any

from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.accounts.models import User
from apps.audit.services import record
from apps.core.tenancy import shop_context


class Command(BaseCommand):
    help = "Create the first platform admin, or make an existing user one (D-063)."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--phone", required=True)
        parser.add_argument("--full-name", default="")
        parser.add_argument("--email", default=None)

    def _password(self, user: User) -> str:
        password = os.environ.get("PLATFORM_ADMIN_PASSWORD") or getpass.getpass("Password: ")
        try:
            password_validation.validate_password(password, user)
        except ValidationError as invalid:
            raise CommandError(" ".join(invalid.messages)) from None
        return password

    def handle(self, *args: Any, **options: Any) -> None:
        phone = options["phone"].strip()
        with shop_context([], platform_admin=True):
            user = User.objects.filter(phone=phone).first()
            if user is None:
                if not options["full_name"]:
                    raise CommandError("A new user needs --full-name.")
                user = User(phone=phone, full_name=options["full_name"], email=options["email"])
                user = User.objects.create_user(
                    phone,
                    self._password(user),
                    full_name=options["full_name"],
                    email=options["email"],
                    is_platform_admin=True,
                )
                action = "created"
            elif user.is_platform_admin:
                self.stdout.write(f"{phone} is already a platform admin.")
                return
            else:
                user.is_platform_admin = True
                user.save(update_fields=["is_platform_admin"])
                action = "promoted"
            record(
                "platform_admin.create",
                "user",
                user.id,
                actor_user_id=user.id,
                shop_id=None,
                new_data={"how": action},
            )
        self.stdout.write(self.style.SUCCESS(f"Platform admin {action}: {phone}"))
