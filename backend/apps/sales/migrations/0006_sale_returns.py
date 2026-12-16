"""Returns and refunds (B1-09, DATA-DICTIONARY 4.6, 4.7, D-103): `sale_returns`, their lines,
and `payments.sale_return_id` for refunds paid out. Both tables are under RLS; every reference
is a composite "same shop" key (ER-DIAGRAM)."""

import apps.core.models
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.core.rls import enable_rls

SAME_SHOP_FKS = [
    ("sale_returns", "branch_id", "branches"),
    ("sale_returns", "sale_id", "sales"),
    ("sale_returns", "shift_id", "shifts"),
    ("sale_returns", "exchange_sale_id", "sales"),
    ("sale_return_items", "sale_return_id", "sale_returns"),
    ("sale_return_items", "sale_item_id", "sale_items"),
    ("sale_return_items", "variant_id", "product_variants"),
    ("sale_return_items", "batch_id", "stock_batches"),
    ("payments", "sale_return_id", "sale_returns"),
]


def same_shop_fk(table, column, target):
    name = f"{table}_{column.removesuffix('_id')}_same_shop_fk"
    return migrations.RunSQL(
        sql=f"ALTER TABLE {table} ADD CONSTRAINT {name} "
        f"FOREIGN KEY (shop_id, {column}) REFERENCES {target} (shop_id, id)",
        reverse_sql=f"ALTER TABLE {table} DROP CONSTRAINT {name}",
    )


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0013_purchasing_approvals"),
        ("catalog", "0002_search_indexes"),
        ("inventory", "0002_protect_stock_movements"),
        ("sales", "0005_customer_payment_methods"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="SaleReturnItem",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=apps.core.models.uuid7,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("quantity", models.DecimalField(decimal_places=3, max_digits=14)),
                ("refund_amount", models.DecimalField(decimal_places=2, max_digits=14)),
                (
                    "sd_amount",
                    models.DecimalField(decimal_places=2, default=0, max_digits=14),
                ),
                (
                    "tax_amount",
                    models.DecimalField(decimal_places=2, default=0, max_digits=14),
                ),
                (
                    "item_condition",
                    models.CharField(
                        choices=[("good", "Good"), ("damaged", "Damaged")],
                        max_length=10,
                    ),
                ),
            ],
            options={
                "db_table": "sale_return_items",
            },
        ),
        migrations.CreateModel(
            name="SaleReturn",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=apps.core.models.uuid7,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("return_no", models.CharField(max_length=64)),
                (
                    "credit_note_no",
                    models.CharField(blank=True, max_length=64, null=True),
                ),
                (
                    "refund_type",
                    models.CharField(
                        choices=[
                            ("cash_back", "Cash back"),
                            ("store_credit", "Store credit"),
                            ("exchange", "Exchange"),
                        ],
                        max_length=15,
                    ),
                ),
                ("refund_total", models.DecimalField(decimal_places=2, max_digits=14)),
                ("client_request_id", models.CharField(max_length=64)),
                ("reason", models.TextField(blank=True, default="")),
                (
                    "approved_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "branch",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="accounts.branch",
                    ),
                ),
                (
                    "exchange_sale",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="sales.sale",
                    ),
                ),
                (
                    "processed_by",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "sale",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="returns",
                        to="sales.sale",
                    ),
                ),
                (
                    "shift",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="accounts.shift",
                    ),
                ),
                (
                    "shop",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="accounts.shop",
                    ),
                ),
            ],
            options={
                "db_table": "sale_returns",
            },
        ),
        migrations.AddField(
            model_name="payment",
            name="sale_return",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="payments",
                to="sales.salereturn",
            ),
        ),
        migrations.AddIndex(
            model_name="payment",
            index=models.Index(
                fields=["shop", "sale_return"], name="payments_shop_return_idx"
            ),
        ),
        migrations.AddField(
            model_name="salereturnitem",
            name="batch",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="inventory.stockbatch",
            ),
        ),
        migrations.AddField(
            model_name="salereturnitem",
            name="sale_item",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="sales.saleitem",
            ),
        ),
        migrations.AddField(
            model_name="salereturnitem",
            name="sale_return",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="items",
                to="sales.salereturn",
            ),
        ),
        migrations.AddField(
            model_name="salereturnitem",
            name="shop",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="accounts.shop",
            ),
        ),
        migrations.AddField(
            model_name="salereturnitem",
            name="variant",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="catalog.productvariant",
            ),
        ),
        migrations.AddIndex(
            model_name="salereturn",
            index=models.Index(
                fields=["shop", "sale"], name="sale_returns_shop_sale_idx"
            ),
        ),
        migrations.AddIndex(
            model_name="salereturn",
            index=models.Index(
                fields=["shop", "branch", "-created_at"],
                name="sale_returns_shop_branch_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="salereturn",
            index=models.Index(
                fields=["shop", "shift"], name="sale_returns_shop_shift_idx"
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.UniqueConstraint(
                fields=("shop", "client_request_id"),
                name="sale_returns_client_request_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.UniqueConstraint(
                fields=("shop", "branch", "return_no"),
                name="sale_returns_return_no_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.UniqueConstraint(
                condition=models.Q(("credit_note_no__isnull", False)),
                fields=("shop", "branch", "credit_note_no"),
                name="sale_returns_credit_note_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.UniqueConstraint(
                fields=("shop", "id"), name="sale_returns_shop_id_unique"
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("refund_type__in", ["cash_back", "store_credit", "exchange"])
                ),
                name="sale_returns_refund_type_valid",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.CheckConstraint(
                condition=models.Q(("refund_total__gte", 0)),
                name="sale_returns_refund_not_negative",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturn",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("exchange_sale__isnull", True), ("refund_type", "exchange"), _connector="OR"
                ),
                name="sale_returns_exchange_sale",
            ),
        ),
        migrations.AddIndex(
            model_name="salereturnitem",
            index=models.Index(
                fields=["shop", "sale_return"], name="sale_ret_items_shop_ret_idx"
            ),
        ),
        migrations.AddIndex(
            model_name="salereturnitem",
            index=models.Index(
                fields=["shop", "sale_item"], name="sale_ret_items_shop_item_idx"
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturnitem",
            constraint=models.UniqueConstraint(
                fields=("sale_return", "sale_item"),
                name="sale_return_items_line_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturnitem",
            constraint=models.UniqueConstraint(
                fields=("shop", "id"), name="sale_return_items_shop_id_unique"
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturnitem",
            constraint=models.CheckConstraint(
                condition=models.Q(("quantity__gt", 0)),
                name="sale_return_items_quantity_positive",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturnitem",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("refund_amount__gte", 0),
                    ("sd_amount__gte", 0),
                    ("tax_amount__gte", 0),
                ),
                name="sale_return_items_amounts_not_negative",
            ),
        ),
        migrations.AddConstraint(
            model_name="salereturnitem",
            constraint=models.CheckConstraint(
                condition=models.Q(("item_condition__in", ["good", "damaged"])),
                name="sale_return_items_condition_valid",
            ),
        ),
        enable_rls("sale_returns"),
        enable_rls("sale_return_items"),
        *(same_shop_fk(*fk) for fk in SAME_SHOP_FKS),
    ]
