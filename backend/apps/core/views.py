"""Public health checks (API.md: `health.live`, `health.ready`), used by the uptime monitor and
the deploy pipeline. They need no session and no proxy secret (PROXY_SECRET_EXEMPT_PATHS)."""

from django.db import DatabaseError, connection
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


class _PublicView(APIView):
    authentication_classes: list[type] = []
    permission_classes = [AllowAny]


class HealthLiveView(_PublicView):
    @extend_schema(
        operation_id="health_live",
        summary="The process is up",
        tags=["health"],
        responses=inline_serializer("HealthLive", {"status": serializers.CharField()}),
    )
    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})


_ready = inline_serializer(
    "HealthReady",
    {"status": serializers.CharField(), "database": serializers.CharField()},
)


class HealthReadyView(_PublicView):
    @extend_schema(
        operation_id="health_ready",
        summary="The API can serve requests (database reachable)",
        tags=["health"],
        responses={200: _ready, 503: _ready},
    )
    def get(self, request: Request) -> Response:
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
            database = "ok"
        except DatabaseError:
            database = "error"
        ok = database == "ok"
        return Response(
            {"status": "ok" if ok else "error", "database": database},
            status=status.HTTP_200_OK if ok else status.HTTP_503_SERVICE_UNAVAILABLE,
        )
