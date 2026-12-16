from django.urls import path

from . import views as v

urlpatterns = [
    path("reports/dashboard", v.DashboardView.as_view(), name="reports-dashboard"),
    path("reports/sales", v.SalesReportView.as_view(), name="reports-sales"),
    path("reports/stock", v.StockReportView.as_view(), name="reports-stock"),
    path(
        "reports/sales/breakdown",
        v.SalesBreakdownView.as_view(),
        name="reports-sales-breakdown",
    ),
    path("reports/products/top", v.TopProductsView.as_view(), name="reports-top-products"),
    path("reports/profit-loss", v.ProfitLossView.as_view(), name="reports-profit-loss"),
    path("reports/dues", v.DuesView.as_view(), name="reports-dues"),
    path("reports/vat", v.VatReportView.as_view(), name="reports-vat"),
    path("reports/expiry", v.ExpiryReportView.as_view(), name="reports-expiry"),
    path("reports/<str:name>/export", v.ReportExportView.as_view(), name="reports-export"),
]
