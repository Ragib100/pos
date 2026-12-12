"""Product import and export as CSV or Excel (FR-PR-04, D-035, D-086).

One row per variant. A row whose SKU exists updates that variant and its product; a blank cell
keeps the current value. Other rows create products: a simple or service product per row, and the
rows of a variable product (same `product_name`) become its variants. Every row is checked before
anything is written, and the file is applied whole or not at all."""

import csv
import io
import unicodedata
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db import transaction
from django.db.models import QuerySet
from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font

from apps.catalog import services
from apps.catalog.models import (
    AttributeDefinition,
    Brand,
    Category,
    Product,
    ProductVariant,
    TaxRate,
    Unit,
    VariantBarcode,
)

MAX_ROWS = 5000
ATTR_PREFIX = "attr:"
COLUMNS = [
    "sku",
    "product_name",
    "product_name_bn",
    "product_type",
    "variant_name",
    "option_values",
    "category",
    "brand",
    "base_unit",
    "tax_rate",
    "cost_price",
    "sale_price",
    "barcodes",
    "is_weighted",
    "track_stock",
    "track_batches",
    "has_expiry",
    "status",
]
REQUIRED_COLUMNS = ("sku", "product_name", "base_unit", "sale_price")
IMPORT_TYPES = ("simple", "variable", "service")  # a combo needs its components: add it in the app
FLAGS = ("is_weighted", "track_stock", "track_batches", "has_expiry")
_TRUE = {"true", "yes", "1", "y"}
_FALSE = {"false", "no", "0", "n"}


class FileError(Exception):
    """The file as a whole cannot be read (wrong format, no header, too many rows)."""


@dataclass
class RowError:
    row: int
    field: str
    message: str


@dataclass
class Result:
    rows_total: int = 0
    rows_created: int = 0
    rows_updated: int = 0
    errors: list[RowError] = field(default_factory=list)


def columns(definitions: Iterable[AttributeDefinition]) -> list[str]:
    return COLUMNS + [f"{ATTR_PREFIX}{d.key}" for d in definitions]


# Reading files ------------------------------------------------------------------------------------


def _cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():  # Excel stores 8901234567890 as a float
        value = int(value)
    if isinstance(value, date):
        value = value.isoformat()[:10]
    return unicodedata.normalize("NFC", str(value).strip())


def read_rows(content: bytes, file_format: str) -> tuple[list[str], list[dict[str, str]]]:
    """Header and data rows as text, header names in lower case. Fully blank rows are skipped."""
    if file_format == "xlsx":
        try:
            sheet = load_workbook(io.BytesIO(content), read_only=True, data_only=True).worksheets[0]
        except Exception as exc:  # openpyxl raises many types for a broken file
            raise FileError("This is not an Excel (.xlsx) file.") from exc
        raw: Iterator[list[str]] = (
            [_cell(v) for v in r] for r in sheet.iter_rows(values_only=True)
        )
    else:
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise FileError("Save the CSV file as UTF-8.") from exc
        raw = ([_cell(v) for v in r] for r in csv.reader(io.StringIO(text)))
    header = next(raw, None)
    if not header or not any(header):
        raise FileError("The file has no header row.")
    names = [h.lower() for h in header]
    rows: list[dict[str, str]] = []
    for values in raw:
        if not any(values):
            continue
        if len(rows) == MAX_ROWS:
            raise FileError(f"A file may have at most {MAX_ROWS} rows; split it into parts.")
        rows.append({n: (values[i] if i < len(values) else "") for i, n in enumerate(names) if n})
    return names, rows


# Checking rows ------------------------------------------------------------------------------------


class _Bad(Exception):
    def __init__(self, column: str, message: str) -> None:
        super().__init__(message)
        self.column = column


def _bool(value: str, column: str) -> bool:
    if value.lower() in _TRUE:
        return True
    if value.lower() in _FALSE:
        return False
    raise _Bad(column, "Use yes or no.")


def _money(value: str, column: str) -> Decimal:
    try:
        amount = Decimal(value.replace(",", ""))
    except InvalidOperation:
        raise _Bad(column, "Not a number.") from None
    if amount < 0 or amount != amount.quantize(Decimal("0.01")) or amount >= Decimal("1e12"):
        raise _Bad(column, "Use an amount of 0 or more with at most 2 decimals.")
    return amount


