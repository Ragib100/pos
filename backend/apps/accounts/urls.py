from django.db import transaction
from django.urls import path

from . import admin_views, platform_views, views

urlpatterns = [
    # Outside the request transaction: a wrong password must stay counted (D-043).
    path(
        "auth/login",
        transaction.non_atomic_requests(views.LoginView.as_view()),
        name="auth-login",
    ),
    path("auth/memberships", views.MembershipsView.as_view(), name="auth-memberships"),
    path("auth/context", views.ContextView.as_view(), name="auth-context"),
    path("auth/me", views.MeView.as_view(), name="auth-me"),
    path("auth/logout", views.LogoutView.as_view(), name="auth-logout"),
    path("auth/logout-all", views.LogoutAllView.as_view(), name="auth-logout-all"),
    path("auth/change-password", views.ChangePasswordView.as_view(), name="auth-change-password"),
    path("auth/device/check", views.DeviceCheckView.as_view(), name="auth-device-check"),
    path("auth/terminal/staff", views.TerminalStaffView.as_view(), name="auth-terminal-staff"),
    # Outside the request transaction: a wrong PIN must stay counted (D-043).
    path(
        "auth/pin-login",
        transaction.non_atomic_requests(views.PinLoginView.as_view()),
        name="auth-pin-login",
    ),
    path(
        "auth/verify-pin",
        transaction.non_atomic_requests(views.VerifyPinView.as_view()),
        name="auth-verify-pin",
    ),
    path("auth/pin", views.SetPinView.as_view(), name="auth-set-pin"),
    path("audit-logs", views.AuditLogListView.as_view(), name="audit-logs"),
    # Shop admin (API.md 4.4)
    path("shop", admin_views.ShopView.as_view(), name="shop"),
    path(
        "shop/terms-acceptance",
        admin_views.TermsAcceptanceView.as_view(),
        name="shop-terms-acceptance",
    ),
    path("settings", admin_views.SettingsView.as_view(), name="settings"),
    path("settings/modules", admin_views.ModulesView.as_view(), name="settings-modules"),
    path("branches", admin_views.BranchesView.as_view(), name="branches"),
    path("branches/<uuid:branch_id>", admin_views.BranchView.as_view(), name="branch"),
    path("registers", admin_views.RegistersView.as_view(), name="registers"),
    path("registers/<uuid:register_id>", admin_views.RegisterView.as_view(), name="register"),
    path(
        "registers/<uuid:register_id>/rotate-device",
        admin_views.RegisterRotateView.as_view(),
        name="register-rotate-device",
    ),
    path("roles", admin_views.RolesView.as_view(), name="roles"),
    path("roles/<uuid:role_id>", admin_views.RoleView.as_view(), name="role"),
    path("permissions", admin_views.PermissionsView.as_view(), name="permissions"),
    path("members", admin_views.MembersView.as_view(), name="members"),
    path("members/<uuid:member_id>", admin_views.MemberView.as_view(), name="member"),
    path("members/<uuid:member_id>/pin", admin_views.MemberPinView.as_view(), name="member-pin"),
    path(
        "members/<uuid:member_id>/unlock-pin",
        admin_views.MemberUnlockPinView.as_view(),
        name="member-unlock-pin",
    ),
    path(
        "members/<uuid:member_id>/reset-password",
        admin_views.MemberResetPasswordView.as_view(),
        name="member-reset-password",
    ),
    # Platform admin (API.md 4.3)
    path(
        "platform/shop-types",
        platform_views.PlatformShopTypesView.as_view(),
        name="platform-shop-types",
    ),
    path(
        "platform/shop-types/<uuid:shop_type_id>",
        platform_views.PlatformShopTypeView.as_view(),
        name="platform-shop-type",
    ),
    path("platform/shops", platform_views.PlatformShopsView.as_view(), name="platform-shops"),
    path(
        "platform/shops/<uuid:shop_id>",
        platform_views.PlatformShopView.as_view(),
        name="platform-shop",
    ),
    path(
        "platform/shops/<uuid:shop_id>/suspend",
        platform_views.PlatformShopSuspendView.as_view(),
        name="platform-shop-suspend",
    ),
    path(
        "platform/shops/<uuid:shop_id>/reactivate",
        platform_views.PlatformShopReactivateView.as_view(),
        name="platform-shop-reactivate",
    ),
    path(
        "platform/shops/<uuid:shop_id>/owners",
        platform_views.PlatformShopOwnersView.as_view(),
        name="platform-shop-owners",
    ),
    path(
        "platform/users/reset-password",
        platform_views.PlatformResetPasswordView.as_view(),
        name="platform-users-reset-password",
    ),
    path(
        "platform/users/unlock",
        platform_views.PlatformUnlockUserView.as_view(),
        name="platform-users-unlock",
    ),
]
