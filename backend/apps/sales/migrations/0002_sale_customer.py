"""`sales.customer_id` becomes a reference to `customers` (B2-08, D-093). The column stays; the
link is the composite "same shop" key, so a sale can only name its own shop's customer."""

import django.db.models.deletion
from django.db import migrations, models



class Migration(migrations.Migration):
    dependencies = [
        ("sales", "0001_initial"),
        ("customers", "0001_initial"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveField(model_name="sale", name="customer_id"),
                migrations.AddField(
                    model_name="sale",
                    name="customer",
                    field=models.ForeignKey(
                        blank=True,
                        db_constraint=False,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="+",
                        to="customers.customer",
                    ),
                ),
            ],
            database_operations=[
                migrations.RunSQL(
                    sql="ALTER TABLE sales ADD CONSTRAINT sales_customer_same_shop_fk "
                    "FOREIGN KEY (shop_id, customer_id) REFERENCES customers (shop_id, id)",
                    reverse_sql="ALTER TABLE sales DROP CONSTRAINT sales_customer_same_shop_fk",
                ),
            ],
        ),
        migrations.AddIndex(
            model_name="sale",
            index=models.Index(
                fields=["shop", "customer", "-sold_at"], name="sales_shop_customer_idx"
            ),
        ),
    ]
