from django.urls import path

from . import views as v

urlpatterns = [
    path("promotions", v.PromotionsView.as_view(), name="promotions"),
    path("promotions/active", v.ActivePromotionsView.as_view(), name="promotions-active"),
    path("promotions/<uuid:promotion_id>", v.PromotionView.as_view(), name="promotion"),
    path("coupons", v.CouponsView.as_view(), name="coupons"),
    path("coupons/validate", v.CouponValidateView.as_view(), name="coupons-validate"),
    path("coupons/<uuid:coupon_id>", v.CouponView.as_view(), name="coupon"),
    path(
        "coupons/<uuid:coupon_id>/redemptions",
        v.CouponRedemptionsView.as_view(),
        name="coupon-redemptions",
    ),
]