def _options(value: str) -> dict[str, str]:
    """`size=M; color=Red` -> {"size": "M", "color": "Red"}."""
    out: dict[str, str] = {}
    for part in filter(None, (p.strip() for p in value.split(";"))):
        key, sep, val = part.partition("=")
        if not sep or not key.strip() or not val.strip():
            raise _Bad("option_values", "Write options as name=value; name=value.")
        out[key.strip()] = val.strip()
    return out


@dataclass
class _Plan:
    """What one row will do: create a new variant (and maybe its product) or update one."""

    row: int
    sku: str
    product: dict[str, Any]
    variant: dict[str, Any]
    barcodes: list[str]
    category_name: str | None
    brand_name: str | None
    existing: ProductVariant | None = None


class _Checker:
    def __init__(self, rows: list[dict[str, str]]) -> None:
        self.definitions = {d.key: d for d in AttributeDefinition.objects.all()}
        self.units = {u.code.lower(): u for u in Unit.objects.all()}
        self.taxes = {t.name.lower(): t for t in TaxRate.objects.filter(status="active")}
        self.categories: dict[str, list[Category]] = {}
        for c in Category.objects.all():
            self.categories.setdefault(c.name.lower(), []).append(c)
        self.brands = {b.name.lower(): b for b in Brand.objects.all()}
        skus = [r.get("sku", "") for r in rows]
        self.existing = {
            v.sku: v for v in ProductVariant.objects.select_related("product").filter(sku__in=skus)
        }
        codes = [b for r in rows for b in _split_barcodes(r.get("barcodes", ""))]
        self.barcode_owner = dict(
            VariantBarcode.objects.filter(barcode__in=codes).values_list("barcode", "variant_id")
        )

    def plan(self, number: int, row: dict[str, str]) -> _Plan:
        sku = row.get("sku", "")
        if not sku:
            raise _Bad("sku", "Required.")
        if len(sku) > 64:
            raise _Bad("sku", "At most 64 characters.")
        existing = self.existing.get(sku)
        product = self._product_fields(row, existing)
        variant = self._variant_fields(row, existing)
        barcodes = _split_barcodes(row.get("barcodes", ""))
        for code in barcodes:
            owner = self.barcode_owner.get(code)
            if owner is not None and (existing is None or owner != existing.id):
                raise _Bad("barcodes", f"Barcode {code} is already used by another item.")
        if variant.get("scale_plu"):
            raise _Bad("barcodes", "Scale codes are set in the app.")
        return _Plan(
            number,
            sku,
            product,
            variant,
            barcodes,
            category_name=row.get("category") or None,
            brand_name=row.get("brand") or None,
            existing=existing,
        )

    def _product_fields(
        self, row: dict[str, str], existing: ProductVariant | None
    ) -> dict[str, Any]:
        out: dict[str, Any] = {}
        current = existing.product if existing else None
        name = row.get("product_name", "")
        if name:
            out["name"] = name[:255]
        elif current is None:
            raise _Bad("product_name", "Required.")
        if row.get("product_name_bn"):
            out["name_bn"] = row["product_name_bn"][:255]
        kind = (row.get("product_type") or "").lower()
        if kind:
            if kind not in IMPORT_TYPES:
                raise _Bad("product_type", "Use simple, variable or service.")
            if current is not None and kind != current.product_type:
                raise _Bad("product_type", "The kind of a product cannot change.")
        if current is None:
            out["product_type"] = kind or "simple"
        unit_code = (row.get("base_unit") or "").lower()
        if unit_code:
            unit = self.units.get(unit_code)
            if unit is None:
                raise _Bad("base_unit", f"No unit with code {row['base_unit']}.")
            if current is not None and unit.id != current.base_unit_id:
                raise _Bad("base_unit", "The base unit of a product cannot change.")
            out["base_unit"] = unit
        elif current is None:
            raise _Bad("base_unit", "Required.")
        if row.get("tax_rate"):
            tax = self.taxes.get(row["tax_rate"].lower())
            if tax is None:
                raise _Bad("tax_rate", f"No active tax rate named {row['tax_rate']}.")
            out["tax_rate"] = tax
        if row.get("category"):
            found = self.categories.get(row["category"].lower(), [])
            if len(found) > 1:
                raise _Bad("category", "Several categories have this name; set it in the app.")
            out["category"] = found[0] if found else None
        if row.get("brand"):
            out["brand"] = self.brands.get(row["brand"].lower())
        for flag in FLAGS:
            if row.get(flag):
                out[flag] = _bool(row[flag], flag)
        if row.get("status"):
            if row["status"].lower() not in ("active", "inactive"):
                raise _Bad("status", "Use active or inactive.")
            out["status"] = row["status"].lower()
        out["attributes"] = self._attributes(row, current)
        return out

    def _attributes(self, row: dict[str, str], current: Product | None) -> dict[str, Any]:
        values: dict[str, Any] = dict(current.attributes) if current else {}
        for key, definition in self.definitions.items():
            text = row.get(f"{ATTR_PREFIX}{key}", "")
            if text:
                values[key] = (
                    _bool(text, ATTR_PREFIX + key) if definition.data_type == "bool" else text
                )
        try:
            return services.clean_attributes(values, self.definitions)
        except services.InvalidInput as exc:
            raise _Bad("attributes", str(exc)) from None

    def _variant_fields(
        self, row: dict[str, str], existing: ProductVariant | None
    ) -> dict[str, Any]:
        out: dict[str, Any] = {}
        if row.get("variant_name"):
            out["name"] = row["variant_name"][:255]
        if row.get("option_values"):
            out["option_values"] = _options(row["option_values"])
        if row.get("cost_price"):
            out["cost_price"] = _money(row["cost_price"], "cost_price")
        if row.get("sale_price"):
            out["sale_price"] = _money(row["sale_price"], "sale_price")
        elif existing is None:
            raise _Bad("sale_price", "Required.")
        if row.get("status"):
            out["status"] = row["status"].lower()
        return out


