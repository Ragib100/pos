"""Catalog operations (API.md 4.5): `catalog.view` to read, `catalog.manage` to change. RLS keeps
every query to the session's shop, so another shop's rows are simply "not found"."""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from uuid import UUID

from django.conf import settings
from django.db.models import Prefetch, Q, QuerySet
from django.http import HttpResponse, HttpResponseBase, StreamingHttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import serializers, status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import RequirePermission
from apps.accounts.selectors import role_allows
from apps.catalog import importing, selectors, services
from apps.catalog import serializers as s
from apps.catalog.models import (
    AttributeDefinition,
    Brand,
    Category,
    ComboItem,
    Product,
    ProductVariant,
    TaxRate,
    Unit,
    UnitConversion,
    VariantBarcode,
)
from apps.core import files
from apps.core.errors import ApiError
from apps.core.http import client_ip
from apps.core.pagination import NewestFirstCursorPagination, SmallListPagination

VIEW, MANAGE = "catalog.view", "catalog.manage"


@contextmanager
def _errors() -> Iterator[None]:
    try:
        yield
    except services.Conflict as exc:
        raise ApiError("CONFLICT", str(exc), status.HTTP_409_CONFLICT) from None
    except services.InvalidInput as exc:
        raise serializers.ValidationError({exc.field: [str(exc)]}) from None


def _valid(serializer: type[serializers.Serializer], data: Any, **kw: Any) -> dict[str, Any]:
    checked = serializer(data=data, **kw)
    checked.is_valid(raise_exception=True)
    return dict(checked.validated_data)


def _get(queryset: QuerySet[Any], object_id: UUID) -> Any:
    found = queryset.filter(id=object_id).first()
    if found is None:
        raise ApiError("NOT_FOUND", "Not found.", status.HTTP_404_NOT_FOUND)
    return found


def _exists(model: Any, field: str, value: UUID | None) -> None:
    """A referenced row must exist in this shop (RLS hides other shops' rows)."""
    if value is not None and not model.objects.filter(id=value).exists():
        raise serializers.ValidationError({field: ["Not found in this shop."]})


def _who(request: Request) -> services.Who:
    return services.Who(
        request.user.id, request.shop_id, request.auth.branch_id, client_ip(request)
    )


class _CatalogView(APIView):
    """GET needs catalog.view, any change catalog.manage."""

    def get_permissions(self) -> list[BasePermission]:
        code = VIEW if self.request.method in ("GET", "HEAD", "OPTIONS") else MANAGE
        return [RequirePermission.of(code)()]


# ---- Small lists: one generic view per list -----------------------------------------------------


