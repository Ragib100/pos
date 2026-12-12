"""Shifts and cash (API.md 4.7; rule 9, D-032, D-038, D-042, D-083). A cashier works on their own
shift (`shift.use`); `shift.view_all` sees and closes everyone's."""

from datetime import datetime, time
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts import services, shifts
from apps.accounts.admin_views import _actor, _business_errors, _get, _PerMethod, _valid
from apps.accounts.models import CashMovement, Shift, ZReport
from apps.accounts.selectors import approvers, role_allows
from apps.accounts.shift_serializers import (
    ApprovalOut,
    ApprovalRequest,
    CashMoveOut,
    CashMoveRequest,
    CurrentShiftOut,
    ManagerOut,
    ManagersQuery,
    ShiftCloseOut,
    ShiftCloseRequest,
    ShiftOpenRequest,
    ShiftOut,
    ShiftQuery,
    ShiftSummaryOut,
    ZReportOut,
)
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged

TAGS = ["shifts"]


class _ShiftPagination(NewestFirstCursorPagination):
    ordering = ("-opened_at", "-id")


def _shifts() -> Any:
    return Shift.objects.select_related("branch", "register", "user")


def _sees_all(request: Request) -> bool:
    return role_allows(request.auth.membership_id, "shift.view_all")


def _shift_out(shift: Shift, sees_all: bool, live: bool = False) -> dict[str, Any]:
    """`live`: for an open shift and a viewer who sees all, work out the expected cash now."""
    is_open = shift.status == Shift.Status.OPEN
    expected = shift.expected_cash
    if is_open:
        expected = (
            shifts.expected_cash(shift.opening_cash, services.shift_totals(shift))
            if sees_all and live
            else None  # the cashier counts blind (API.md 4.7)
        )
    data = {
        "id": shift.id,
        "branch": shift.branch,
        "register": shift.register,
        "user": shift.user,
        "status": shift.status,
        "opening_cash": shift.opening_cash,
        "expected_cash": expected,
        "counted_cash": shift.counted_cash,
        "cash_difference": shift.cash_difference,
        "close_note": shift.close_note,
        "opened_at": shift.opened_at,
        "closed_at": shift.closed_at,
    }
    return ShiftOut(data).data


def _own_or_all(request: Request, shift_id: UUID) -> Shift:
    """The shift if it is the user's own (needs shift.use) or the user sees all shifts."""
    shift: Shift = _get(_shifts(), shift_id)
    if shift.user_id != request.user.id and not _sees_all(request):
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return shift


@extend_schema(tags=TAGS)
class CurrentShiftView(_PerMethod):
    codes = {"GET": "shift.use"}

    @extend_schema(operation_id="shifts_current", responses={200: CurrentShiftOut})
    def get(self, request: Request) -> Response:
        shift = _shifts().filter(user=request.user, status=Shift.Status.OPEN).first()
        out = _shift_out(shift, _sees_all(request), live=True) if shift else None
        return Response({"shift": out})


