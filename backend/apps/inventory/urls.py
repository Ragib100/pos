from django.urls import path

from . import views as v

urlpatterns = [
    path("adjustment-reasons", v.ReasonsView.as_view(), name="adjustment-reasons"),
    path("adjustment-reasons/<uuid:reason_id>", v.ReasonView.as_view(), name="adjustment-reason"),
    path("adjustments", v.AdjustmentsView.as_view(), name="adjustments"),
    path("adjustments/<uuid:adjustment_id>", v.AdjustmentView.as_view(), name="adjustment"),
    path(
        "adjustments/<uuid:adjustment_id>/post",
        v.AdjustmentPostView.as_view(),
        name="adjustment-post",
    ),
    path("counts", v.CountsView.as_view(), name="counts"),
    path("counts/<uuid:count_id>", v.CountView.as_view(), name="count"),
    path("counts/<uuid:count_id>/items", v.CountItemsView.as_view(), name="count-items"),
    path("counts/<uuid:count_id>/complete", v.CountCompleteView.as_view(), name="count-complete"),
    path("stock/levels", v.LevelsView.as_view(), name="stock-levels"),
    path("stock/lookup", v.StockLookupView.as_view(), name="stock-lookup"),
    path("stock/batches", v.BatchesView.as_view(), name="stock-batches"),
    path("stock/movements", v.MovementsView.as_view(), name="stock-movements"),
    path("stock/opening", v.OpeningView.as_view(), name="stock-opening"),
]
