"""Public health checks (API.md: `health.live`, `health.ready`), used by the uptime monitor and
the deploy pipeline. They need no session and no proxy secret (PROXY_SECRET_EXEMPT_PATHS)."""

import mimetypes

from django.core import signing
from django.core.files.storage import default_storage
from django.db import DatabaseError, connection
from django.http import FileResponse, Http404, HttpResponseBase
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.files import path_from_token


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


class FileView(_PublicView):
    """Serves a locally stored file for a signed token (D-036; development only: on R2 the signed
    URL points at R2). The token is the permission, like an S3 presigned URL."""

    @extend_schema(exclude=True)
    def get(self, request: Request, token: str) -> HttpResponseBase:
        try:
            path = path_from_token(token)
        except signing.BadSignature:
            raise Http404 from None
        if not default_storage.exists(path):
            raise Http404
        kind = mimetypes.guess_type(path)[0] or "application/octet-stream"
        response = FileResponse(default_storage.open(path, "rb"), content_type=kind)
        response["Cache-Control"] = "private, max-age=300"
        return response