def _split_barcodes(value: str) -> list[str]:
    return [b.strip() for b in value.split("|") if b.strip()]


def _check_file(names: list[str], rows: list[dict[str, str]], result: Result) -> list[_Plan]:
    known = set(columns(AttributeDefinition.objects.all()))
    for name in names:
        if name and name not in known:
            result.errors.append(RowError(1, name, "Unknown column."))
    for name in REQUIRED_COLUMNS:
        if name not in names:
            result.errors.append(RowError(1, name, "This column is required."))
    if result.errors:
        return []
    checker = _Checker(rows)
    plans: list[_Plan] = []
    seen_sku: dict[str, int] = {}
    seen_barcode: dict[str, int] = {}
    for number, row in enumerate(rows, start=2):
        try:
            plan = checker.plan(number, row)
        except _Bad as bad:
            result.errors.append(RowError(number, bad.column, str(bad)))
            continue
        if plan.sku in seen_sku:
            result.errors.append(RowError(number, "sku", f"Same SKU as row {seen_sku[plan.sku]}."))
            continue
        seen_sku[plan.sku] = number
        clash = next((b for b in plan.barcodes if b in seen_barcode), None)
        if clash:
            result.errors.append(
                RowError(
                    number, "barcodes", f"Barcode {clash} is also in row {seen_barcode[clash]}."
                )
            )
            continue
        seen_barcode.update({b: number for b in plan.barcodes})
        plans.append(plan)
    _check_groups(plans, result)
    return plans


def _check_groups(plans: list[_Plan], result: Result) -> None:
    """New simple and service products have one variant each; new variable products group their
    rows by name and may join an existing variable product of the same name."""
    variable_names = [p.product["name"] for p in plans if _new_variable(p)]
    taken = {
        name.lower()
        for name in Product.objects.filter(name__in=variable_names)
        .exclude(product_type="variable")
        .values_list("name", flat=True)
    }
    for plan in plans:
        if _new_variable(plan) and plan.product["name"].lower() in taken:
            result.errors.append(
                RowError(plan.row, "product_name", "A product of another kind has this name.")
            )


def _new_variable(plan: _Plan) -> bool:
    return plan.existing is None and plan.product.get("product_type") == "variable"


# Writing --------------------------------------------------------------------------------------


def _named(
    who: services.Who, model: type[Category] | type[Brand], cache: dict[str, Any], name: str | None
) -> Any:
    """A category or brand named in the file and not found is created (D-086)."""
    if not name:
        return None
    key = name.lower()
    if key not in cache:
        cache[key] = model.objects.create(shop_id=who.shop_id, name=name[:200])
    return cache[key]


