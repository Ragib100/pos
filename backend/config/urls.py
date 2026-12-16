from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="api-docs"),
    # API routes live under /api/v1/ (CONTRACTS.md); each app adds its urls here.
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.inventory.urls")),
    path("api/v1/", include("apps.customers.urls")),
    path("api/v1/", include("apps.promotions.urls")),
    path("api/v1/", include("apps.sales.urls")),
    path("api/v1/", include("apps.purchasing.urls")),
    path("api/v1/", include("apps.reports.urls")),
]