class _SmallList(_CatalogView):
    model: Any
    serializer_in: type[serializers.Serializer]
    serializer_out: type[serializers.Serializer]
    order: tuple[str, ...] = ("name",)
    unique: tuple[str, ...] = ()
    uses: list[tuple[Any, str]] = []

    def rows(self, query: dict[str, Any]) -> QuerySet[Any]:
        return self.model.objects.order_by(*self.order)

    def check(self, data: dict[str, Any], obj: Any = None) -> None:
        if self.unique and any(k in data for k in self.unique):
            values = {k: data.get(k, getattr(obj, k, None)) for k in self.unique}
            with _errors():
                services.ensure_unique(self.model, values, obj.id if obj else None)

    def list(self, request: Request, query: dict[str, Any]) -> Response:
        paginator = SmallListPagination()
        page = paginator.paginate_queryset(self.rows(query), request, view=self) or []
        return paginator.get_paginated_response(self.serializer_out(page, many=True).data)

    def create(self, request: Request) -> Response:
        data = _valid(self.serializer_in, request.data)
        self.check(data)
        with _errors():
            obj = self.model.objects.create(shop_id=request.shop_id, **data)
        return Response(self.serializer_out(obj).data, status=status.HTTP_201_CREATED)

    def update(self, request: Request, obj_id: UUID) -> Response:
        obj = _get(self.model.objects.all(), obj_id)
        data = _valid(self.serializer_in, request.data, partial=True)
        self.check(data, obj)
        for key, value in data.items():
            setattr(obj, key, value)
        obj.save()
        return Response(self.serializer_out(obj).data)

    def destroy(self, request: Request, obj_id: UUID) -> Response:
        obj = _get(self.model.objects.all(), obj_id)
        with _errors():
            services.delete_if_unused(obj, self.uses)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _small_list_views(
    name: str, base: type[_SmallList], query: type[serializers.Serializer] | None
) -> tuple[type, type]:
    """A list/create view and an update/delete view for one small list."""

    class ListView(base):  # type: ignore[valid-type,misc]
        @extend_schema(
            operation_id=f"{name}_list",
            parameters=[query] if query else [],
            responses={200: base.serializer_out(many=True)},
            tags=["catalog"],
        )
        def get(self, request: Request) -> Response:
            return self.list(request, _valid(query, request.query_params) if query else {})

        @extend_schema(
            operation_id=f"{name}_create",
            request=base.serializer_in,
            responses={201: base.serializer_out},
            tags=["catalog"],
        )
        def post(self, request: Request) -> Response:
            return self.create(request)

    class DetailView(base):  # type: ignore[valid-type,misc]
        @extend_schema(
            operation_id=f"{name}_update",
            request=base.serializer_in,
            responses={200: base.serializer_out},
            tags=["catalog"],
        )
        def patch(self, request: Request, obj_id: UUID) -> Response:
            return self.update(request, obj_id)

        @extend_schema(operation_id=f"{name}_delete", responses={204: None}, tags=["catalog"])
        def delete(self, request: Request, obj_id: UUID) -> Response:
            return self.destroy(request, obj_id)

    ListView.__name__ = f"{base.__name__}List"
    DetailView.__name__ = f"{base.__name__}Detail"
    return ListView, DetailView


class _Categories(_SmallList):
    model, serializer_in, serializer_out = Category, s.CategoryIn, s.CategoryOut
    order = ("sort_order", "name")
    uses = [(Category, "parent_id"), (Product, "category_id")]

    def rows(self, query: dict[str, Any]) -> QuerySet[Any]:
        rows = super().rows(query)
        if query.get("parent_id"):
            rows = rows.filter(parent_id=query["parent_id"])
        if query.get("q"):
            rows = rows.filter(Q(name__icontains=query["q"]) | Q(name_bn__icontains=query["q"]))
        return rows

    def list(self, request: Request, query: dict[str, Any]) -> Response:
        if not query.get("tree"):
            return super().list(request, query)
        rows = list(self.model.objects.order_by(*self.order))
        children: dict[Any, list[dict[str, Any]]] = {}
        for row in rows:
            children.setdefault(row.parent_id, []).append(
                {**s.CategoryOut(row).data, "children": []}
            )
        for nodes in children.values():
            for node in nodes:
                node["children"] = children.get(UUID(node["id"]), [])
        tree = children.get(None, [])
        return Response({"results": tree, "count": len(tree), "next": None})

    def check(self, data: dict[str, Any], obj: Any = None) -> None:
        if "parent_id" in data:
            _exists(Category, "parent_id", data["parent_id"])
            with _errors():
                services.check_category_parent(obj.id if obj else None, data["parent_id"])


class _Brands(_SmallList):
    model, serializer_in, serializer_out = Brand, s.BrandIn, s.BrandOut
    uses = [(Product, "brand_id")]

    def rows(self, query: dict[str, Any]) -> QuerySet[Any]:
        rows = super().rows(query)
        return rows.filter(name__icontains=query["q"]) if query.get("q") else rows


class _Units(_SmallList):
    model, serializer_in, serializer_out = Unit, s.UnitIn, s.UnitOut
    order = ("code",)
    unique = ("code",)
    uses = [(Product, "base_unit_id"), (UnitConversion, "unit_id"), (VariantBarcode, "unit_id")]

    def rows(self, query: dict[str, Any]) -> QuerySet[Any]:
        rows = super().rows(query)
        if query.get("q"):
            rows = rows.filter(Q(code__icontains=query["q"]) | Q(name__icontains=query["q"]))
        return rows


