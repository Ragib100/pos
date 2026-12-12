"""Product images (D-036): PNG or JPEG up to 2 MB, stored under the shop's folder, served through
short-lived signed URLs."""

import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings, tag
from rest_framework.test import APIClient

from apps.accounts.models import Membership
from apps.catalog.models import Product
from apps.catalog.tests.integration.test_catalog_api import CatalogApiTestCase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


@tag("integration")
class ProductImageTests(CatalogApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.media = tempfile.TemporaryDirectory()
        storages = {
            "default": {
                "BACKEND": "django.core.files.storage.FileSystemStorage",
                "OPTIONS": {"location": self.media.name},
            },
            "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
        }
        self.storage = override_settings(STORAGES=storages, FILES_ON_R2=False)
        self.storage.enable()
        self.product_id = self.product().data["id"]

    def tearDown(self) -> None:
        self.storage.disable()
        self.media.cleanup()
        super().tearDown()

    def upload(self, content: bytes, name: str = "tea.png", client=None):
        return (client or self.owner).put(
            f"/api/v1/products/{self.product_id}/image",
            {"file": SimpleUploadedFile(name, content)},
            format="multipart",
        )

    def stored_files(self) -> list[Path]:
        return [p for p in Path(self.media.name).rglob("*") if p.is_file()]

    def test_upload_serve_and_replace(self) -> None:
        response = self.upload(PNG)
        self.assertEqual(response.status_code, 200)
        url = response.data["image_url"]
        self.assertTrue(url.startswith("/api/v1/files/"))
        path = Product.objects.get(id=self.product_id).image_path
        self.assertTrue(path.startswith(f"{self.shop_a.id}/products/{self.product_id}/"))
        self.assertTrue(path.endswith(".png"))

        served = APIClient().get(url)  # no session: the signed token is the permission
        self.assertEqual((served.status_code, served["Content-Type"]), (200, "image/png"))
        self.assertEqual(b"".join(served.streaming_content), PNG)
        self.assertTrue(self.owner.get(f"/api/v1/products/{self.product_id}").data["image_url"])

        with self.captureOnCommitCallbacks(execute=True):
            replaced = self.upload(JPEG, "tea.jpg")  # the file name does not decide the type
        self.assertEqual(replaced.status_code, 200)
        self.assertEqual([p.suffix for p in self.stored_files()], [".jpg"])  # old one deleted

    def test_type_size_and_permissions(self) -> None:
        gif = self.upload(b"GIF89a" + b"\x00" * 10, "fake.png")
        self.assertEqual((gif.status_code, self.error_code(gif)), (400, "VALIDATION_ERROR"))
        big = self.upload(PNG + b"\x00" * (2 * 1024 * 1024), "big.png")
        self.assertEqual((big.status_code, self.error_code(big)), (400, "VALIDATION_ERROR"))
        cashier = self.cashier("catalog.view")
        self.assertEqual(self.upload(PNG, client=cashier).status_code, 403)
        self.assertEqual(self.stored_files(), [])

    def test_forged_and_expired_links(self) -> None:
        url = self.upload(PNG).data["image_url"]
        self.assertEqual(APIClient().get(url[:-3] + "xyz").status_code, 404)
        with override_settings(FILE_URL_SECONDS=-1):
            self.assertEqual(APIClient().get(url).status_code, 404)

    def test_other_shop_cannot_upload(self) -> None:
        self.use_shops(self.shop_b)
        alice_b = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), alice_b, self.b1).data["token"]
        )
        self.assertEqual(self.upload(PNG, client=shop_b).status_code, 404)
        self.assertEqual(self.stored_files(), [])
