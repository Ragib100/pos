"""Cursor pagination for append-only and large lists (CONTRACTS.md, D-045):
`?limit=` (default 50, at most 200) and `?cursor=`; the response is
`{"results": [...], "next": "<cursor or null>"}`."""

from typing import Any
from urllib.parse import parse_qs, urlparse

from drf_spectacular.utils import OpenApiParameter, inline_serializer
from rest_framework import serializers
from rest_framework.pagination import CursorPagination, PageNumberPagination
from rest_framework.response import Response


class NewestFirstCursorPagination(CursorPagination):
    page_size = 50
    max_page_size = 200
    page_size_query_param = "limit"
    cursor_query_param = "cursor"
    ordering = ("-created_at", "-id")

    def _next_cursor(self) -> str | None:
        link = self.get_next_link()
        if link is None:
            return None
        return parse_qs(urlparse(link).query).get(self.cursor_query_param, [None])[0]

    def get_paginated_response(self, data: Any) -> Response:
        return Response({"results": data, "next": self._next_cursor()})

    def get_paginated_response_schema(self, schema: dict[str, Any]) -> dict[str, Any]:
        return {
            "type": "object",
            "required": ["results", "next"],
            "properties": {
                "results": schema,
                "next": {"type": "string", "nullable": True, "description": "Cursor for more"},
            },
        }


class SmallListPagination(PageNumberPagination):
    """Page numbers for small master-data lists (CONTRACTS.md, D-045, D-081): `?page=` and
    `?page_size=` (default 50, at most 200); the response is
    `{"results": [...], "count": n, "next": <next page number or null>}`."""

    page_size = 50
    max_page_size = 200
    page_size_query_param = "page_size"

    def get_paginated_response(self, data: Any) -> Response:
        page = self.page
        next_page = page.next_page_number() if page is not None and page.has_next() else None
        count = page.paginator.count if page is not None else len(data)
        return Response({"results": data, "count": count, "next": next_page})

    def get_paginated_response_schema(self, schema: dict[str, Any]) -> dict[str, Any]:
        return {
            "type": "object",
            "required": ["results", "count", "next"],
            "properties": {
                "results": schema,
                "count": {"type": "integer"},
                "next": {"type": "integer", "nullable": True, "description": "Next page number"},
            },
        }


# ---- Schema of paged responses (D-092) --------------------------------------------------------
# A view that pages by hand (`paginator.get_paginated_response`) must say so in its schema, or
# the generated client types it as a plain array. Use `paged(ItemSerializer)` as the 200 response
# and `CURSOR_PARAMS` or `PAGE_PARAMS` as extra parameters.

CURSOR_PARAMS = [
    OpenApiParameter("limit", int, description="Rows per page (default 50, at most 200)"),
    OpenApiParameter("cursor", str, description="The `next` value of the previous page"),
]
PAGE_PARAMS = [
    OpenApiParameter("page", int, description="Page number, from 1"),
    OpenApiParameter("page_size", int, description="Rows per page (default 50, at most 200)"),
]

_PAGED: dict[tuple[type, bool], serializers.Serializer] = {}


def paged(item: type[serializers.Serializer], *, cursor: bool = True) -> serializers.Serializer:
    """The response schema of a paged list of `item`: `{results, next}` with a cursor, or
    `{results, count, next}` for the small lists that use page numbers."""
    key = (item, cursor)
    if key not in _PAGED:
        base = item.__name__.removesuffix("Serializer")
        fields: dict[str, serializers.Field] = {"results": item(many=True)}
        if cursor:
            fields["next"] = serializers.CharField(
                allow_null=True, help_text="Cursor of the next page, or null"
            )
            name = f"{base}CursorPage"
        else:
            fields["count"] = serializers.IntegerField()
            fields["next"] = serializers.IntegerField(
                allow_null=True, help_text="Next page number, or null"
            )
            name = f"{base}Page"
        _PAGED[key] = inline_serializer(name=name, fields=fields)
    return _PAGED[key]