class _TaxRates(_SmallList):
    model, serializer_in, serializer_out = TaxRate, s.TaxRateIn, s.TaxRateOut

    def rows(self, query: dict[str, Any]) -> QuerySet[Any]:
        rows = super().rows(query)
        for key in ("status", "tax_type"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        return rows

    def destroy(self, request: Request, obj_id: UUID) -> Response:
        """A tax rate in use is deactivated instead (CONTRACTS: never hard-delete a reference)."""
        rate = _get(TaxRate.objects.all(), obj_id)
        if Product.objects.filter(tax_rate=rate).exists():
            rate.status = "inactive"
            rate.save(update_fields=["status", "updated_at"])
        else:
            rate.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class _Attributes(_SmallList):
    model, serializer_in, serializer_out = AttributeDefinition, s.AttributeIn, s.AttributeOut
    order = ("sort_order", "key")
    unique = ("key",)

    def check(self, data: dict[str, Any], obj: Any = None) -> None:
        if obj is not None and "key" in data and data["key"] != obj.key:
            raise serializers.ValidationError({"key": ["The key cannot change (products use it)."]})
        super().check(data, obj)
        with _errors():
            services.check_attribute_definition(
                data.get("data_type", getattr(obj, "data_type", "")),
                data.get("options", getattr(obj, "options", None)),
            )

    def destroy(self, request: Request, obj_id: UUID) -> Response:
        field = _get(AttributeDefinition.objects.all(), obj_id)
        if Product.objects.filter(attributes__has_key=field.key).exists():
            raise ApiError("CONFLICT", "Products still use this field.", status.HTTP_409_CONFLICT)
        field.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


CategoryList, CategoryDetail = _small_list_views("categories", _Categories, s.CategoryQuery)
BrandList, BrandDetail = _small_list_views("brands", _Brands, s.SearchQuery)
UnitList, UnitDetail = _small_list_views("units", _Units, s.SearchQuery)
TaxRateList, TaxRateDetail = _small_list_views("tax_rates", _TaxRates, s.TaxRateQuery)
AttributeList, AttributeDetail = _small_list_views("attribute_definitions", _Attributes, None)


# ---- Products and variants ----------------------------------------------------------------------


def _variants() -> QuerySet[ProductVariant]:
    return ProductVariant.objects.prefetch_related(
        "barcodes",
        Prefetch("conversions", queryset=UnitConversion.objects.select_related("unit")),
        Prefetch("combo_items", queryset=ComboItem.objects.order_by("created_at")),
    ).order_by("created_at", "id")


def _variant_out(variant: ProductVariant, sees_cost: bool) -> dict[str, Any]:
    data = s.VariantOut(variant).data
    if not sees_cost:
        data["cost_price"] = None
    return data


def _products() -> QuerySet[Product]:
    return Product.objects.select_related("base_unit").prefetch_related(
        Prefetch("variants", queryset=_variants())
    )


def _product_out(product: Product, sees_cost: bool) -> dict[str, Any]:
    data = {
        f: getattr(product, f) for f in s.ProductOut().fields if f not in ("variants", "image_url")
    }
    data["image_url"] = files.signed_url(product.image_path)
    out = s.ProductOut({**data, "variants": []}).data
    out["variants"] = [_variant_out(v, sees_cost) for v in product.variants.all()]
    return out


def _sees_cost(request: Request) -> bool:
    return role_allows(request.auth.membership_id, "product.cost.view")


def _check_product_refs(data: dict[str, Any]) -> None:
    _exists(Category, "category_id", data.get("category_id"))
    _exists(Brand, "brand_id", data.get("brand_id"))
    _exists(Unit, "base_unit_id", data.get("base_unit_id"))
    _exists(TaxRate, "tax_rate_id", data.get("tax_rate_id"))


def _filtered_products(rows: QuerySet[Product], query: dict[str, Any]) -> QuerySet[Product]:
    """The `products.list` filters, shared with `products.export`."""
    for key in ("category_id", "brand_id", "product_type", "status", "track_batches", "has_expiry"):
        if query.get(key) is not None and query.get(key) != "":
            rows = rows.filter(**{key: query[key]})
    if query.get("q"):
        rows = selectors.search_products(rows, query["q"])
    return rows


@extend_schema(tags=["catalog"])
class ProductsView(_CatalogView):
    @extend_schema(
        operation_id="products_list",
        parameters=[s.ProductQuery],
        responses={200: s.ProductOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        rows = _filtered_products(_products(), _valid(s.ProductQuery, request.query_params))
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        sees_cost = _sees_cost(request)
        return paginator.get_paginated_response([_product_out(p, sees_cost) for p in page])

    @extend_schema(
        operation_id="products_create", request=s.ProductCreate, responses={201: s.ProductOut}
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.ProductCreate, request.data)
        _check_product_refs(data)
        variants = data.pop("variants")
        with _errors():
            product = services.create_product(_who(request), data, variants)
        out = _product_out(_get(_products(), product.id), _sees_cost(request))
        return Response(out, status=status.HTTP_201_CREATED)


@extend_schema(tags=["catalog"])
class ProductView(_CatalogView):
    @extend_schema(operation_id="products_get", responses={200: s.ProductOut})
    def get(self, request: Request, product_id: UUID) -> Response:
        return Response(_product_out(_get(_products(), product_id), _sees_cost(request)))

    @extend_schema(
        operation_id="products_update", request=s.ProductUpdate, responses={200: s.ProductOut}
    )
    def patch(self, request: Request, product_id: UUID) -> Response:
        product = _get(Product.objects.all(), product_id)
        data = _valid(s.ProductUpdate, request.data, partial=True)
        _check_product_refs(data)
        with _errors():
            services.update_product(_who(request), product, data)
        return Response(_product_out(_get(_products(), product_id), _sees_cost(request)))

    @extend_schema(operation_id="products_delete", responses={204: None})
    def delete(self, request: Request, product_id: UUID) -> Response:
        services.deactivate_product(_who(request), _get(Product.objects.all(), product_id))
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=["catalog"])
class ProductVariantsView(_CatalogView):
    @extend_schema(
        operation_id="variants_create", request=s.VariantIn, responses={201: s.VariantOut}
    )
    def post(self, request: Request, product_id: UUID) -> Response:
        product = _get(Product.objects.all(), product_id)
        data = _valid(s.VariantIn, request.data)
        with _errors():
            variant = services.create_variant(_who(request), product, data)
        out = _variant_out(_get(_variants(), variant.id), _sees_cost(request))
        return Response(out, status=status.HTTP_201_CREATED)


@extend_schema(tags=["catalog"])
class VariantsView(_CatalogView):
    @extend_schema(
        operation_id="variants_list",
        parameters=[s.VariantQuery],
        responses={200: s.VariantOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.VariantQuery, request.query_params)
        rows = _variants()
        for key in ("product_id", "status"):
            if query.get(key):
                rows = rows.filter(**{key: query[key]})
        if query.get("barcode"):
            rows = rows.filter(barcodes__barcode=query["barcode"])
        if query.get("q"):
            rows = selectors.search_variants(rows, query["q"])
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        sees_cost = _sees_cost(request)
        return paginator.get_paginated_response([_variant_out(v, sees_cost) for v in page])


@extend_schema(tags=["catalog"])
class VariantView(_CatalogView):
    @extend_schema(operation_id="variants_get", responses={200: s.VariantOut})
    def get(self, request: Request, variant_id: UUID) -> Response:
        return Response(_variant_out(_get(_variants(), variant_id), _sees_cost(request)))

    @extend_schema(
        operation_id="variants_update", request=s.VariantUpdate, responses={200: s.VariantOut}
    )
    def patch(self, request: Request, variant_id: UUID) -> Response:
        variant = _get(ProductVariant.objects.select_related("product"), variant_id)
        data = _valid(s.VariantUpdate, request.data, partial=True)
        with _errors():
            services.update_variant(_who(request), variant, data)
        return Response(_variant_out(_get(_variants(), variant_id), _sees_cost(request)))


# ---- Barcodes, conversions, combo items ---------------------------------------------------------


@extend_schema(tags=["catalog"])
class VariantBarcodesView(_CatalogView):
    @extend_schema(
        operation_id="variants_barcodes_add", request=s.BarcodeIn, responses={201: s.BarcodeOut}
    )
    def post(self, request: Request, variant_id: UUID) -> Response:
        variant = _get(ProductVariant.objects.all(), variant_id)
        data = _valid(s.BarcodeIn, request.data)
        _exists(Unit, "unit_id", data.get("unit_id"))
        with _errors():
            barcode = services.add_barcode(variant, data["barcode"], data.get("unit_id"))
        return Response(s.BarcodeOut(barcode).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["catalog"])
class GenerateBarcodeView(_CatalogView):
    @extend_schema(
        operation_id="barcodes_generate", request=None, responses={200: s.GeneratedBarcodeOut}
    )
    def post(self, request: Request, variant_id: UUID) -> Response:
        variant = _get(ProductVariant.objects.all(), variant_id)
        with _errors():
            barcode = services.generate_barcode(variant)
        return Response({"barcode": barcode.barcode})


@extend_schema(tags=["catalog"])
class BarcodeView(_CatalogView):
    @extend_schema(operation_id="barcodes_delete", responses={204: None})
    def delete(self, request: Request, barcode_id: UUID) -> Response:
        _get(VariantBarcode.objects.all(), barcode_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=["catalog"])
class VariantConversionsView(_CatalogView):
    @extend_schema(
        operation_id="variants_conversions_add",
        request=s.ConversionIn,
        responses={201: s.ConversionOut},
    )
    def post(self, request: Request, variant_id: UUID) -> Response:
        variant = _get(ProductVariant.objects.select_related("product"), variant_id)
        data = _valid(s.ConversionIn, request.data)
        _exists(Unit, "unit_id", data["unit_id"])
        with _errors():
            conversion = services.add_conversion(
                variant, data["unit_id"], data["factor_to_base"], data.get("sale_price")
            )
        conversion = UnitConversion.objects.select_related("unit").get(id=conversion.id)
        return Response(s.ConversionOut(conversion).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["catalog"])
class ConversionView(_CatalogView):
    @extend_schema(
        operation_id="conversions_update",
        request=s.ConversionUpdate,
        responses={200: s.ConversionOut},
    )
    def patch(self, request: Request, conversion_id: UUID) -> Response:
        conversion = _get(UnitConversion.objects.select_related("unit"), conversion_id)
        for key, value in _valid(s.ConversionUpdate, request.data, partial=True).items():
            setattr(conversion, key, value)
        conversion.save()
        return Response(s.ConversionOut(conversion).data)

    @extend_schema(operation_id="conversions_delete", responses={204: None})
    def delete(self, request: Request, conversion_id: UUID) -> Response:
        _get(UnitConversion.objects.all(), conversion_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(tags=["catalog"])
class ComboItemsView(_CatalogView):
    @extend_schema(
        operation_id="variants_combo_items_put",
        request=s.ComboItemsIn,
        responses={200: s.ComboItemsOut},
    )
    def put(self, request: Request, variant_id: UUID) -> Response:
        variant = _get(ProductVariant.objects.select_related("product"), variant_id)
        items = _valid(s.ComboItemsIn, request.data)["items"]
        with _errors():
            saved = services.set_combo_items(variant, [dict(i) for i in items])
        return Response(s.ComboItemsOut({"items": saved}).data)


@extend_schema(tags=["catalog"])
class ProductImageView(_CatalogView):
    parser_classes = [MultiPartParser]

    @extend_schema(
        operation_id="products_image",
        request={"multipart/form-data": s.ImageIn},
        responses={200: s.ImageOut},
    )
    def put(self, request: Request, product_id: UUID) -> Response:
        product = _get(Product.objects.all(), product_id)
        upload = _valid(s.ImageIn, request.data)["file"]
        if upload.size > settings.UPLOAD_MAX_BYTES:
            raise serializers.ValidationError({"file": ["The picture is larger than 2 MB."]})
        with _errors():
            path = services.set_product_image(_who(request), product, upload.read())
        return Response({"image_url": files.signed_url(path)})


# ---- Import and export (FR-PR-04, D-035, D-086) ------------------------------------------------

_CONTENT_TYPES = {
    "csv": "text/csv; charset=utf-8",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


def _download(name: str, file_format: str, header: list[str], rows: Any) -> HttpResponseBase:
    if file_format == "xlsx":
        response: HttpResponseBase = HttpResponse(
            importing.xlsx_bytes(header, rows), content_type=_CONTENT_TYPES["xlsx"]
        )
    else:
        response = StreamingHttpResponse(
            importing.csv_chunks(header, rows), content_type=_CONTENT_TYPES["csv"]
        )
    response["Content-Disposition"] = f'attachment; filename="{name}.{file_format}"'
    return response


def _definitions() -> list[AttributeDefinition]:
    return list(AttributeDefinition.objects.order_by("sort_order", "key"))


_file_response = OpenApiResponse(
    response=OpenApiTypes.BINARY, description="A CSV or Excel (.xlsx) file"
)


@extend_schema(tags=["catalog"])
class ImportTemplateView(_CatalogView):
    def get_permissions(self) -> list[BasePermission]:
        return [RequirePermission.of(MANAGE)()]

    @extend_schema(
        operation_id="products_import_template",
        parameters=[s.FileFormatQuery],
        responses={(200, "application/octet-stream"): _file_response},
    )
    def get(self, request: Request) -> HttpResponseBase:
        file_format = _valid(s.FileFormatQuery, request.query_params)["format"]
        return _download(
            "product-import-template", file_format, importing.columns(_definitions()), []
        )


@extend_schema(tags=["catalog"])
class ImportView(_CatalogView):
    parser_classes = [MultiPartParser]

    @extend_schema(
        operation_id="products_import",
        request={"multipart/form-data": s.ImportIn},
        responses={200: s.ImportOut},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.ImportIn, request.data)
        upload = data["file"]
        file_format = "xlsx" if upload.name.lower().endswith(".xlsx") else "csv"
        try:
            result = importing.import_products(
                _who(request), upload.read(), file_format, apply=data["mode"] == "apply"
            )
        except importing.FileError as exc:
            raise serializers.ValidationError({"file": [str(exc)]}) from None
        out: dict[str, Any] = {
            "rows_total": result.rows_total,
            "errors": [vars(e) for e in result.errors],
        }
        if data["mode"] == "apply":
            out |= {"rows_created": result.rows_created, "rows_updated": result.rows_updated}
        else:
            bad_rows = {e.row for e in result.errors}
            out["rows_ok"] = 0 if 1 in bad_rows else result.rows_total - len(bad_rows)
        return Response(out)


@extend_schema(tags=["catalog"])
class ExportView(_CatalogView):
    @extend_schema(
        operation_id="products_export",
        parameters=[s.ExportQuery],
        responses={(200, "application/octet-stream"): _file_response},
    )
    def get(self, request: Request) -> HttpResponseBase:
        query = _valid(s.ExportQuery, request.query_params)
        definitions = _definitions()
        products = _filtered_products(Product.objects.all(), query)
        rows = importing.export_rows(products, definitions, _sees_cost(request))
        return _download("products", query["format"], importing.columns(definitions), rows)
