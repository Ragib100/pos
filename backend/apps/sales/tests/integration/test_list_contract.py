"""The published schema matches what list endpoints really return (D-092). A list that pages
must declare `{results, next}` (or `{results, count, next}`), and a plain list an array: the
frontend's types are generated from the schema, and its tests run against a mock built from it,
so a wrong declaration only shows up against the real backend."""

from typing import Any

from django.test import tag
from drf_spectacular.generators import SchemaGenerator

from apps.accounts.models import User
from apps.accounts.tests.integration.test_auth_api import PASSWORD
from apps.sales.tests.integration.test_sales_api import SaleApiTestCase


def _resolve(schema: dict[str, Any], components: dict[str, Any]) -> dict[str, Any]:
    while "$ref" in schema:
        schema = components[schema["$ref"].rsplit("/", 1)[1]]
    return schema


@tag("integration")
class ListContractTests(SaleApiTestCase):
    def test_every_get_without_path_parameters_matches_its_schema(self) -> None:
        User.objects.create_user(
            "01800000000", PASSWORD, full_name="Platform", is_platform_admin=True
        )
        platform = self.bearer(self.native_token("01800000000"))
        self.sell()  # some rows in the sales and shift lists
        schema = SchemaGenerator().get_schema(request=None, public=True)
        components = schema["components"]["schemas"]
        checked = []
        for path, item in schema["paths"].items():
            get = item.get("get")
            if get is None or "{" in path or path.startswith("/api/v1/health"):
                continue
            declared = get["responses"].get("200", {}).get("content", {})
            if "application/json" not in declared:
                continue
            client = platform if path.startswith("/api/v1/platform/") else self.till
            response = client.get(path)
            if response.status_code != 200:  # needs query input (lookup, labels): not a list
                continue
            body = response.json()
            expected = _resolve(declared["application/json"]["schema"], components)
            with self.subTest(operation=get["operationId"]):
                if isinstance(body, list):
                    self.assertEqual(expected.get("type"), "array")
                elif isinstance(body, dict) and "results" in body:
                    self.assertEqual(expected.get("type"), "object")
                    self.assertIn("results", expected.get("properties", {}))
                    self.assertEqual(set(expected["required"]), set(body))
            checked.append(get["operationId"])
        for operation in ("platform_shops_list", "products_list", "stock_levels", "shifts_list"):
            self.assertIn(operation, checked)
