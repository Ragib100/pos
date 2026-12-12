from django.db import transaction
from django.urls import path

from . import views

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
]
