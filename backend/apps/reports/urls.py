from django.urls import path

from . import views as v

urlpatterns = [
    path("reports/dashboard", v.DashboardView.as_view(), name="reports-dashboard"),
    path("reports/sales", v.SalesReportView.as_view(), name="reports-sales"),
    path("reports/stock", v.StockReportView.as_view(), name="reports-stock"),
]
