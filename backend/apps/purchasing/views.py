"""Suppliers and purchasing (API.md 4.13, B2-10; `supplier_payments.create` is B1-10's).
Suppliers are shop-wide; orders, receipts and returns belong to a branch and follow branch scope.
RLS keeps every query to the session's shop."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Prefetch, Q, QuerySet
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequirePermission
from apps.accounts.selectors import allowed_branch_ids, letterhead, shop_timezone
from apps.accounts.services import ApprovalRequired
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged
from apps.inventory.services import OutOfStock
from apps.purchasing import serializers as s
from apps.purchasing import services
from apps.purchasing.models import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseReturn,
    PurchaseReturnItem,
    Supplier,
    SupplierLedger,
    SupplierPayment,
)

TAGS = ["purchasing"]
SUPPLIER, PURCHASE, RECEIVE = "supplier.manage", "purchase.manage", "purchase.receive"


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None
    except services.ShiftRequired as exc:
        raise ApiError("SHIFT_REQUIRED", str(exc), status.HTTP_409_CONFLICT) from None
    except ApprovalRequired as exc:
        raise ApiError("APPROVAL_REQUIRED", str(exc), status.HTTP_403_FORBIDDEN) from None
    except OutOfStock as exc:
        raise ApiError(
            "OUT_OF_STOCK",
            str(exc),
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            {"variant_id": str(exc.variant_id), "available": str(exc.available)},
        ) from None


def _valid(serializer: type[serializers.Serializer], data: Any) -> dict[str, Any]:
    checked = serializer(data=data)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _who(request: Request) -> services.Who:
    auth = request.auth
    return services.Who(
        request.user.id, request.shop_id, auth.membership_id, auth.branch_id, client_ip(request)
    )


def _branch(request: Request) -> UUID:
    if request.auth.branch_id is None:
        raise ApiError("AUTH_CONTEXT_REQUIRED", "Choose a branch first.", 401)
    return request.auth.branch_id


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:  # other shops' rows are hidden by RLS, so they are "not found" too
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


def _in_branches(request: Request, rows: QuerySet[Any]) -> QuerySet[Any]:
    return rows.filter(branch_id__in=allowed_branch_ids(request.auth.membership_id))


def _days(request: Request, rows: QuerySet[Any], field: str, query: dict[str, Any]) -> Any:
    """`date_from` / `date_to` are days in the shop's time zone, both inclusive."""
    tz = shop_timezone(request.shop_id)
    start: date | None = query.get("date_from")
    end: date | None = query.get("date_to")
    if start is not None:
        rows = rows.filter(**{f"{field}__gte": datetime.combine(start, time.min, tz)})
    if end is not None:
        rows = rows.filter(
            **{f"{field}__lt": datetime.combine(end + timedelta(days=1), time.min, tz)}
        )
    return rows


def _page(
    view: APIView, request: Request, rows: QuerySet[Any], out: Any, paging: Any = None
) -> Response:
    paginator = (paging or NewestFirstCursorPagination)()
    page = paginator.paginate_queryset(rows, request, view=view) or []
    return paginator.get_paginated_response([out(r) for r in page])


class _PerMethod(APIView):
    codes: dict[str, str] = {}

    def get_permissions(self) -> list[BasePermission]:
        return [RequirePermission.of(self.codes[self.request.method or "GET"])()]


def _ref(obj: Any, name: str = "name") -> dict[str, Any]:
    return {"id": obj.id, "name": getattr(obj, name)}


def _variant(v: Any) -> dict[str, Any]:
    product = v.product
    return {
        "id": v.id,
        "sku": v.sku,
        "name": f"{product.name} - {v.name}" if v.name else product.name,
    }


# ---- Suppliers ----------------------------------------------------------------------------------


class _ByName(NewestFirstCursorPagination):
    ordering = ("name", "id")


def _supplier_out(supplier: Supplier) -> dict[str, Any]:
    return dict(s.SupplierOut(supplier).data)


