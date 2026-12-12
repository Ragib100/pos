from django.test import SimpleTestCase, tag

from apps.catalog.services import ean13_check_digit


@tag("unit")
class Ean13Tests(SimpleTestCase):
    def test_check_digit(self) -> None:
        self.assertEqual(ean13_check_digit("400638133393"), "1")  # a real EAN-13: 4006381333931
        self.assertEqual(ean13_check_digit("200000000001"), "5")
        self.assertEqual(ean13_check_digit("590123412345"), "7")  # 5901234123457