@extend_schema(tags=TAGS)
class ShiftsView(_PerMethod):
    codes = {"GET": "shift.view_all", "POST": "shift.use"}

    @extend_schema(
        operation_id="shifts_list",
        parameters=[ShiftQuery, *CURSOR_PARAMS],
        responses={200: paged(ShiftOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(ShiftQuery, request.query_params)
        rows = _shifts()
        for key in ("branch_id", "register_id", "user_id", "status"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        tz = ZoneInfo(request.auth.membership.shop.timezone)
        if query.get("date_from"):
            rows = rows.filter(opened_at__gte=datetime.combine(query["date_from"], time.min, tz))
        if query.get("date_to"):
            rows = rows.filter(opened_at__lte=datetime.combine(query["date_to"], time.max, tz))
        paginator = _ShiftPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response([_shift_out(s, True) for s in page])

    @extend_schema(
        operation_id="shifts_open",
        request=ShiftOpenRequest,
        responses={201: ShiftOut, 200: ShiftOut},
    )
    def post(self, request: Request) -> Response:
        body = _valid(ShiftOpenRequest, request.data)
        if request.auth.register_id is None:
            raise ApiError(
                "AUTH_CONTEXT_REQUIRED",
                "Open a shift from a register.",
                status.HTTP_401_UNAUTHORIZED,
            )
        with _business_errors():
            shift, created = services.open_shift(
                _actor(request),
                request.auth.register_id,
                body["client_request_id"],
                body["opening_cash"],
            )
        return Response(
            _shift_out(_get(_shifts(), shift.id), _sees_all(request)),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


@extend_schema(tags=TAGS)
class ShiftView(_PerMethod):
    codes = {"GET": "shift.use"}

    @extend_schema(operation_id="shifts_get", responses={200: ShiftOut})
    def get(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        return Response(_shift_out(shift, _sees_all(request), live=True))


@extend_schema(tags=TAGS)
class CashMovementsView(_PerMethod):
    codes = {"GET": "shift.use", "POST": "cash.move"}

    @extend_schema(operation_id="shifts_cash_moves", responses={200: CashMoveOut(many=True)})
    def get(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        moves = CashMovement.objects.filter(shift=shift).order_by("created_at", "id")
        return Response(CashMoveOut(moves, many=True).data)

    @extend_schema(
        operation_id="shifts_cash_move", request=CashMoveRequest, responses={201: CashMoveOut}
    )
    def post(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        body = _valid(CashMoveRequest, request.data)
        with _business_errors():
            movement = services.move_cash(
                _actor(request),
                shift,
                body["direction"],
                body["amount"],
                body["reason"],
                body.get("approval_id"),
            )
        return Response(CashMoveOut(movement).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class ShiftSummaryView(_PerMethod):
    codes = {"GET": "shift.use"}

    @extend_schema(operation_id="shifts_summary", responses={200: ShiftSummaryOut})
    def get(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        totals = services.shift_totals(shift)
        return Response(ShiftSummaryOut(shifts.summary(shift.opening_cash, totals)).data)


def _z_report_out(shift: Shift, report: ZReport) -> dict[str, Any]:
    data = {
        "shift_id": shift.id,
        "shop": shift.shop,
        "branch": shift.branch,
        "register": shift.register,
        "cashier": shift.user,
        "opened_at": shift.opened_at,
        "closed_at": shift.closed_at,
        "generated_at": report.generated_at,
        "summary": report.summary,
    }
    return ZReportOut(data).data


@extend_schema(tags=TAGS)
class ShiftCloseView(_PerMethod):
    codes = {"POST": "shift.use"}

    @extend_schema(
        operation_id="shifts_close", request=ShiftCloseRequest, responses={200: ShiftCloseOut}
    )
    def post(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        body = _valid(ShiftCloseRequest, request.data)
        with _business_errors():
            shift, report = services.close_shift(
                _actor(request), shift, body["counted_cash"], body["note"]
            )
        shift = _get(_shifts().select_related("shop"), shift.id)
        return Response(
            {"shift": _shift_out(shift, True), "z_report": _z_report_out(shift, report)}
        )


@extend_schema(tags=TAGS)
class ZReportView(_PerMethod):
    codes = {"GET": "shift.use"}

    @extend_schema(operation_id="shifts_z_report", responses={200: ZReportOut})
    def get(self, request: Request, shift_id: UUID) -> Response:
        shift = _own_or_all(request, shift_id)
        report = ZReport.objects.filter(shift=shift).first()
        if report is None:
            raise ApiError("NOT_FOUND", "The shift is still open.", status.HTTP_404_NOT_FOUND)
        return Response(_z_report_out(_get(_shifts().select_related("shop"), shift.id), report))


# ---- Approvals (API.md 4.2, D-083) ----------------------------------------------------------


@extend_schema(tags=["approvals"])
class ApprovalManagersView(_PerMethod):
    @extend_schema(
        operation_id="approvals_managers",
        parameters=[ManagersQuery],
        responses={200: ManagerOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        action = _valid(ManagersQuery, request.query_params)["action"]
        members = approvers(request.auth.branch_id, action, exclude_user_id=request.user.id)
        rows = [{"user_id": m.user_id, "full_name": m.user.full_name} for m in members]
        return Response(ManagerOut(rows, many=True).data)


@extend_schema(tags=["approvals"])
class ApprovalsView(_PerMethod):
    """`approvals.create`. Outside the request transaction (see urls.py): a wrong manager PIN
    must stay counted toward that manager's lockout (D-043)."""

    @extend_schema(
        operation_id="approvals_create", request=ApprovalRequest, responses={201: ApprovalOut}
    )
    def post(self, request: Request) -> Response:
        body = _valid(ApprovalRequest, request.data)
        try:
            with _business_errors():
                approval = services.create_approval(
                    shop_id=request.shop_id,
                    branch_id=request.auth.branch_id,
                    requested_by=request.user.id,
                    action=body["action"],
                    manager_user_id=body["manager_user_id"],
                    pin=body["pin"],
                    entity_type=body["entity_type"],
                    entity_id=body["entity_id"],
                    note=body["note"],
                    ip_address=client_ip(request),
                )
        except services.PinLocked as locked:
            raise ApiError(
                "AUTH_LOCKED",
                "Too many wrong PINs for this manager. Try again later.",
                status.HTTP_403_FORBIDDEN,
                {"locked_until": locked.locked_until.isoformat()},
            ) from None
        except services.InvalidCredentials:
            raise ApiError(
                "AUTH_INVALID_CREDENTIALS", "Wrong PIN.", status.HTTP_401_UNAUTHORIZED
            ) from None
        data = {"approval_id": approval.id, "expires_at": approval.expires_at}
        return Response(ApprovalOut(data).data, status=status.HTTP_201_CREATED)
