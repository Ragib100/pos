from django.test import SimpleTestCase, tag

from apps.core.indexes import shop_index


@tag("unit")
class ShopIndexTests(SimpleTestCase):
    def test_puts_shop_first(self) -> None:
        index = shop_index("-created_at", "status")
        self.assertEqual(index.fields, ["shop", "-created_at", "status"])

    def test_shop_alone(self) -> None:
        self.assertEqual(shop_index().fields, ["shop"])

    def test_passes_name_and_options(self) -> None:
        index = shop_index("code", name="variant_shop_code", include=["name"])
        self.assertEqual(index.name, "variant_shop_code")
        self.assertEqual(index.include, ("name",))

    def test_refuses_shop_in_fields(self) -> None:
        with self.assertRaises(ValueError):
            shop_index("shop_id", "code")
