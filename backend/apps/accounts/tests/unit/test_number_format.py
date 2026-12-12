from django.test import SimpleTestCase, tag

from apps.accounts import services
from apps.accounts.models import Branch, Register


@tag("unit")
class NumberFormatTests(SimpleTestCase):
    def test_default_prefixes(self) -> None:
        branch, register = Branch(code="A1"), Register(code="R2")
        self.assertEqual(services.default_prefix(branch, register, "bill"), "A1-R2-")
        self.assertEqual(services.default_prefix(branch, register, "credit_note"), "A1-R2-CN-")
        self.assertEqual(services.default_prefix(branch, None, "receipt"), "A1-GR-")

    def test_needs_the_documents_transaction(self) -> None:
        with self.assertRaises(RuntimeError):
            services.next_number(Branch(code="A1").id, "bill")
