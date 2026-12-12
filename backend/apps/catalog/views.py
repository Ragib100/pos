"""Catalog operations (API.md 4.5): `catalog.view` to read, `catalog.manage` to change. RLS keeps
every query to the session's shop, so another shop's rows are simply "not found"."""

from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal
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

from apps.accounts.permissions import RequireAnyPermission, RequirePermission
from apps.accounts.selectors import may_use_branch, role_allows, shop_setting
from apps.catalog import importing, selectors, services
from apps.catalog import serializers as s
from apps.catalog.models import (
    AttributeDefinition,
    BranchVariant,
    Brand,
    Category,
    ComboItem,
    CustomerGroup,
    GroupPrice,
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
from apps.core.pagination import (
    CURSOR_PARAMS,
    PAGE_PARAMS,
    NewestFirstCursorPagination,
    SmallListPagination,
    paged,
)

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
            parameters=[*([query] if query else []), *PAGE_PARAMS],
            responses={200: paged(base.serializer_out, cursor=False)},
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
        parameters=[s.ProductQuery, *CURSOR_PARAMS],
        responses={200: paged(s.ProductOut, cursor=True)},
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
        parameters=[s.VariantQuery, *CURSOR_PARAMS],
        responses={200: paged(s.VariantOut, cursor=True)},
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


# ---- Variant lookup (B1-02; API.md 4.5; D-046, D-087) -------------------------------------------


def _money_text(value: Decimal) -> str:
    """A money amount as a decimal string with at least 2 places and nothing cut off."""
    exact = value.normalize()
    if -exact.as_tuple().exponent <= 2:  # type: ignore[operator]
        return str(value.quantize(Decimal("0.01")))
    return f"{exact:f}"


def _sellable() -> QuerySet[ProductVariant]:
    return (
        ProductVariant.objects.filter(status="active", product__status="active")
        .select_related("product__base_unit", "product__tax_rate")
        .prefetch_related(
            Prefetch("conversions", queryset=UnitConversion.objects.select_related("unit"))
        )
    )


def _lookup_items(
    variants: list[ProductVariant], branch_id: UUID | None, group_id: UUID | None
) -> list[dict[str, Any]]:
    ids = [v.id for v in variants]
    hidden: set[UUID] = set()
    if branch_id is not None:
        hidden = set(
            BranchVariant.objects.filter(
                branch_id=branch_id, variant_id__in=ids, is_active=False
            ).values_list("variant_id", flat=True)
        )
    variants = [v for v in variants if v.id not in hidden]
    prices = selectors.resolve_prices([v.id for v in variants], branch_id, group_id)
    stock = (
        selectors.stock_on_hand(branch_id, [v.id for v in variants])
        if branch_id is not None
        else None
    )
    items = []
    for v in variants:
        product, price = v.product, prices[v.id]
        tax = product.tax_rate
        on_hand = None
        if stock is not None and product.track_stock:
            on_hand = stock.get(v.id, Decimal("0"))
        items.append(
            {
                "variant_id": v.id,
                "product_id": product.id,
                "name": f"{product.name} - {v.name}" if v.name else product.name,
                "name_bn": product.name_bn,
                "sku": v.sku,
                "option_values": v.option_values,
                "unit": product.base_unit,
                "units": [
                    {
                        "unit_id": c.unit_id,
                        "code": c.unit.code,
                        "allows_decimal": c.unit.allows_decimal,
                        "factor_to_base": c.factor_to_base,
                        "price": _money_text(
                            selectors.unit_price(price, c.factor_to_base, c.sale_price)
                        ),
                    }
                    for c in v.conversions.all()
                ],
                "price": price.amount,
                "price_source": price.source,
                "tax": {
                    "rate_percent": tax.rate_percent if tax else Decimal("0"),
                    "is_inclusive": tax.is_inclusive if tax else False,
                },
                "is_weighted": product.is_weighted,
                "track_batches": product.track_batches,
                "has_expiry": product.has_expiry,
                "stock_on_hand": on_hand,
                "image_url": files.signed_url(product.image_path),
            }
        )
    return items


def _by_barcode(
    request: Request, code: str, branch_id: UUID | None, group_id: UUID | None
) -> list[dict[str, Any]]:
    """An exact barcode first (with the unit it stands for), then the shop's scale label."""
    match = VariantBarcode.objects.filter(barcode=code).first()
    if match is not None:
        items = _lookup_items(list(_sellable().filter(id=match.variant_id)), branch_id, group_id)
        for item in items:
            item["barcode_unit_id"] = match.unit_id
        return items
    scale = selectors.decode_scale_barcode(code, shop_setting(request.shop_id, "scale_barcode"))
    if scale is None:
        return []
    variant = selectors.variant_by_scale_plu(scale.item_code)
    if variant is None:
        return []
    items = _lookup_items(list(_sellable().filter(id=variant.id)), branch_id, group_id)
    for item in items:
        item["barcode_unit_id"] = None
        item["scale_quantity"] = selectors.scale_quantity(scale, item["unit"].code, item["price"])
    return [i for i in items if i["scale_quantity"] is not None]


@extend_schema(tags=["catalog"])
class VariantLookupView(APIView):
    """The till's search and scan box (FR-S-01): a few sellable variants with everything the
    cart needs, priced for this branch and customer."""

    def get_permissions(self) -> list[BasePermission]:
        return [RequireAnyPermission.of("sale.create", VIEW)()]

    @extend_schema(
        operation_id="variants_lookup",
        parameters=[s.LookupQuery],
        responses={200: s.LookupOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.LookupQuery, request.query_params)
        branch_id = request.auth.branch_id
        group_id = (
            selectors.customer_group_of(query["customer_id"]) if query.get("customer_id") else None
        )
        if query.get("barcode"):
            items = _by_barcode(request, query["barcode"].strip(), branch_id, group_id)
        else:
            rows = _sellable()
            if query.get("variant_id"):
                rows = rows.filter(id=query["variant_id"])
            else:
                rows = selectors.search_variants(rows, query["q"]).order_by("product__name", "sku")
            items = _lookup_items(list(rows[: query["limit"]]), branch_id, group_id)
        return Response(s.LookupOut(items, many=True).data)


# ---- Branch overrides (B1-02; API.md 4.5) -------------------------------------------------------


def _check_branch(request: Request, branch_id: UUID) -> None:
    """Only a branch the member may work in (API.md 2: branch scope)."""
    if not may_use_branch(request.auth.membership_id, branch_id):
        raise ApiError("NOT_FOUND", "Branch not found.", status.HTTP_404_NOT_FOUND)


@extend_schema(tags=["catalog"])
class BranchVariantsView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "PUT":
            return [RequireAnyPermission.of("product.price.update", MANAGE)()]
        return [RequirePermission.of(VIEW)()]

    @extend_schema(
        operation_id="branch_variants_list",
        parameters=[s.BranchVariantQuery, *CURSOR_PARAMS],
        responses={200: paged(s.BranchVariantOut, cursor=True)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.BranchVariantQuery, request.query_params)
        _check_branch(request, query["branch_id"])
        rows = BranchVariant.objects.filter(branch_id=query["branch_id"])
        if query.get("variant_id"):
            rows = rows.filter(variant_id=query["variant_id"])
        if query.get("product_id"):
            rows = rows.filter(variant__product_id=query["product_id"])
        paginator = NewestFirstCursorPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(s.BranchVariantOut(page, many=True).data)

    @extend_schema(
        operation_id="branch_variants_put",
        request=s.BranchVariantIn,
        responses={200: s.BranchVariantOut},
    )
    def put(self, request: Request) -> Response:
        data = _valid(s.BranchVariantIn, request.data)
        branch_id, variant_id = data.pop("branch_id"), data.pop("variant_id")
        if not data:
            raise serializers.ValidationError(
                {"sale_price": ["Send sale_price, min_stock or is_active."]}
            )
        member = request.auth.membership_id
        if "sale_price" in data and not role_allows(member, "product.price.update"):
            raise ApiError(
                "PERMISSION_DENIED", "Your role may not change prices.", status.HTTP_403_FORBIDDEN
            )
        if data.keys() - {"sale_price"} and not role_allows(member, MANAGE):
            raise ApiError(
                "PERMISSION_DENIED",
                "Your role may not change the catalog.",
                status.HTTP_403_FORBIDDEN,
            )
        _check_branch(request, branch_id)
        variant = _get(ProductVariant.objects.all(), variant_id)
        row = services.put_branch_variant(_who(request), branch_id, variant, data)
        return Response(s.BranchVariantOut(row).data)


# ---- Customer groups and their prices (B1-02; API.md 4.11; D-087) ------------------------------


class _GroupView(APIView):
    """Reads need customer.view, changes customer.manage."""

    def get_permissions(self) -> list[BasePermission]:
        code = (
            "customer.view"
            if self.request.method in ("GET", "HEAD", "OPTIONS")
            else "customer.manage"
        )
        return [RequirePermission.of(code)()]


@extend_schema(tags=["customers"])
class CustomerGroupsView(_GroupView):
    @extend_schema(
        operation_id="customer_groups_list",
        parameters=[s.SearchQuery, *PAGE_PARAMS],
        responses={200: paged(s.CustomerGroupOut, cursor=False)},
    )
    def get(self, request: Request) -> Response:
        query = _valid(s.SearchQuery, request.query_params)
        rows = CustomerGroup.objects.order_by("name", "id")
        if query.get("q"):
            rows = rows.filter(name__icontains=query["q"])
        paginator = SmallListPagination()
        page = paginator.paginate_queryset(rows, request, view=self) or []
        return paginator.get_paginated_response(s.CustomerGroupOut(page, many=True).data)

    @extend_schema(
        operation_id="customer_groups_create",
        request=s.CustomerGroupIn,
        responses={201: s.CustomerGroupOut},
    )
    def post(self, request: Request) -> Response:
        data = _valid(s.CustomerGroupIn, request.data)
        with _errors():
            group = services.save_customer_group(_who(request), data)
        return Response(s.CustomerGroupOut(group).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=["customers"])
class CustomerGroupView(_GroupView):
    @extend_schema(operation_id="customer_groups_get", responses={200: s.CustomerGroupOut})
    def get(self, request: Request, group_id: UUID) -> Response:
        return Response(s.CustomerGroupOut(_get(CustomerGroup.objects.all(), group_id)).data)

    @extend_schema(
        operation_id="customer_groups_update",
        request=s.CustomerGroupIn,
        responses={200: s.CustomerGroupOut},
    )
    def patch(self, request: Request, group_id: UUID) -> Response:
        group = _get(CustomerGroup.objects.all(), group_id)
        data = _valid(s.CustomerGroupIn, request.data, partial=True)
        with _errors():
            services.save_customer_group(_who(request), data, group)
        return Response(s.CustomerGroupOut(group).data)

    @extend_schema(operation_id="customer_groups_delete", responses={204: None})
    def delete(self, request: Request, group_id: UUID) -> Response:
        group = _get(CustomerGroup.objects.all(), group_id)
        with _errors():
            services.delete_customer_group(_who(request), group)
        return Response(status=status.HTTP_204_NO_CONTENT)


def _group_prices(group: CustomerGroup) -> list[dict[str, Any]]:
    rows = (
        GroupPrice.objects.filter(customer_group=group)
        .select_related("variant__product")
        .order_by("variant__product__name", "variant__sku")
    )
    return [
        {
            "variant": {
                "id": r.variant.id,
                "sku": r.variant.sku,
                "name": r.variant.name,
                "product_id": r.variant.product_id,
                "product_name": r.variant.product.name,
            },
            "price": r.price,
        }
        for r in rows
    ]


@extend_schema(tags=["customers"])
class CustomerGroupPricesView(_GroupView):
    @extend_schema(
        operation_id="customer_groups_prices_get", responses={200: s.GroupPriceOut(many=True)}
    )
    def get(self, request: Request, group_id: UUID) -> Response:
        group = _get(CustomerGroup.objects.all(), group_id)
        return Response(s.GroupPriceOut(_group_prices(group), many=True).data)

    @extend_schema(
        operation_id="customer_groups_prices_put",
        request=s.GroupPricesIn,
        responses={200: s.GroupPricesOut},
    )
    def put(self, request: Request, group_id: UUID) -> Response:
        group = _get(CustomerGroup.objects.all(), group_id)
        prices = [dict(p) for p in _valid(s.GroupPricesIn, request.data)["prices"]]
        with _errors():
            services.set_group_prices(_who(request), group, prices)
        return Response(s.GroupPricesOut({"prices": _group_prices(group)}).data)


@extend_schema(tags=["catalog"])
class LabelsView(APIView):
    """`labels.data` (FR-PR-03, D-065): what barcode labels print, in the order asked, each
    variant repeated `copies` times. The frontend draws the labels as a PDF."""

    def get_permissions(self) -> list[BasePermission]:
        return [RequirePermission.of(VIEW)()]

    @extend_schema(
        operation_id="labels_data",
        parameters=[s.LabelsQuery],
        responses={200: s.LabelOut(many=True)},
    )
    def get(self, request: Request) -> Response:
        query = s.LabelsQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        ids: list[UUID] = query.validated_data["variant_ids"]
        copies: int = query.validated_data["copies"]
        items = selectors.label_items(ids, request.auth.branch_id)
        missing = [str(i) for i in ids if i not in items]
        if missing:  # other shops' variants are unknown here too (RLS)
            raise serializers.ValidationError(
                {"variant_ids": [f"Unknown variant: {', '.join(missing)}"]}
            )
        rows = [
            {
                "variant_id": item.variant_id,
                "name": item.name,
                "name_bn": item.name_bn,
                "sku": item.sku,
                "barcode": item.barcode,
                "barcode_format": item.barcode_format,
                "price": item.price,
            }
            for item in (items[i] for i in ids)
            for _ in range(copies)
        ]
        return Response(s.LabelOut(rows, many=True).data)
