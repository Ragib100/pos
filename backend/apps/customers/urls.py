from django.urls import path

from . import views as v

urlpatterns = [
    path("customers", v.CustomersView.as_view(), name="customers"),
    path("customers/lookup", v.CustomerLookupView.as_view(), name="customers-lookup"),
    path("customers/dues", v.DuesView.as_view(), name="customers-dues"),
    path("customers/<uuid:customer_id>", v.CustomerView.as_view(), name="customer"),
    path(
        "customers/<uuid:customer_id>/anonymize",
        v.CustomerAnonymizeView.as_view(),
        name="customer-anonymize",
    ),
    path(
        "customers/<uuid:customer_id>/ledger",
        v.CustomerLedgerView.as_view(),
        name="customer-ledger",
    ),
    path(
        "customers/<uuid:customer_id>/loyalty",
        v.CustomerLoyaltyView.as_view(),
        name="customer-loyalty",
    ),
    path(
        "customers/<uuid:customer_id>/loyalty-adjustments",
        v.LoyaltyAdjustView.as_view(),
        name="customer-loyalty-adjust",
    ),
    path(
        "customers/<uuid:customer_id>/due-collections",
        v.DueCollectionsView.as_view(),
        name="customer-due-collections",
    ),
    path("gift-cards", v.GiftCardsView.as_view(), name="gift-cards"),
    path("gift-cards/by-code/<str:code>", v.GiftCardByCodeView.as_view(), name="gift-card-by-code"),
    path("gift-cards/<uuid:card_id>", v.GiftCardView.as_view(), name="gift-card"),
]