@extend_schema(tags=TAGS)
class SuppliersView(_PerMethod):
    codes = {"GET": SUPPLIER, "POST": SUPPLIER}

    @extend_schema(
        operation_id="suppliers_list",
        parameters=[s.SupplierQuery, *CURSOR_PARAMS],
        responses={200: paged(s.SupplierOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.SupplierQuery, request.query_params)
        rows = Supplier.objects.all()
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        if query.get("has_payable") is not None:
            rows = (
                rows.filter(payable_balance__gt=0)
                if query["has_payable"]
                else rows.exclude(payable_balance__gt=0)
            )
        if query.get("q"):
            q = query["q"].strip()
            rows = rows.filter(
                Q(name__icontains=q) | Q(phone__icontains=q) | Q(contact_person__icontains=q)
            )
        return _page(self, request, rows, _supplier_out, _ByName)

    @extend_schema(
        operation_id="suppliers_create", request=s.SupplierIn, responses={201: s.SupplierOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.SupplierIn, request.data)
        supplier = services.save_supplier(_who(request), None, data)
        return Response(_supplier_out(supplier), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class SupplierView(_PerMethod):
    codes = {"GET": SUPPLIER, "PATCH": SUPPLIER}

    @extend_schema(operation_id="suppliers_get", responses={200: s.SupplierOut})
    def get(self, request: Request, supplier_id: UUID) -> Response:
        return Response(_supplier_out(_get(Supplier.objects.all(), supplier_id)))

    @extend_schema(
        operation_id="suppliers_update", request=s.SupplierPatch, responses={200: s.SupplierOut}
    )
    def patch(self, request: Request, supplier_id: UUID) -> Response:
        supplier = _get(Supplier.objects.all(), supplier_id)
        data = _valid(s.SupplierPatch, request.data)
        return Response(_supplier_out(services.save_supplier(_who(request), supplier, data)))


@extend_schema(tags=TAGS)
class SupplierLedgerView(APIView):
    permission_classes = [RequirePermission.of(SUPPLIER)]

    @extend_schema(
        operation_id="suppliers_ledger",
        parameters=[s.DateRangeQuery, *CURSOR_PARAMS],
        responses={200: paged(s.SupplierLedgerOut)},
    )
    def get(self, request: Request, supplier_id: UUID) -> Response:
        _get(Supplier.objects.all(), supplier_id)
        query = _valid(s.DateRangeQuery, request.query_params)
        rows = _days(
            request, SupplierLedger.objects.filter(supplier_id=supplier_id), "created_at", query
        )
        return _page(self, request, rows, lambda r: s.SupplierLedgerOut(r).data)


class _ByPaidAt(NewestFirstCursorPagination):
    ordering = ("-paid_at", "-id")


@extend_schema(tags=TAGS)
class SupplierPaymentsView(APIView):
    permission_classes = [RequirePermission.of(SUPPLIER)]

    @extend_schema(
        operation_id="supplier_payments_create",
        request=s.SupplierPaymentIn,
        responses={
            201: s.SupplierPaymentCreatedOut,
            200: OpenApiResponse(s.SupplierPaymentCreatedOut, "Repeated client_request_id"),
        },
    )
    def post(self, request: Request, supplier_id: UUID) -> Response:
        supplier = _get(Supplier.objects.all(), supplier_id)
        data = _valid(s.SupplierPaymentIn, request.data)
        branch_id = data.get("branch_id") or _branch(request)
        if branch_id not in allowed_branch_ids(request.auth.membership_id):
            raise serializers.ValidationError({"branch_id": ["You do not work in this branch."]})
        with _errors():
            payment, created = services.create_payment(
                _who(request),
                supplier,
                branch_id=branch_id,
                client_request_id=data["client_request_id"],
                amount=data["amount"],
                payment_method_id=data["payment_method_id"],
                reference=data.get("reference", ""),
                from_drawer=data["from_drawer"],
                approval_id=data.get("approval_id"),
            )
        after = (
            SupplierLedger.objects.filter(supplier_payment=payment)
            .values_list("balance_after", flat=True)
            .first()
        )
        out = {"id": payment.id, "amount": payment.amount, "payable_balance_after": after}
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(s.SupplierPaymentCreatedOut(out).data, status=code)

    @extend_schema(
        operation_id="supplier_payments_list",
        parameters=CURSOR_PARAMS,
        responses={200: paged(s.SupplierPaymentOut)},
    )
    def get(self, request: Request, supplier_id: UUID) -> Response:
        _get(Supplier.objects.all(), supplier_id)
        rows = SupplierPayment.objects.filter(supplier_id=supplier_id).select_related(
            "payment_method"
        )

        def out(p: SupplierPayment) -> dict[str, Any]:
            data = {
                "id": p.id,
                "amount": p.amount,
                "method": p.payment_method.code,
                "reference": p.reference,
                "paid_at": p.paid_at,
            }
            return dict(s.SupplierPaymentOut(data).data)

        return _page(self, request, rows, out, _ByPaidAt)


# ---- Purchase orders ----------------------------------------------------------------------------


def _orders() -> QuerySet[PurchaseOrder]:
    return PurchaseOrder.objects.select_related("branch", "supplier").prefetch_related(
        Prefetch(
            "items",
            PurchaseOrderItem.objects.select_related("variant__product", "unit").order_by(
                "line_no"
            ),
        )
    )


def _po_lines(order: PurchaseOrder) -> list[dict[str, Any]]:
    return [
        {
            "id": i.id,
            "variant": _variant(i.variant),
            "unit": {"id": i.unit.id, "code": i.unit.code},
            "qty_ordered": i.qty_ordered,
            "qty_received": i.qty_received,
            "unit_cost": i.unit_cost,
            "line_total": services.money(i.qty_ordered * i.unit_cost),
        }
        for i in order.items.all()
    ]


def _po_out(order_id: UUID) -> dict[str, Any]:
    order = _orders().get(id=order_id)
    data = {
        "id": order.id,
        "po_no": order.po_no,
        "status": order.status,
        "branch": _ref(order.branch),
        "supplier": _ref(order.supplier),
        "order_date": order.order_date,
        "expected_date": order.expected_date,
        "total": order.total,
        "note": order.note,
        "items": _po_lines(order),
        "created_at": order.created_at,
    }
    return dict(s.POOut(data).data)


@extend_schema(tags=TAGS)
class PurchaseOrdersView(_PerMethod):
    codes = {"GET": PURCHASE, "POST": PURCHASE}

    @extend_schema(
        operation_id="purchase_orders_list",
        parameters=[s.POQuery, *CURSOR_PARAMS],
        responses={200: paged(s.POOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.POQuery, request.query_params)
        rows = _in_branches(request, _orders())
        for key in ("supplier_id", "status"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        if query.get("date_from"):
            rows = rows.filter(order_date__gte=query["date_from"])
        if query.get("date_to"):
            rows = rows.filter(order_date__lte=query["date_to"])
        return _page(self, request, rows, lambda o: _po_out(o.id))

    @extend_schema(operation_id="purchase_orders_create", request=s.POIn, responses={201: s.POOut})
    def post(self, request: Request) -> Response:
        data = _valid(s.POIn, request.data)
        with _errors():
            order = services.create_po(_who(request), _branch(request), data)
        return Response(_po_out(order.id), status=status.HTTP_201_CREATED)


def _visible_po(request: Request, order_id: UUID) -> PurchaseOrder:
    order: PurchaseOrder = _get(_in_branches(request, PurchaseOrder.objects.all()), order_id)
    return order


@extend_schema(tags=TAGS)
class PurchaseOrderView(_PerMethod):
    codes = {"GET": PURCHASE, "PATCH": PURCHASE}

    @extend_schema(operation_id="purchase_orders_get", responses={200: s.POOut})
    def get(self, request: Request, order_id: UUID) -> Response:
        return Response(_po_out(_visible_po(request, order_id).id))

    @extend_schema(
        operation_id="purchase_orders_update", request=s.POPatch, responses={200: s.POOut}
    )
    def patch(self, request: Request, order_id: UUID) -> Response:
        order = _visible_po(request, order_id)
        data = _valid(s.POPatch, request.data)
        with _errors():
            services.update_po(_who(request), order, data)
        return Response(_po_out(order.id))


@extend_schema(tags=TAGS)
class PurchaseOrderSendView(APIView):
    permission_classes = [RequirePermission.of(PURCHASE)]

    @extend_schema(operation_id="purchase_orders_send", request=None, responses={200: s.POOut})
    def post(self, request: Request, order_id: UUID) -> Response:
        order = _visible_po(request, order_id)
        with _errors():
            services.send_po(_who(request), order)
        return Response(_po_out(order.id))


@extend_schema(tags=TAGS)
class PurchaseOrderCancelView(APIView):
    permission_classes = [RequirePermission.of(PURCHASE)]

    @extend_schema(operation_id="purchase_orders_cancel", request=None, responses={200: s.POOut})
    def post(self, request: Request, order_id: UUID) -> Response:
        order = _visible_po(request, order_id)
        with _errors():
            services.cancel_po(_who(request), order)
        return Response(_po_out(order.id))


@extend_schema(tags=TAGS)
class PurchaseOrderPrintView(APIView):
    permission_classes = [RequirePermission.of(PURCHASE)]

    @extend_schema(
        operation_id="purchase_orders_print",
        responses={200: s.POPrintOut},
        description="Printable order data in English (D-040); lines are in the unit ordered.",
    )
    def get(self, request: Request, order_id: UUID) -> Response:
        order = _orders().get(id=_visible_po(request, order_id).id)
        head = letterhead(request.shop_id, order.branch_id)
        supplier = order.supplier
        data = {
            **head,
            "supplier": {
                "name": supplier.name,
                "contact_person": supplier.contact_person,
                "phone": supplier.phone,
                "address": supplier.address,
                "bin_number": supplier.bin_number,
            },
            "po_no": order.po_no,
            "status": order.status,
            "order_date": order.order_date,
            "expected_date": order.expected_date,
            "lines": _po_lines(order),
            "total": order.total,
            "note": order.note,
        }
        return Response(s.POPrintOut(data).data)


# ---- Goods receipts -----------------------------------------------------------------------------


def _receipts() -> QuerySet[GoodsReceipt]:
    return GoodsReceipt.objects.select_related(
        "branch", "supplier", "received_by"
    ).prefetch_related(
        Prefetch(
            "items",
            GoodsReceiptItem.objects.select_related("variant__product", "unit").order_by("line_no"),
        )
    )


def _gr_out(receipt: GoodsReceipt) -> dict[str, Any]:
    data = {
        "id": receipt.id,
        "receipt_no": receipt.receipt_no,
        "branch": _ref(receipt.branch),
        "supplier": _ref(receipt.supplier),
        "purchase_order_id": receipt.purchase_order_id,
        "supplier_invoice_no": receipt.supplier_invoice_no,
        "subtotal": receipt.subtotal,
        "discount_total": receipt.discount_total,
        "sd_total": receipt.sd_total,
        "vat_total": receipt.vat_total,
        "total": receipt.total,
        "received_by": _ref(receipt.received_by, "full_name"),
        "received_at": receipt.received_at,
        "items": [
            {
                "id": i.id,
                "variant": _variant(i.variant),
                "unit": {"id": i.unit.id, "code": i.unit.code},
                "purchase_order_item_id": i.purchase_order_item_id,
                "batch_id": i.batch_id,
                "batch_no": i.batch_no,
                "expiry_date": i.expiry_date,
                "quantity": i.quantity,
                "base_quantity": i.base_quantity,
                "unit_cost": i.unit_cost,
                "line_total": i.line_total,
                "landed_unit_cost": i.landed_unit_cost,
            }
            for i in receipt.items.all()
        ],
    }
    return dict(s.GROut(data).data)


class _ByReceivedAt(NewestFirstCursorPagination):
    ordering = ("-received_at", "-id")


@extend_schema(tags=TAGS)
class GoodsReceiptsView(_PerMethod):
    codes = {"GET": RECEIVE, "POST": RECEIVE}

    @extend_schema(
        operation_id="goods_receipts_list",
        parameters=[s.GRQuery, *CURSOR_PARAMS],
        responses={200: paged(s.GROut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.GRQuery, request.query_params)
        rows = _in_branches(request, _receipts())
        for key in ("supplier_id", "purchase_order_id"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        rows = _days(request, rows, "received_at", query)
        return _page(self, request, rows, _gr_out, _ByReceivedAt)

    @extend_schema(
        operation_id="goods_receipts_create",
        request=s.GRIn,
        responses={201: s.GROut, 200: OpenApiResponse(s.GROut, "Repeated client_request_id")},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.GRIn, request.data)
        key = data.pop("client_request_id")
        with _errors():
            receipt, created = services.create_receipt(_who(request), _branch(request), key, data)
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(_gr_out(_receipts().get(id=receipt.id)), status=code)


@extend_schema(tags=TAGS)
class GoodsReceiptView(APIView):
    permission_classes = [RequirePermission.of(RECEIVE)]

    @extend_schema(operation_id="goods_receipts_get", responses={200: s.GROut})
    def get(self, request: Request, receipt_id: UUID) -> Response:
        return Response(_gr_out(_get(_in_branches(request, _receipts()), receipt_id)))


# ---- Purchase returns ---------------------------------------------------------------------------


def _returns() -> QuerySet[PurchaseReturn]:
    return PurchaseReturn.objects.select_related(
        "branch", "supplier", "created_by"
    ).prefetch_related(
        Prefetch(
            "items",
            PurchaseReturnItem.objects.select_related("variant__product").order_by("line_no"),
        )
    )


def _pr_out(pr: PurchaseReturn) -> dict[str, Any]:
    data = {
        "id": pr.id,
        "return_no": pr.return_no,
        "branch": _ref(pr.branch),
        "supplier": _ref(pr.supplier),
        "goods_receipt_id": pr.goods_receipt_id,
        "total": pr.total,
        "reason": pr.reason,
        "created_by": _ref(pr.created_by, "full_name"),
        "created_at": pr.created_at,
        "items": [
            {
                "id": i.id,
                "variant": _variant(i.variant),
                "batch_id": i.batch_id,
                "quantity": i.quantity,
                "unit_cost": i.unit_cost,
            }
            for i in pr.items.all()
        ],
    }
    return dict(s.PROut(data).data)


@extend_schema(tags=TAGS)
class PurchaseReturnsView(_PerMethod):
    codes = {"GET": PURCHASE, "POST": PURCHASE}

    @extend_schema(
        operation_id="purchase_returns_list",
        parameters=[s.PRQuery, *CURSOR_PARAMS],
        responses={200: paged(s.PROut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.PRQuery, request.query_params)
        rows = _in_branches(request, _returns())
        if query.get("supplier_id"):
            rows = rows.filter(supplier_id=query["supplier_id"])
        rows = _days(request, rows, "created_at", query)
        return _page(self, request, rows, _pr_out)

    @extend_schema(operation_id="purchase_returns_create", request=s.PRIn, responses={201: s.PROut})
    def post(self, request: Request) -> Response:
        data = _valid(s.PRIn, request.data)
        approval_id = data.pop("approval_id", None)
        with _errors():
            pr = services.create_return(_who(request), _branch(request), data, approval_id)
        return Response(_pr_out(_returns().get(id=pr.id)), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class PurchaseReturnView(APIView):
    permission_classes = [RequirePermission.of(PURCHASE)]

    @extend_schema(operation_id="purchase_returns_get", responses={200: s.PROut})
    def get(self, request: Request, return_id: UUID) -> Response:
        return Response(_pr_out(_get(_in_branches(request, _returns()), return_id)))
