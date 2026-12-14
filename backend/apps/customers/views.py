"""Customers, loyalty and gift cards (API.md 4.11, B2-08). Customers belong to the shop and are
shared by all its branches; RLS keeps every query to the session's shop. `customers.sales`
lives in `sales`, the app that owns sales (D-034)."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, time, timedelta
from typing import Any
from uuid import UUID

from django.db.models import Prefetch, QuerySet
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequireAnyPermission, RequirePermission
from apps.accounts.selectors import open_shift, shop_timezone, shop_today
from apps.catalog.selectors import customer_group_exists
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import CURSOR_PARAMS, NewestFirstCursorPagination, paged
from apps.customers import selectors, services
from apps.customers import serializers as s
from apps.customers.models import (
    Customer,
    CustomerLedger,
    DueCollection,
    GiftCard,
    GiftCardTransaction,
    LoyaltyTransaction,
)

TAGS = ["customers"]
VIEW, MANAGE = "customer.view", "customer.manage"


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None


def _valid(serializer: type[serializers.Serializer], data: Any) -> dict[str, Any]:
    checked = serializer(data=data)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _who(request: Request) -> services.Who:
    return services.Who(
        request.user.id, request.shop_id, request.auth.branch_id, client_ip(request)
    )


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:  # other shops' rows are hidden by RLS, so they are "not found" too
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


def _customers() -> QuerySet[Customer]:
    return Customer.objects.select_related("customer_group")


def _group(c: Customer) -> dict[str, Any] | None:
    g = c.customer_group
    return None if g is None else {"id": g.id, "name": g.name}


def _customer_out(c: Customer) -> dict[str, Any]:
    data = {
        "id": c.id,
        "name": c.name,
        "phone": c.phone,
        "email": c.email,
        "address": c.address,
        "birthday": c.birthday,
        "group": _group(c),
        "credit_limit": c.credit_limit,
        "due_balance": c.due_balance,
        "store_credit_balance": c.store_credit_balance,
        "loyalty_points": c.loyalty_points,
        "status": c.status,
        "created_at": c.created_at,
    }
    return dict(s.CustomerOut(data).data)


def _lookup_out(c: Customer) -> dict[str, Any]:
    data = {
        "id": c.id,
        "name": c.name,
        "phone": c.phone,
        "group": _group(c),
        "loyalty_points": c.loyalty_points,
        "due_balance": c.due_balance,
        "store_credit_balance": c.store_credit_balance,
        "credit_limit": c.credit_limit,
    }
    return dict(s.CustomerLookupOut(data).data)


def _check_group(data: dict[str, Any]) -> None:
    group_id = data.get("customer_group_id")
    if group_id is not None and not customer_group_exists(group_id):
        raise serializers.ValidationError({"customer_group_id": ["No such customer group."]})


class _ByName(NewestFirstCursorPagination):
    ordering = ("name", "id")


class _PerMethod(APIView):
    codes: dict[str, str] = {}

    def get_permissions(self) -> list[BasePermission]:
        return [RequirePermission.of(self.codes[self.request.method or "GET"])()]


def _page(
    view: APIView, request: Request, rows: QuerySet[Any], out: Any, paging: Any = None
) -> Response:
    paginator = (paging or NewestFirstCursorPagination)()
    page = paginator.paginate_queryset(rows, request, view=view) or []
    return paginator.get_paginated_response([out(r) for r in page])


# ---- Customers ----------------------------------------------------------------------------------


@extend_schema(tags=TAGS)
class CustomersView(_PerMethod):
    codes = {"GET": VIEW, "POST": MANAGE}

    @extend_schema(
        operation_id="customers_list",
        parameters=[s.CustomerQuery, *CURSOR_PARAMS],
        responses={200: paged(s.CustomerOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.CustomerQuery, request.query_params)
        rows = _customers()
        if query.get("status"):
            rows = rows.filter(status=query["status"])
        else:
            rows = rows.exclude(status=Customer.Status.DELETED)
        if query.get("group_id"):
            rows = rows.filter(customer_group_id=query["group_id"])
        if query.get("has_due") is not None:
            rows = (
                rows.filter(due_balance__gt=0) if query["has_due"] else rows.filter(due_balance=0)
            )
        if query.get("q"):
            rows = selectors.search(rows, query["q"])
        return _page(self, request, rows, _customer_out, _ByName)

    @extend_schema(
        operation_id="customers_create", request=s.CustomerIn, responses={201: s.CustomerOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.CustomerIn, request.data)
        _check_group(data)
        with _errors():
            customer = services.create_customer(_who(request), data)
        return Response(
            _customer_out(_get(_customers(), customer.id)), status=status.HTTP_201_CREATED
        )


@extend_schema(tags=TAGS)
class CustomerView(_PerMethod):
    codes = {"GET": VIEW, "PATCH": MANAGE}

    @extend_schema(operation_id="customers_get", responses={200: s.CustomerOut})
    def get(self, request: Request, customer_id: UUID) -> Response:
        return Response(_customer_out(_get(_customers(), customer_id)))

    @extend_schema(
        operation_id="customers_update", request=s.CustomerPatch, responses={200: s.CustomerOut}
    )
    def patch(self, request: Request, customer_id: UUID) -> Response:
        customer = _get(_customers(), customer_id)
        data = _valid(s.CustomerPatch, request.data)
        _check_group(data)
        with _errors():
            services.update_customer(_who(request), customer, data)
        return Response(_customer_out(_get(_customers(), customer_id)))


@extend_schema(tags=TAGS)
class CustomerAnonymizeView(APIView):
    permission_classes = [RequirePermission.of(MANAGE)]

    @extend_schema(operation_id="customers_anonymize", request=s.AnonymizeIn, responses={204: None})
    def post(self, request: Request, customer_id: UUID) -> Response:
        customer = _get(Customer.objects.all(), customer_id)
        data = _valid(s.AnonymizeIn, request.data)
        with _errors():
            services.anonymize_customer(_who(request), customer, data["reason"])
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=TAGS)
class CustomerLookupView(APIView):
    """The till's customer box: an exact phone, or a few matches by name or phone."""

    def get_permissions(self) -> list[BasePermission]:
        return [RequireAnyPermission.of(VIEW, "sale.create")()]

    @extend_schema(
        operation_id="customers_lookup",
        parameters=[s.LookupQuery],
        responses={200: s.CustomerLookupOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.LookupQuery, request.query_params)
        rows = _customers().filter(status=Customer.Status.ACTIVE)
        if query.get("phone"):
            rows = rows.filter(phone=services.normalize_phone(query["phone"]))
        else:
            rows = selectors.search(rows, query["q"])
        return Response([_lookup_out(c) for c in rows.order_by("name", "id")[:20]])


# ---- Ledgers ------------------------------------------------------------------------------------


def _day_range(request: Request, rows: QuerySet[Any], query: dict[str, Any]) -> QuerySet[Any]:
    tz = shop_timezone(request.shop_id)
    if query.get("date_from"):
        rows = rows.filter(created_at__gte=datetime.combine(query["date_from"], time.min, tz))
    if query.get("date_to"):
        end = datetime.combine(query["date_to"] + timedelta(days=1), time.min, tz)
        rows = rows.filter(created_at__lt=end)
    return rows


@extend_schema(tags=TAGS)
class CustomerLedgerView(APIView):
    permission_classes = [RequirePermission.of(VIEW)]

    @extend_schema(
        operation_id="customers_ledger",
        parameters=[s.DateQuery, *CURSOR_PARAMS],
        responses={200: paged(s.LedgerOut)},
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        _get(Customer.objects.all(), customer_id)
        query = _valid(s.DateQuery, request.query_params)
        rows = _day_range(request, CustomerLedger.objects.filter(customer_id=customer_id), query)
        return _page(self, request, rows, lambda r: s.LedgerOut(r).data)


@extend_schema(tags=TAGS)
class CustomerLoyaltyView(APIView):
    permission_classes = [RequirePermission.of(VIEW)]

    @extend_schema(
        operation_id="customers_loyalty",
        parameters=CURSOR_PARAMS,
        responses={200: paged(s.LoyaltyOut)},
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        _get(Customer.objects.all(), customer_id)
        rows = LoyaltyTransaction.objects.filter(customer_id=customer_id)
        return _page(self, request, rows, lambda r: s.LoyaltyOut(r).data)


@extend_schema(tags=TAGS)
class LoyaltyAdjustView(APIView):
    permission_classes = [RequirePermission.of("loyalty.adjust")]

    @extend_schema(
        operation_id="customers_loyalty_adjust",
        request=s.LoyaltyAdjustIn,
        responses={201: s.LoyaltyAdjustOut},
    )
    def post(self, request: Request, customer_id: UUID) -> Response:
        customer = _get(Customer.objects.all(), customer_id)
        data = _valid(s.LoyaltyAdjustIn, request.data)
        with _errors():
            points = services.adjust_points(
                _who(request), customer, data["points_delta"], data["reason"]
            )
        return Response({"loyalty_points": points}, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class DueCollectionsView(_PerMethod):
    codes = {"GET": VIEW, "POST": "sale.create"}

    @extend_schema(
        operation_id="due_collections_list",
        parameters=CURSOR_PARAMS,
        responses={200: paged(s.DueCollectionOut)},
    )
    def get(self, request: Request, customer_id: UUID) -> Response:
        _get(Customer.objects.all(), customer_id)
        rows = DueCollection.objects.filter(customer_id=customer_id).select_related(
            "payment_method", "received_by"
        )

        def out(d: DueCollection) -> dict[str, Any]:
            return dict(
                s.DueCollectionOut(
                    {
                        "id": d.id,
                        "amount": d.amount,
                        "method": d.payment_method.code,
                        "received_by": {"id": d.received_by.id, "name": d.received_by.full_name},
                        "received_at": d.received_at,
                    }
                ).data
            )

        return _page(self, request, rows, out)

    @extend_schema(
        operation_id="due_collections_create",
        request=s.DueCollectionIn,
        responses={
            201: s.DueCollectionCreated,
            200: OpenApiResponse(s.DueCollectionCreated, "Repeated client_request_id"),
        },
    )
    def post(self, request: Request, customer_id: UUID) -> Response:
        """A customer pays off due at the counter, on the cashier's open shift on this register
        (D-038): a cash collection counts in the shift's expected cash."""
        _get(Customer.objects.all(), customer_id)
        data = _valid(s.DueCollectionIn, request.data)
        auth = request.auth
        shift = open_shift(request.user.id)
        if (
            shift is None
            or auth.register_id is None
            or shift.register_id != auth.register_id
            or shift.branch_id != auth.branch_id
        ):
            raise ApiError(
                "SHIFT_REQUIRED", "Open a shift on this register first.", status.HTTP_409_CONFLICT
            )
        with _errors():
            collection, due_after, created = services.collect_due(
                _who(request),
                shift_id=shift.id,
                customer_id=customer_id,
                payment_method_id=data["payment_method_id"],
                amount=data["amount"],
                transaction_ref=data.get("transaction_ref", ""),
                client_request_id=data["client_request_id"],
            )
        body = s.DueCollectionCreated(
            {"id": collection.id, "amount": collection.amount, "due_balance_after": due_after}
        ).data
        return Response(body, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@extend_schema(tags=TAGS)
class DuesView(APIView):
    permission_classes = [RequirePermission.of(VIEW)]

    @extend_schema(
        operation_id="customers_dues",
        parameters=[s.DuesQuery],
        responses={200: paged(s.DueOut)},
        description="Every customer who owes, oldest due first, in one page (`next` is null).",
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.DuesQuery, request.query_params)
        rows = selectors.dues(
            shop_today(request.shop_id),
            shop_timezone(request.shop_id),
            query["overdue_days"],
            query["min_amount"],
        )
        results = [
            {
                "customer": _lookup_out(d.customer),
                "due_balance": d.due_balance,
                "oldest_due_date": d.oldest_due_date,
                "days_overdue": d.days_overdue,
            }
            for d in rows
        ]
        return Response({"results": s.DueOut(results, many=True).data, "next": None})


# ---- Gift cards ---------------------------------------------------------------------------------


def _card_out(card: GiftCard, today: Any, detail: bool = False) -> dict[str, Any]:
    customer = card.customer
    data: dict[str, Any] = {
        "id": card.id,
        "code": card.code,
        "customer": None if customer is None else {"id": customer.id, "name": customer.name},
        "initial_value": card.initial_value,
        "balance": card.balance,
        "expires_at": card.expires_at,
        "status": services.usable_status(card, today),
        "created_at": card.created_at,
    }
    if detail:
        data["transactions"] = list(card.transactions.all())
        return dict(s.GiftCardDetailOut(data).data)
    return dict(s.GiftCardOut(data).data)


def _cards() -> QuerySet[GiftCard]:
    return GiftCard.objects.select_related("customer").prefetch_related(
        Prefetch("transactions", GiftCardTransaction.objects.order_by("created_at", "id"))
    )


@extend_schema(tags=TAGS)
class GiftCardsView(APIView):
    permission_classes = [RequirePermission.of("giftcard.manage")]

    @extend_schema(
        operation_id="gift_cards_list",
        parameters=[s.GiftCardQuery, *CURSOR_PARAMS],
        responses={200: paged(s.GiftCardOut)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.GiftCardQuery, request.query_params)
        today = shop_today(request.shop_id)
        rows = GiftCard.objects.select_related("customer")
        wanted = query.get("status")
        if wanted == GiftCard.Status.EXPIRED:  # stored as active, past its date
            rows = rows.filter(status=GiftCard.Status.EXPIRED) | rows.filter(
                status=GiftCard.Status.ACTIVE, expires_at__lt=today
            )
        elif wanted == GiftCard.Status.ACTIVE:
            rows = rows.filter(status=wanted).exclude(expires_at__lt=today)
        elif wanted:
            rows = rows.filter(status=wanted)
        if query.get("customer_id"):
            rows = rows.filter(customer_id=query["customer_id"])
        if query.get("q"):
            rows = rows.filter(code__icontains=query["q"].strip())
        return _page(self, request, rows, lambda c: _card_out(c, today))

    @extend_schema(
        operation_id="gift_cards_create", request=s.GiftCardIn, responses={201: s.GiftCardDetailOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.GiftCardIn, request.data)
        with _errors():
            card = services.issue_gift_card(
                _who(request),
                initial_value=data["initial_value"],
                code=data.get("code", ""),
                customer_id=data.get("customer_id"),
                expires_at=data.get("expires_at"),
            )
        out = _card_out(_get(_cards(), card.id), shop_today(request.shop_id), detail=True)
        return Response(out, status=status.HTTP_201_CREATED)


@extend_schema(tags=TAGS)
class GiftCardView(APIView):
    permission_classes = [RequirePermission.of("giftcard.manage")]

    @extend_schema(operation_id="gift_cards_get", responses={200: s.GiftCardDetailOut})
    def get(self, request: Request, card_id: UUID) -> Response:
        card = _get(_cards(), card_id)
        return Response(_card_out(card, shop_today(request.shop_id), detail=True))

    @extend_schema(
        operation_id="gift_cards_update",
        request=s.GiftCardPatch,
        responses={200: s.GiftCardDetailOut},
    )
    def patch(self, request: Request, card_id: UUID) -> Response:
        card = _get(GiftCard.objects.all(), card_id)
        data = _valid(s.GiftCardPatch, request.data)
        with _errors():
            services.update_gift_card(_who(request), card, data)
        return Response(
            _card_out(_get(_cards(), card_id), shop_today(request.shop_id), detail=True)
        )


@extend_schema(tags=TAGS)
class GiftCardByCodeView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        return [RequireAnyPermission.of("sale.create", "giftcard.manage")()]

    @extend_schema(operation_id="gift_cards_by_code", responses={200: s.GiftCardByCodeOut})
    def get(self, request: Request, code: str) -> Response:
        card = selectors.gift_card_by_code(code)
        if card is None:
            raise ApiError("NOT_FOUND", "No gift card with this code.", status.HTTP_404_NOT_FOUND)
        data = {
            "id": card.id,
            "balance": card.balance,
            "expires_at": card.expires_at,
            "status": services.usable_status(card, shop_today(request.shop_id)),
        }
        return Response(s.GiftCardByCodeOut(data).data)