def _apply(who: services.Who, plans: list[_Plan], result: Result) -> None:
    categories: dict[str, Category] = {}
    brands: dict[str, Brand] = {}
    groups: dict[str, Product] = {
        p.name.lower(): p for p in Product.objects.filter(product_type="variable")
    }
    new_barcodes: list[VariantBarcode] = []
    for plan in plans:
        fields = dict(plan.product)
        if "category" in fields and fields["category"] is None:
            fields["category"] = _named(who, Category, categories, plan.category_name)
        if "brand" in fields and fields["brand"] is None:
            fields["brand"] = _named(who, Brand, brands, plan.brand_name)
        if plan.existing is not None:
            product = plan.existing.product
            for key, value in fields.items():
                setattr(product, key, value)
            product.save()
            variant = plan.existing
            for key, value in plan.variant.items():
                setattr(variant, key, value)
            variant.save()
            have = set(variant.barcodes.values_list("barcode", flat=True))
            codes = [b for b in plan.barcodes if b not in have]
            result.rows_updated += 1
        else:
            kind = fields["product_type"]
            group = groups.get(fields["name"].lower()) if kind == "variable" else None
            if group is None:
                group = Product.objects.create(shop_id=who.shop_id, **fields)
                if kind == "variable":
                    groups[group.name.lower()] = group
            product = group
            variant = ProductVariant.objects.create(
                shop_id=who.shop_id,
                product=product,
                sku=plan.sku,
                is_default=kind != "variable",
                **plan.variant,
            )
            codes = plan.barcodes
            result.rows_created += 1
        new_barcodes += [
            VariantBarcode(shop_id=who.shop_id, variant=variant, barcode=c) for c in codes
        ]
    VariantBarcode.objects.bulk_create(new_barcodes)
    services.record_import(who, result.rows_created, result.rows_updated)


def import_products(who: services.Who, content: bytes, file_format: str, apply: bool) -> Result:
    """`products.import`: `apply=False` only checks (dry run). With `apply=True` the file is
    written in one transaction, and only when no row has an error (D-086)."""
    names, rows = read_rows(content, file_format)
    result = Result(rows_total=len(rows))
    plans = _check_file(names, rows, result)
    if apply and not result.errors:
        with transaction.atomic():
            _apply(who, plans, result)
    return result


# Export and template ------------------------------------------------------------------------------


def _join_options(values: dict[str, Any]) -> str:
    return "; ".join(f"{k}={v}" for k, v in values.items())


def _flag(value: bool) -> str:
    return "yes" if value else "no"


def export_rows(
    products: QuerySet[Product], definitions: list[AttributeDefinition], sees_cost: bool
) -> Iterator[list[str]]:
    """One row per variant, in the import layout, so an export can be edited and imported back.
    Cost prices are blank for roles that may not see them."""
    rows = (
        ProductVariant.objects.filter(product__in=products)
        .select_related("product__category", "product__brand", "product__base_unit")
        .select_related("product__tax_rate")
        .prefetch_related("barcodes")
        .order_by("product__name", "product_id", "sku")
    )
    for v in rows.iterator(chunk_size=1000):
        p = v.product
        yield [
            v.sku,
            p.name,
            p.name_bn,
            p.product_type,
            v.name,
            _join_options(v.option_values),
            p.category.name if p.category else "",
            p.brand.name if p.brand else "",
            p.base_unit.code,
            p.tax_rate.name if p.tax_rate else "",
            f"{v.cost_price:.2f}" if sees_cost else "",
            f"{v.sale_price:.2f}",
            "|".join(sorted(b.barcode for b in v.barcodes.all())),
            *(_flag(getattr(p, f)) for f in FLAGS),
            v.status,
            *(_export_attribute(p.attributes.get(d.key)) for d in definitions),
        ]


def _export_attribute(value: Any) -> str:
    if isinstance(value, bool):
        return _flag(value)
    return "" if value is None else str(value)


def csv_chunks(header: list[str], rows: Iterable[list[str]]) -> Iterator[str]:
    """CSV text with a byte-order mark so Excel opens Bangla text correctly."""
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    buffer.write("﻿")
    writer.writerow(header)
    for number, row in enumerate(rows, start=1):
        writer.writerow(row)
        if number % 500 == 0:
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate()
    yield buffer.getvalue()


def xlsx_bytes(header: list[str], rows: Iterable[list[str]]) -> bytes:
    book = Workbook(write_only=True)
    sheet = book.create_sheet("Products")
    sheet.freeze_panes = "A2"
    bold = Font(bold=True)
    sheet.append([_bold_cell(sheet, name, bold) for name in header])
    for row in rows:
        sheet.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _bold_cell(sheet: Any, value: str, font: Font) -> Any:
    cell = WriteOnlyCell(sheet, value=value)
    cell.font = font
    return cell
