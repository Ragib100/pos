"""In-app notifications and background job status (API.md 4.15, B1-12; FR-N-01, D-035).
A user sees only their own notifications, and only the jobs of the session's shop (RLS)."""

from typing import Any
from uuid import UUID

from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts import services
from apps.accounts.models import BackgroundJob, Notification
from apps.accounts.permissions import HasShopContext, RequirePermission
from apps.core import files
from apps.core.errors import ApiError
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged

TAGS = ["notifications"]


class NotificationOut(serializers.Serializer):
    id = serializers.UUIDField()
    notification_type = serializers.CharField()
    title = serializers.CharField()
    message = serializers.CharField()
    branch_id = serializers.UUIDField(allow_null=True)
    entity_type = serializers.CharField()
    entity_id = serializers.UUIDField(allow_null=True)
    is_read = serializers.BooleanField()
    read_at = serializers.DateTimeField(allow_null=True)
    created_at = serializers.DateTimeField()


class NotificationQuery(serializers.Serializer):
    is_read = serializers.BooleanField(required=False, allow_null=True, default=None)
    notification_type = serializers.ChoiceField(
        choices=[c for c, _ in Notification.Type.choices], required=False
    )


class UnreadCountOut(serializers.Serializer):
    count = serializers.IntegerField()


class ReadOut(serializers.Serializer):
    is_read = serializers.BooleanField()
    read_at = serializers.DateTimeField(allow_null=True)


class JobOut(serializers.Serializer):
    id = serializers.UUIDField()
    type = serializers.CharField(help_text="shop_export or product_import")
    status = serializers.CharField(help_text="queued, running, done or failed")
    progress = serializers.IntegerField()
    result_url = serializers.CharField(allow_null=True, help_text="Short-lived signed URL")
    errors = serializers.JSONField(allow_null=True)
    created_at = serializers.DateTimeField()
    finished_at = serializers.DateTimeField(allow_null=True)


def _mine(request: Request) -> Any:
    return Notification.objects.filter(user_id=request.user.id)


@extend_schema(tags=TAGS)
class NotificationsView(APIView):
    permission_classes = [RequirePermission.of("notification.view")]

    @extend_schema(
        operation_id="notifications_list",
        parameters=[NotificationQuery, *CURSOR_PARAMS],
        responses={200: paged(NotificationOut)},
    )
    def get(self, request: Request) -> Response:
        query = NotificationQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        rows = _mine(request)
        if query.validated_data.get("is_read") is not None:
            rows = rows.filter(is_read=query.validated_data["is_read"])
        if query.validated_data.get("notification_type"):
            rows = rows.filter(notification_type=query.validated_data["notification_type"])
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(NotificationOut(page, many=True).data)


@extend_schema(tags=TAGS)
class UnreadCountView(APIView):
    permission_classes = [RequirePermission.of("notification.view")]

    @extend_schema(operation_id="notifications_unread_count", responses={200: UnreadCountOut})
    def get(self, request: Request) -> Response:
        return Response({"count": _mine(request).filter(is_read=False).count()})


@extend_schema(tags=TAGS)
class ReadView(APIView):
    permission_classes = [RequirePermission.of("notification.view")]

    @extend_schema(operation_id="notifications_read", request=None, responses={200: ReadOut})
    def post(self, request: Request, notification_id: UUID) -> Response:
        notification = _mine(request).filter(id=notification_id).first()
        if notification is None:
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        services.mark_read(notification)
        return Response(ReadOut(notification).data)


@extend_schema(tags=TAGS)
class ReadAllView(APIView):
    permission_classes = [RequirePermission.of("notification.view")]

    @extend_schema(operation_id="notifications_read_all", request=None, responses={204: None})
    def post(self, request: Request) -> Response:
        services.mark_all_read(request.user.id)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=["jobs"])
class JobView(APIView):
    permission_classes = [HasShopContext]

    @extend_schema(operation_id="jobs_get", responses={200: JobOut})
    def get(self, request: Request, job_id: UUID) -> Response:
        job = BackgroundJob.objects.filter(id=job_id).first()
        if job is None:  # other shops' jobs are hidden by RLS
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        data = {
            "id": job.id,
            "type": job.job_type,
            "status": job.status,
            "progress": job.progress,
            "result_url": files.signed_url(job.result_path) if job.result_path else None,
            "errors": job.errors,
            "created_at": job.created_at,
            "finished_at": job.finished_at,
        }
        return Response(JobOut(data).data)
