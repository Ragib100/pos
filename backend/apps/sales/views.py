"""Sales and payments (API.md 4.8, B1-05; `sales.list` and `sales.get` come with B2-05). Shop,
branch and register come from the session (rule 2); RLS keeps every query to the session's shop."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Prefetch, Q
from django.db.models.functions import Coalesce
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import HasShopContext, RequireAnyPermission, RequirePermission
from apps.accounts.selectors import (
    allowed_branch_ids,
    discount_limit,
    needs_approval,
    role_allows,
    shop_timezone,
)
from apps.accounts.services import ApprovalRequired
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import (
    CURSOR_PARAMS,
    PAGE_PARAMS,
    NewestFirstCursorPagination,
    SmallListPagination,
    paged,
)
from apps.customers.selectors import customer_exists
from apps.inventory.services import Conflict as StockConflict
from apps.inventory.services import InvalidInput as StockInvalid
from apps.inventory.services import OutOfStock
from apps.sales import bill, services
from apps.sales import serializers as s
from apps.sales.models import (
    Expense,
    ExpenseCategory,
    Payment,
    PaymentMethod,
    Sale,
    SaleItem,
)

TAGS = ["sales"]
UNPROCESSABLE = status.HTTP_422_UNPROCESSABLE_ENTITY


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except StockInvalid as exc:  # the stock service's own checks, as a fallback (B2-05)
        field = exc.field if exc.field.startswith("lines") else f"lines.{exc.field}"
        raise serializers.ValidationError({field: [str(exc)]}) from None
    except (services.Conflict, StockConflict) as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None
    except services.ShiftRequired as exc:
        raise ApiError("SHIFT_REQUIRED", str(exc), status.HTTP_409_CONFLICT) from None
    except services.PaymentNotComplete as exc:
        raise ApiError(
            "PAYMENT_NOT_COMPLETE",
            str(exc),
            UNPROCESSABLE,
            {"grand_total": str(exc.grand_total), "paid": str(exc.paid)},
        ) from None
    except services.CouponInvalid as exc:
        raise ApiError("COUPON_INVALID", str(exc), UNPROCESSABLE) from None
    except services.NotVoidable as exc:
        raise ApiError("SALE_NOT_VOIDABLE", str(exc), UNPROCESSABLE) from None
    except OutOfStock as exc:
        raise ApiError(
            "OUT_OF_STOCK",
            str(exc),
            UNPROCESSABLE,
            {"variant_id": str(exc.variant_id), "available": str(exc.available)},
        ) from None
    except ApprovalRequired as exc:
        raise ApiError("APPROVAL_REQUIRED", str(exc), status.HTTP_403_FORBIDDEN) from None


def _valid(serializer: type[serializers.Serializer], data: Any) -> dict[str, Any]:
    checked = serializer(data=data)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _seller(request: Request) -> services.Seller:
    auth = request.auth
    if auth.branch_id is None:
        raise ApiError("AUTH_CONTEXT_REQUIRED", "Choose a branch first.", 401)
    member = auth.membership_id
    return services.Seller(
        user_id=request.user.id,
        shop_id=request.shop_id,
        membership_id=member,
        branch_id=auth.branch_id,
        register_id=auth.register_id,
        can_override_price=role_allows(member, "sale.price_override"),
        discount_limit=discount_limit(member),
        void_needs_approval=not role_allows(member, "sale.void")
        or needs_approval(member, "sale.void"),
        ip_address=client_ip(request),
    )


def _discount(data: dict[str, Any] | None) -> bill.Discount | None:
    return bill.Discount(data["type"], data["value"]) if data else None


def _lines(data: list[dict[str, Any]]) -> list[services.LineRequest]:
    return [
        services.LineRequest(
            variant_id=line["variant_id"],
            unit_id=line["unit_id"],
            quantity=line["quantity"],
            batch_id=line.get("batch_id"),
            discount=_discount(line.get("discount")),
            unit_price=line.get("unit_price"),
        )
        for line in data
    ]


def _payments(data: list[dict[str, Any]]) -> list[services.PaymentRequest]:
    out = []
    for i, p in enumerate(data):
        if p.get("gift_card_code") or p.get("points"):
            raise serializers.ValidationError(
                {f"payments[{i}]": ["Gift cards and loyalty points are not available yet."]}
            )
        out.append(
            services.PaymentRequest(
                payment_method_id=p["payment_method_id"],
                amount=p["amount"],
                tendered=p.get("tendered"),
                transaction_ref=p.get("transaction_ref", ""),
                confirmed=p.get("confirmed", False),
            )
        )
    return out


def _bill_args(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "bill_discount": _discount(data.get("bill_discount")),
        "customer_id": data.get("customer_id"),
        "coupon_code": data.get("coupon_code", ""),
    }


def _ref(obj: Any, name: str = "name") -> dict[str, Any] | None:
    return None if obj is None else {"id": obj.id, "name": getattr(obj, name)}


def _line_out(item: SaleItem) -> dict[str, Any]:
    return {
        "id": item.id,
        "variant_id": item.variant_id,
        "name": item.name_snapshot,
        "name_bn": item.name_bn_snapshot,
        "sku": item.sku_snapshot,
        "unit": {"id": item.unit.id, "code": item.unit.code},
        "quantity": item.quantity,
        "unit_price": item.unit_price,
        "discount_amount": item.discount_amount,
        "tax_type": item.tax_type,
        "sd_percent": item.sd_percent,
        "sd_amount": item.sd_amount,
        "tax_rate_percent": item.tax_rate_percent,
        "tax_amount": item.tax_amount,
        "line_total": item.line_total,
        "batch": (
            None
            if item.batch is None
            else {
                "id": item.batch.id,
                "batch_no": item.batch.batch_no,
                "expiry_date": item.batch.expiry_date,
            }
        ),
        "promotions": [],
    }


def _payment_out(p: Payment) -> dict[str, Any]:
    return {
        "id": p.id,
        "method": p.payment_method.code,
        "direction": p.direction,
        "amount": p.amount,
        "tendered": p.tendered,
        "transaction_ref": p.transaction_ref,
        "verification_status": p.verification_status,
        "paid_at": p.paid_at,
        "sale_id": p.sale_id,
        "failed_at": p.failed_at,
        "failure_reason": p.failure_reason,
    }


def sale_out(sale_id: UUID) -> dict[str, Any]:
    """The Sale object of API.md section 5."""
    sale = (
        Sale.objects.select_related("branch", "register", "cashier", "voided_by", "customer")
        .prefetch_related(
            Prefetch(
                "items",
                SaleItem.objects.select_related("unit", "batch").order_by("line_no"),
            ),
            Prefetch(
                "payments",
                Payment.objects.select_related("payment_method").order_by("paid_at", "id"),
            ),
        )
        .get(id=sale_id)
    )
    buyer = None
    if sale.buyer_name or sale.buyer_address or sale.buyer_bin:
        buyer = {"name": sale.buyer_name, "address": sale.buyer_address, "bin": sale.buyer_bin}
    data = {
        "id": sale.id,
        "bill_no": sale.bill_no,
        "status": sale.status,
        "branch": _ref(sale.branch),
        "register": _ref(sale.register),
        "shift_id": sale.shift_id,
        "cashier": _ref(sale.cashier, "full_name"),
        "customer": _ref(sale.customer),
        "lines": [_line_out(i) for i in sale.items.all()],
        "subtotal": sale.subtotal,
        "discount_total": sale.discount_total,
        "sd_total": sale.sd_total,
        "tax_total": sale.tax_total,
        "service_charge": sale.service_charge,
        "grand_total": sale.grand_total,
        "paid_total": sale.paid_total,
        "change_given": sale.change_given,
        "due_amount": sale.due_amount,
        "payments": [_payment_out(p) for p in sale.payments.all()],
        "coupon_code": None,
        "promotions": [],
        "buyer": buyer,
        "print_count": sale.print_count,
        "note": sale.note,
        "sold_at": sale.sold_at,
        "voided_by": _ref(sale.voided_by, "full_name"),
        "voided_at": sale.voided_at,
        "void_reason": sale.void_reason,
    }
    return dict(s.SaleOut(data).data)


def visible_sales(request: Request) -> Any:
    """Sales the member may see (API.md 4.8, D-098): their branches only; without
    `sale.view_all` their own sales, plus the held bills of their session's branch so any
    cashier there can recall one."""
    rows = Sale.objects.filter(branch_id__in=allowed_branch_ids(request.auth.membership_id))
    if not role_allows(request.auth.membership_id, "sale.view_all"):
        own = Q(cashier_id=request.user.id)
        if request.auth.branch_id is not None:
            own |= Q(status=Sale.Status.HELD, branch_id=request.auth.branch_id)
        rows = rows.filter(own)
    return rows


def _visible_sale(request: Request, sale_id: UUID) -> Sale:
    """A sale in a branch the member may use (API.md 2: branch scope)."""
    sale = (
        Sale.objects.filter(
            id=sale_id, branch_id__in=allowed_branch_ids(request.auth.membership_id)
        )
        .only("id")
        .first()
    )
    if sale is None:
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return sale


# ---- Payment methods --------------------------------------------------------------------------


def _method_out(m: PaymentMethod) -> dict[str, Any]:
    return dict(s.PaymentMethodOut(m).data)


@extend_schema(tags=TAGS)
class PaymentMethodsView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "GET":
            return [HasShopContext()]
        return [RequirePermission.of("shop.settings.update")()]

    @extend_schema(
        operation_id="payment_methods_list",
        parameters=[s.PaymentMethodQuery, *PAGE_PARAMS],
        responses={200: paged(s.PaymentMethodOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.PaymentMethodQuery, request.query_params)
        rows = PaymentMethod.objects.order_by("created_at", "id")
        if query.get("is_active") is not None:
            rows = rows.filter(is_active=query["is_active"])
        paginator = SmallListPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response([_method_out(m) for m in page])

    @extend_schema(
        operation_id="payment_methods_create",
        request=s.PaymentMethodIn,
        responses={201: s.PaymentMethodOut},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.PaymentMethodIn, request.data)
        with _errors():
            method = services.save_payment_method(request.shop_id, None, data)
        return Response(_method_out(method), status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class PaymentMethodView(APIView):
    permission_classes = [RequirePermission.of("shop.settings.update")]

    @extend_schema(
        operation_id="payment_methods_update",
        request=s.PaymentMethodPatch,
        responses={200: s.PaymentMethodOut},
    )
    def patch(self, request: Request, method_id: UUID) -> Response:
        method = PaymentMethod.objects.filter(id=method_id).first()
        if method is None:
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        data = _valid(s.PaymentMethodPatch, request.data)
        with _errors():
            method = services.save_payment_method(request.shop_id, method, data)
        return Response(_method_out(method))


# ---- Sales ------------------------------------------------------------------------------------


@extend_schema(tags=TAGS)
class SalePreviewView(APIView):
    permission_classes = [RequirePermission.of("sale.create")]

    @extend_schema(operation_id="sales_preview", request=s.PreviewIn, responses={200: s.PreviewOut})
    def post(self, request: Request) -> Response:
        data = _valid(s.PreviewIn, request.data)
        with _errors():
            priced = services.price(_seller(request), _lines(data["lines"]), **_bill_args(data))
        t = priced.totals
        lines = []
        for line in priced.lines:
            r = line.result
            unit = line.variant.units[line.request.unit_id]
            lines.append(
                {
                    "variant_id": line.variant.id,
                    "name": line.variant.name,
                    "name_bn": line.variant.name_bn,
                    "sku": line.variant.sku,
                    "unit": {"id": unit.id, "code": unit.code},
                    "quantity": line.request.quantity,
                    "unit_price": bill.money(line.unit_price),
                    "discount_amount": r.discount_amount,
                    "tax_type": line.variant.tax.tax_type,
                    "sd_percent": line.variant.tax.sd_percent,
                    "sd_amount": r.sd_amount,
                    "tax_rate_percent": line.variant.tax.rate_percent,
                    "tax_amount": r.tax_amount,
                    "line_total": r.line_total,
                    "promotions": [],
                }
            )
        out = {
            "lines": lines,
            "subtotal": t.subtotal,
            "discount_total": t.discount_total,
            "sd_total": t.sd_total,
            "tax_total": t.tax_total,
            "service_charge": t.service_charge,
            "grand_total": t.grand_total,
            "warnings": priced.warnings,
        }
        return Response(s.PreviewOut(out).data)


@extend_schema(tags=TAGS)
class SalesView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "GET":
            return [RequireAnyPermission.of("sale.create", "sale.view_all")()]
        return [RequirePermission.of("sale.create")()]

    @extend_schema(
        operation_id="sales_list",
        parameters=[s.SaleQuery, *CURSOR_PARAMS],
        responses={200: paged(s.SaleSummaryOut)},
        description="Newest first (by when the bill was started). Held bills have no bill "
        "number and no sale time yet.",
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.SaleQuery, request.query_params)
        rows = visible_sales(request).select_related("customer", "cashier")
        for key in ("status", "bill_no", "branch_id", "cashier_id", "customer_id", "shift_id"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        if query["mine"]:
            rows = rows.filter(cashier_id=request.user.id)
        if query.get("q"):
            q = query["q"].strip()
            rows = rows.filter(
                Q(bill_no__icontains=q)
                | Q(customer__name__icontains=q)
                | Q(customer__phone__contains=q)
            )
        tz = shop_timezone(request.shop_id)
        day = Coalesce("sold_at", "created_at")
        rows = rows.annotate(day_at=day)
        if query.get("date_from"):
            rows = rows.filter(day_at__gte=datetime.combine(query["date_from"], time.min, tz))
        if query.get("date_to"):
            end = datetime.combine(query["date_to"] + timedelta(days=1), time.min, tz)
            rows = rows.filter(day_at__lt=end)
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response([sale_summary(row) for row in page])

    @extend_schema(
        operation_id="sales_create",
        request=s.SaleCreateIn,
        responses={201: s.SaleOut, 200: OpenApiResponse(s.SaleOut, "Repeated client_request_id")},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.SaleCreateIn, request.data)
        buyer = data.get("buyer") or {}
        with _errors():
            sale, created = services.create_sale(
                _seller(request),
                client_request_id=data["client_request_id"],
                status=data["status"],
                lines=_lines(data["lines"]),
                payments=_payments(data.get("payments", [])),
                buyer=services.Buyer(
                    buyer.get("name", ""), buyer.get("address", ""), buyer.get("bin", "")
                ),
                note=data.get("note", ""),
                approval_id=data.get("approval_id"),
                **_bill_args(data),
            )
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(sale_out(sale.id), status=code)


@extend_schema(tags=TAGS)
class SaleView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "GET":
            return [RequireAnyPermission.of("sale.create", "sale.view_all")()]
        return [RequirePermission.of("sale.create")()]

    @extend_schema(operation_id="sales_get", responses={200: s.SaleOut})
    def get(self, request: Request, sale_id: UUID) -> Response:
        if not visible_sales(request).filter(id=sale_id).exists():
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        return Response(sale_out(sale_id))

    @extend_schema(
        operation_id="sales_update_held", request=s.SaleUpdateIn, responses={200: s.SaleOut}
    )
    def put(self, request: Request, sale_id: UUID) -> Response:
        _visible_sale(request, sale_id)
        data = _valid(s.SaleUpdateIn, request.data)
        with _errors():
            sale = services.update_held(
                _seller(request),
                sale_id,
                lines=_lines(data["lines"]),
                note=data.get("note", ""),
                approval_id=data.get("approval_id"),
                **_bill_args(data),
            )
        return Response(sale_out(sale.id))

    @extend_schema(operation_id="sales_discard_held", responses={204: None})
    def delete(self, request: Request, sale_id: UUID) -> Response:
        _visible_sale(request, sale_id)
        with _errors():
            services.discard_held(sale_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class SaleCompleteView(APIView):
    permission_classes = [RequirePermission.of("sale.create")]

    @extend_schema(
        operation_id="sales_complete", request=s.SaleCompleteIn, responses={200: s.SaleOut}
    )
    def post(self, request: Request, sale_id: UUID) -> Response:
        _visible_sale(request, sale_id)
        data = _valid(s.SaleCompleteIn, request.data)
        with _errors():
            sale = services.complete_held(_seller(request), sale_id, _payments(data["payments"]))
        return Response(sale_out(sale.id))


@extend_schema(tags=TAGS)
class SaleVoidView(APIView):
    permission_classes = [RequirePermission.of("sale.create")]

    @extend_schema(operation_id="sales_void", request=s.VoidIn, responses={200: s.SaleOut})
    def post(self, request: Request, sale_id: UUID) -> Response:
        _visible_sale(request, sale_id)
        data = _valid(s.VoidIn, request.data)
        with _errors():
            sale = services.void_sale(
                _seller(request), sale_id, data["reason"], data.get("approval_id")
            )
        return Response(sale_out(sale.id))


@extend_schema(tags=TAGS)
class PaymentView(APIView):
    permission_classes = [RequirePermission.of("sale.create")]

    @extend_schema(
        operation_id="payments_update", request=s.PaymentFailIn, responses={200: s.FailedPaymentOut}
    )
    def patch(self, request: Request, payment_id: UUID) -> Response:
        visible = Payment.objects.filter(
            id=payment_id, branch_id__in=allowed_branch_ids(request.auth.membership_id)
        ).exists()
        if not visible:
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        data = _valid(s.PaymentFailIn, request.data)
        with _errors():
            services.fail_payment(_seller(request), payment_id, data["reason"], data["approval_id"])
        payment = Payment.objects.select_related("payment_method").get(id=payment_id)
        return Response(s.FailedPaymentOut(_payment_out(payment)).data)


# ---- A customer's purchases (API.md 4.11 customers.sales, B2-08) -------------------------------


class _BySoldAt(NewestFirstCursorPagination):
    ordering = ("-sold_at", "-id")


def sale_summary(sale: Sale) -> dict[str, Any]:
    data = {
        "id": sale.id,
        "bill_no": sale.bill_no,
        "status": sale.status,
        "grand_total": sale.grand_total,
        "paid_total": sale.paid_total,
        "due_amount": sale.due_amount,
        "customer": _ref(sale.customer),
        "cashier": _ref(sale.cashier, "full_name"),
        "sold_at": sale.sold_at,
    }
    return dict(s.SaleSummaryOut(data).data)


@extend_schema(tags=["customers"])
class CustomerSalesView(APIView):
    permission_classes = [RequirePermission.of("customer.view")]

    @extend_schema(
        operation_id="customers_sales",
        parameters=CURSOR_PARAMS,
        responses={200: paged(s.SaleSummaryOut)},
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        if not customer_exists(customer_id):
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        rows = (
            Sale.objects.filter(
                customer_id=customer_id,
                branch_id__in=allowed_branch_ids(request.auth.membership_id),
            )
            .exclude(status=Sale.Status.HELD)
            .select_related("customer", "cashier")
        )
        paginator = _BySoldAt()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response([sale_summary(row) for row in page])


# ---- Expenses (API.md 4.15, B1-12) ---------------------------------------------------------------


def _spender(request: Request) -> services.Spender:
    return services.Spender(
        request.user.id, request.shop_id, request.auth.branch_id, client_ip(request)
    )


def _allowed_branch(request: Request, branch_id: UUID) -> None:
    if branch_id not in allowed_branch_ids(request.auth.membership_id):
        raise serializers.ValidationError({"branch_id": ["You do not work in this branch."]})


@extend_schema(tags=["expenses"])
class ExpenseCategoriesView(APIView):
    permission_classes = [RequirePermission.of("expense.manage")]

    @extend_schema(
        operation_id="expense_categories_list",
        parameters=PAGE_PARAMS,
        responses={200: paged(s.ExpenseCategoryOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        paginator = SmallListPagination()
        rows = ExpenseCategory.objects.order_by("name", "id")
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(s.ExpenseCategoryOut(page, many=True).data)

    @extend_schema(
        operation_id="expense_categories_create",
        request=s.ExpenseCategoryIn,
        responses={201: s.ExpenseCategoryOut},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.ExpenseCategoryIn, request.data)
        with _errors():
            category = services.save_expense_category(request.shop_id, None, data)
        return Response(s.ExpenseCategoryOut(category).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["expenses"])
class ExpenseCategoryView(APIView):
    permission_classes = [RequirePermission.of("expense.manage")]

    def _category(self, category_id: UUID) -> ExpenseCategory:
        category = ExpenseCategory.objects.filter(id=category_id).first()
        if category is None:
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        return category

    @extend_schema(
        operation_id="expense_categories_update",
        request=s.ExpenseCategoryPatch,
        responses={200: s.ExpenseCategoryOut},
    )
    def patch(self, request: Request, category_id: UUID) -> Response:
        category = self._category(category_id)
        data = _valid(s.ExpenseCategoryPatch, request.data)
        with _errors():
            category = services.save_expense_category(request.shop_id, category, data)
        return Response(s.ExpenseCategoryOut(category).data)

    @extend_schema(operation_id="expense_categories_delete", responses={204: None})
    def delete(self, request: Request, category_id: UUID) -> Response:
        with _errors():
            services.delete_expense_category(self._category(category_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


def _expenses(request: Request) -> Any:
    return Expense.objects.filter(
        branch_id__in=allowed_branch_ids(request.auth.membership_id)
    ).select_related("branch", "expense_category", "payment_method", "created_by")


def _expense_out(e: Expense) -> dict[str, Any]:
    data = {
        "id": e.id,
        "branch": _ref(e.branch),
        "category": _ref(e.expense_category),
        "amount": e.amount,
        "expense_date": e.expense_date,
        "payment_method": e.payment_method.code,
        "from_drawer": e.shift_id is not None,
        "shift_id": e.shift_id,
        "note": e.note,
        "created_by": _ref(e.created_by, "full_name"),
        "created_at": e.created_at,
    }
    return dict(s.ExpenseOut(data).data)


class _ByExpenseDate(NewestFirstCursorPagination):
    ordering = ("-expense_date", "-created_at", "-id")


@extend_schema(tags=["expenses"])
class ExpensesView(APIView):
    permission_classes = [RequirePermission.of("expense.manage")]

    @extend_schema(
        operation_id="expenses_list",
        parameters=[s.ExpenseQuery, *CURSOR_PARAMS],
        responses={200: paged(s.ExpenseOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.ExpenseQuery, request.query_params)
        rows = _expenses(request)
        for key in ("branch_id", "expense_category_id"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        if query.get("date_from"):
            rows = rows.filter(expense_date__gte=query["date_from"])
        if query.get("date_to"):
            rows = rows.filter(expense_date__lte=query["date_to"])
        paginator = _ByExpenseDate()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response([_expense_out(e) for e in page])

    @extend_schema(
        operation_id="expenses_create", request=s.ExpenseIn, responses={201: s.ExpenseOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.ExpenseIn, request.data)
        _allowed_branch(request, data["branch_id"])
        with _errors():
            expense = services.create_expense(_spender(request), data)
        return Response(_expense_out(_expenses(request).get(id=expense.id)), status=201)


@extend_schema(tags=["expenses"])
class ExpenseView(APIView):
    permission_classes = [RequirePermission.of("expense.manage")]

    def _expense(self, request: Request, expense_id: UUID) -> Expense:
        expense = _expenses(request).filter(id=expense_id).first()
        if expense is None:
            raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
        return expense

    @extend_schema(operation_id="expenses_get", responses={200: s.ExpenseOut})
    def get(self, request: Request, expense_id: UUID) -> Response:
        return Response(_expense_out(self._expense(request, expense_id)))

    @extend_schema(
        operation_id="expenses_update", request=s.ExpensePatch, responses={200: s.ExpenseOut}
    )
    def patch(self, request: Request, expense_id: UUID) -> Response:
        expense = self._expense(request, expense_id)
        data = _valid(s.ExpensePatch, request.data)
        if "branch_id" in data:
            _allowed_branch(request, data["branch_id"])
        with _errors():
            services.update_expense(_spender(request), expense, data)
        return Response(_expense_out(self._expense(request, expense_id)))

    @extend_schema(operation_id="expenses_delete", responses={204: None})
    def delete(self, request: Request, expense_id: UUID) -> Response:
        with _errors():
            services.delete_expense(_spender(request), self._expense(request, expense_id))
        return Response(status=status.HTTP_204_NO_CONTENT)
