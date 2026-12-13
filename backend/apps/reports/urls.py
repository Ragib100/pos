from django.urls import path

from . import views as v

urlpatterns = [
    path("reports/dashboard", v.DashboardView.as_view(), name="reports-dashboard"),
]
