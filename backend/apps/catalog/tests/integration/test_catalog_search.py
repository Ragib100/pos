"""Product search (FR-S-01, NFR-02, NFR-09, D-086): English, Bangla, SKU, barcode and searchable
custom fields, and results within 1 second across 50,000 products."""

import time
import unicodedata

from django.db import connection
from django.test import tag

from apps.catalog.models import AttributeDefinition, Product
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase

BANGLA_WORDS = ["চাল", "ডাল", "তেল", "চিনি", "লবণ"]


@tag("integration")
class SearchTests(CatalogApiTestCase):
    def names(self, response) -> list[str]:
        return sorted(p["name"] for p in response.data["results"])

    def test_english_bangla_sku_barcode_and_custom_fields(self) -> None:
        self.product(name="Miniket Rice", name_bn="মিনিকেট চাল")
        self.product(
            name="Lentil",
            name_bn="মসুর ডাল",
            variants=[{"sku": "DAL-9", "sale_price": "120.00", "barcodes": ["2000000000999"]}],
        )
        get = lambda q: self.owner.get("/api/v1/products", {"q": q})  # noqa: E731
        self.assertEqual(self.names(get("rice")), ["Miniket Rice"])  # any case, part of a word
        self.assertEqual(self.names(get("চাল")), ["Miniket Rice"])
        self.assertEqual(self.names(get("dal-9")), ["Lentil"])  # SKU, any case
        self.assertEqual(self.names(get("2000000000999")), ["Lentil"])  # barcode, exact
        self.assertEqual(self.names(get("200000000099")), [])  # a barcode must match fully
        # Bangla typed in another Unicode form (decomposed) still matches the stored text.
        decomposed = unicodedata.normalize("NFD", "মসুর")
        self.assertEqual(self.names(get(decomposed)), ["Lentil"])

        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id,
            key="generic",
            label="Generic",
            data_type="text",
            is_searchable=True,
        )
        AttributeDefinition.objects.create(
            shop_id=self.shop_a.id, key="maker", label="Maker", data_type="text"
        )
        self.product(
            name="Napa",
            attributes={"generic": "Paracetamol", "maker": "Beximco"},
            variants=[{"sku": "NAPA", "sale_price": "12.00"}],
        )
        self.assertEqual(self.names(get("paracetamol")), ["Napa"])  # searchable field
        self.assertEqual(self.names(get("beximco")), [])  # field not marked searchable

        variants = self.owner.get("/api/v1/variants", {"q": "মিনিকেট"}).data["results"]
        self.assertEqual([v["sku"] for v in variants], ["TEA-1"])

    def test_search_is_fast_across_50000_products(self) -> None:
        self.use_shops(self.shop_a)
        words = "ARRAY[" + ",".join(f"'{w}'" for w in BANGLA_WORDS) + "]"
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                INSERT INTO products (id, shop_id, base_unit_id, name, name_bn, description,
                    product_type, is_weighted, track_stock, track_batches, has_expiry,
                    allow_negative_stock, attributes, image_path, status, created_at, updated_at)
                SELECT gen_random_uuid(), %s, %s, 'Product ' || i || ' ' || md5(i::text),
                    ({words})[i %% 5 + 1] || ' ' || md5(i::text), '', 'simple', false, true,
                    false, false, false, '{{}}', '', 'active', now(), now()
                FROM generate_series(1, 50000) AS i
                """,
                [self.shop_a.id, self.pcs.id],
            )
            cursor.execute(
                """
                INSERT INTO product_variants (id, shop_id, product_id, sku, name, option_values,
                    cost_price, sale_price, is_default, status, created_at, updated_at)
                SELECT gen_random_uuid(), shop_id, id, 'SKU-' || substr(md5(id::text), 1, 12), '',
                    '{}', 8, 10, true, 'active', now(), now()
                FROM products WHERE shop_id = %s
                """,
                [self.shop_a.id],
            )
        self.product(
            name="Special Lentil",
            name_bn="মসুর ডাল বিশেষ",
            variants=[{"sku": "LENTIL-X", "sale_price": "130.00", "barcodes": ["2000000000777"]}],
        )
        self.assertEqual(Product.objects.count(), 50001)
        for q, expected in [
            ("মসুর", 1),  # rare Bangla word
            ("special lentil", 1),
            ("lentil-x", 1),
            ("2000000000777", 1),
            ("চিনি", 50),  # common Bangla word: first page of 10,000 matches
            ("product 4999", 11),  # Product 4999, 49990..49999
        ]:
            start = time.perf_counter()
            response = self.owner.get("/api/v1/products", {"q": q})
            elapsed = time.perf_counter() - start
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data["results"]), expected, q)
            self.assertLess(elapsed, 1.0, f"search for {q!r} took {elapsed:.2f} s")
