from django.urls import path

from . import views as v

urlpatterns = [
    path("suppliers", v.SuppliersView.as_view(), name="suppliers"),
    path("suppliers/<uuid:supplier_id>", v.SupplierView.as_view(), name="supplier"),
    path(
        "suppliers/<uuid:supplier_id>/ledger",
        v.SupplierLedgerView.as_view(),
        name="supplier-ledger",
    ),
    path(
        "suppliers/<uuid:supplier_id>/payments",
        v.SupplierPaymentsView.as_view(),
        name="supplier-payments",
    ),
    path("purchase-orders", v.PurchaseOrdersView.as_view(), name="purchase-orders"),
    path("purchase-orders/<uuid:order_id>", v.PurchaseOrderView.as_view(), name="purchase-order"),
    path(
        "purchase-orders/<uuid:order_id>/send",
        v.PurchaseOrderSendView.as_view(),
        name="purchase-order-send",
    ),
    path(
        "purchase-orders/<uuid:order_id>/cancel",
        v.PurchaseOrderCancelView.as_view(),
        name="purchase-order-cancel",
    ),
    path(
        "purchase-orders/<uuid:order_id>/print",
        v.PurchaseOrderPrintView.as_view(),
        name="purchase-order-print",
    ),
    path("goods-receipts", v.GoodsReceiptsView.as_view(), name="goods-receipts"),
    path("goods-receipts/<uuid:receipt_id>", v.GoodsReceiptView.as_view(), name="goods-receipt"),
    path("purchase-returns", v.PurchaseReturnsView.as_view(), name="purchase-returns"),
    path(
        "purchase-returns/<uuid:return_id>", v.PurchaseReturnView.as_view(), name="purchase-return"
    ),
]
