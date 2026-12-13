"""Celery for background jobs (D-035, B1-12). Redis is the broker (Render Key Value in
production, D-076; `make up` starts one locally). Tasks live in the app that owns their data and
set the shop context themselves (CLAUDE.md, D-034): see `apps.core.tasks.for_each_shop`."""

import os

from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

app = Celery("pos")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
