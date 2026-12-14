"""B1-08: give every existing shop the credit, gift card, loyalty and store-credit payment
methods (new shops get them from `add_default_payment_methods`). `payment_methods` has forced
RLS, so the migration sets the shop context for all shops while it writes."""

from django.db import migrations

NEW_METHODS = [
    ("credit", "Credit", "বাকি"),
    ("gift_card", "Gift card", "গিফট কার্ড"),
    ("loyalty", "Loyalty points", "লয়্যালটি পয়েন্ট"),
    ("store_credit", "Store credit", "স্টোর ক্রেডিট"),
]


def add_methods(apps, schema_editor):
    from apps.core.tenancy import set_shop_context

    shop_ids = list(apps.get_model("accounts", "Shop").objects.values_list("id", flat=True))
    if not shop_ids:
        return
    set_shop_context(shop_ids, using=schema_editor.connection.alias)
    method = apps.get_model("sales", "PaymentMethod")
    for shop_id in shop_ids:
        for code, name, name_bn in NEW_METHODS:
            method.objects.get_or_create(
                shop_id=shop_id,
                code=code,
                defaults={"name": name, "name_bn": name_bn, "requires_reference": False},
            )
    set_shop_context([], using=schema_editor.connection.alias)


class Migration(migrations.Migration):
    dependencies = [("sales", "0004_receipt_templates")]

    operations = [migrations.RunPython(add_methods, migrations.RunPython.noop)]
