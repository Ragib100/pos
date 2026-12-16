from django.urls import path

from . import return_views as rv
from . import views as v

urlpatterns = [
    path("payment-methods", v.PaymentMethodsView.as_view(), name="payment-methods"),
    path("payment-methods/<uuid:method_id>", v.PaymentMethodView.as_view(), name="payment-method"),
    path("sales", v.SalesView.as_view(), name="sales"),
    path("sales/preview", v.SalePreviewView.as_view(), name="sales-preview"),
    path("sales/<uuid:sale_id>", v.SaleView.as_view(), name="sale"),
    path("sales/<uuid:sale_id>/complete", v.SaleCompleteView.as_view(), name="sale-complete"),
    path("sales/<uuid:sale_id>/void", v.SaleVoidView.as_view(), name="sale-void"),
    path(
        "sales/<uuid:sale_id>/returnable", rv.SaleReturnableView.as_view(), name="sale-returnable"
    ),
    path("returns", rv.ReturnsView.as_view(), name="returns"),
    path("returns/<uuid:return_id>", rv.ReturnView.as_view(), name="return"),
    path("returns/<uuid:return_id>/slip", rv.ReturnSlipView.as_view(), name="return-slip"),
    path("payments/<uuid:payment_id>", v.PaymentView.as_view(), name="payment"),
    path(
        "customers/<uuid:customer_id>/sales", v.CustomerSalesView.as_view(), name="customer-sales"
    ),
    path("expense-categories", v.ExpenseCategoriesView.as_view(), name="expense-categories"),
    path(
        "expense-categories/<uuid:category_id>",
        v.ExpenseCategoryView.as_view(),
        name="expense-category",
    ),
    path("expenses", v.ExpensesView.as_view(), name="expenses"),
    path("expenses/<uuid:expense_id>", v.ExpenseView.as_view(), name="expense"),
    path("sales/<uuid:sale_id>/receipt", v.ReceiptView.as_view(), name="sale-receipt"),
    path(
        "sales/<uuid:sale_id>/receipt/printed",
        v.ReceiptPrintedView.as_view(),
        name="sale-receipt-printed",
    ),
    path("receipt-templates", v.ReceiptTemplatesView.as_view(), name="receipt-templates"),
    path(
        "receipt-templates/logo",
        v.ReceiptTemplateLogoView.as_view(),
        name="receipt-templates-logo",
    ),
]
