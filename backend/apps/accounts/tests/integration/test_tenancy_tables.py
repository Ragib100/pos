"""Tenancy tables (B1-01, first part): shops and shop types are global; branches and registers
are tenant tables with RLS, per-shop codes and a "same shop" rule. Runs as the app role."""

from uuid import UUID

from django.db import DatabaseError, IntegrityError, transaction
from django.test import tag

from apps.accounts.models import Branch, Register, Shop, ShopType
from apps.core.testing import TenantTestCase


def _hash(n: int) -> str:
    return f"{n:064x}"


@tag("integration")
class ShopTests(TenantTestCase):
    def test_fixture_shops_exist_with_defaults(self) -> None:
        shop = Shop.objects.get(id=self.shop_a.id)
        self.assertEqual(shop.currency_code, "BDT")
        self.assertEqual(shop.timezone, "Asia/Dhaka")
        self.assertEqual(shop.status, Shop.Status.ACTIVE)
        self.assertFalse(shop.is_demo)
        self.assertEqual(shop.enabled_modules, {})
        self.assertEqual(shop.shop_type.code, "grocery")

    def test_new_shop_defaults_to_bangla(self) -> None:
        shop = Shop.objects.create(name="New", shop_type=ShopType.objects.get(code="pharmacy"))
        self.assertEqual(shop.default_language, Shop.Language.BANGLA)

    def test_shops_are_global_and_need_no_context(self) -> None:
        self.assertEqual(Shop.objects.filter(id__in=[s.id for s in self.all_shops]).count(), 3)

    def test_status_and_language_are_checked(self) -> None:
        shop_type = ShopType.objects.get(code="grocery")
        for bad in ({"status": "closed"}, {"default_language": "fr"}):
            with self.subTest(**bad), self.assertRaises(IntegrityError), transaction.atomic():
                fields = {"name": "X", "shop_type": shop_type, "default_language": "en", **bad}
                Shop.objects.create(**fields)

    def test_shop_type_code_is_unique(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            ShopType.objects.create(code="grocery", name="Again")

    @property
    def all_shops(self) -> tuple:
        return (self.shop_a, self.shop_b, self.shop_c)


@tag("integration")
class BranchTests(TenantTestCase):
    def _branch(self, shop_id: UUID, code: str) -> Branch:
        return Branch.objects.create(shop_id=shop_id, code=code, name=f"Branch {code}")

    def test_code_is_unique_per_shop_only(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self._branch(self.shop_a.id, "B1")
        self._branch(self.shop_b.id, "B1")  # same code in another shop is fine
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._branch(self.shop_a.id, "B1")

    def test_each_shop_sees_only_its_branches(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self._branch(self.shop_a.id, "A1")
        self._branch(self.shop_b.id, "B1")
        self.use_shops(self.shop_a)
        self.assertEqual(list(Branch.objects.values_list("code", flat=True)), ["A1"])
        self.assertOnlyShops("branches", self.shop_a)
        self.use_shops()
        self.assertFalse(Branch.objects.exists())

    def test_cannot_create_a_branch_in_another_shop(self) -> None:
        self.use_shops(self.shop_a)
        with self.assertRaises(DatabaseError), transaction.atomic():
            self._branch(self.shop_b.id, "X1")

    def test_status_is_checked(self) -> None:
        self.use_shops(self.shop_a)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Branch.objects.create(shop_id=self.shop_a.id, code="S1", name="S", status="closed")


@tag("integration")
class RegisterTests(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self.branch_a = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="A")
        self.branch_b = Branch.objects.create(shop_id=self.shop_b.id, code="B1", name="B")

    def _register(self, shop_id: UUID, branch: Branch, code: str, n: int) -> Register:
        return Register.objects.create(
            shop_id=shop_id,
            branch=branch,
            code=code,
            name=f"Counter {code}",
            device_token_hash=_hash(n),
        )

    def test_code_is_unique_per_branch(self) -> None:
        self._register(self.shop_a.id, self.branch_a, "R1", 1)
        self._register(self.shop_b.id, self.branch_b, "R1", 2)
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._register(self.shop_a.id, self.branch_a, "R1", 3)

    def test_device_token_hash_is_unique_across_shops(self) -> None:
        self._register(self.shop_a.id, self.branch_a, "R1", 1)
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._register(self.shop_b.id, self.branch_b, "R1", 1)

    def test_branch_must_belong_to_the_same_shop(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            self._register(self.shop_a.id, self.branch_b, "R1", 1)

    def test_each_shop_sees_only_its_registers(self) -> None:
        self._register(self.shop_a.id, self.branch_a, "R1", 1)
        self._register(self.shop_b.id, self.branch_b, "R1", 2)
        self.use_shops(self.shop_b)
        self.assertOnlyShops("registers", self.shop_b)
        self.assertEqual(Register.objects.get().branch_id, self.branch_b.id)
        self.use_shops(self.shop_c)
        self.assertFalse(Register.objects.exists())
