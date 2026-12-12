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
]
