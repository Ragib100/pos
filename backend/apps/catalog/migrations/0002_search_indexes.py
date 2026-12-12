"""Fast product search (NFR-02, D-086): trigram indexes for case-insensitive "contains" search on
product names (English and Bangla), variant names and SKUs. Django's `icontains` compares
UPPER(column::text), so the indexes are on that expression."""

from django.contrib.postgres.operations import TrigramExtension
from django.db import migrations

INDEXES = [
    ("products_name_trgm", "products", "name"),
    ("products_name_bn_trgm", "products", "name_bn"),
    ("variants_sku_trgm", "product_variants", "sku"),
    ("variants_name_trgm", "product_variants", "name"),
]


class Migration(migrations.Migration):
    dependencies = [("catalog", "0001_initial")]

    operations = [
        # pg_trgm is a trusted extension: the migration role (database owner) may create it.
        TrigramExtension(),
        *(
            migrations.RunSQL(
                f"CREATE INDEX {name} ON {table} USING gin ((UPPER({column}::text)) gin_trgm_ops)",
                f"DROP INDEX {name}",
            )
            for name, table, column in INDEXES
        ),
    ]
