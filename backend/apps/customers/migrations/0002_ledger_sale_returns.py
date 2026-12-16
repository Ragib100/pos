"""Ledger entries name the return behind them (B1-09, D-039, D-103), through a composite "same
shop" key like their `sale_id`."""

import django.db.models.deletion
from django.db import migrations, models

SAME_SHOP_FKS = [
    ("customer_ledger", "sale_return_id", "sale_returns"),
    ("loyalty_transactions", "sale_return_id", "sale_returns"),
    ("gift_card_transactions", "sale_return_id", "sale_returns"),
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
        ("customers", "0001_initial"),
        ("sales", "0006_sale_returns"),
    ]

    operations = [
        migrations.AddField(
            model_name="customerledger",
            name="sale_return",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="sales.salereturn",
            ),
        ),
        migrations.AddField(
            model_name="giftcardtransaction",
            name="sale_return",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="sales.salereturn",
            ),
        ),
        migrations.AddField(
            model_name="loyaltytransaction",
            name="sale_return",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to="sales.salereturn",
            ),
        ),
        *(same_shop_fk(*fk) for fk in SAME_SHOP_FKS),
    ]
