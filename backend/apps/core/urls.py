from django.db import transaction
from django.urls import path

from .views import FileView, HealthLiveView, HealthReadyView

urlpatterns = [
    path("health/live", HealthLiveView.as_view(), name="health-live"),
    # Not wrapped in ATOMIC_REQUESTS: a down database must give 503, not a 500 before the view.
    path(
        "health/ready",
        transaction.non_atomic_requests(HealthReadyView.as_view()),
        name="health-ready",
    ),
    path("files/<str:token>", FileView.as_view(), name="core-file"),
]
