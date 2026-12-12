"""Roles, permissions and memberships (B1-01, part 2): tenant tables with RLS and same-shop keys,
and rule 10 (a shop always keeps at least one active owner). Runs as the app role."""

from django.db import DatabaseError, IntegrityError, connection, transaction
from django.test import tag

from apps.accounts.models import (
    Branch,
    Membership,
    MembershipBranch,
    Permission,
    Role,
    RolePermission,
    User,
)
from apps.core.testing import TenantTestCase


def check_deferred_constraints_now() -> None:
    """Run the deferred owner check now; a test transaction never commits, so it would not run."""
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")


class AccountsTestCase(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self.owner_a = Role.objects.create(shop_id=self.shop_a.id, name="Owner", is_owner=True)
        self.cashier_a = Role.objects.create(shop_id=self.shop_a.id, name="Cashier")
        self.owner_b = Role.objects.create(shop_id=self.shop_b.id, name="Owner", is_owner=True)
        self.alice = User.objects.create_user("01700000001", full_name="Alice")
        self.bob = User.objects.create_user("01700000002", full_name="Bob")

    def member(self, shop_id, user: User, role: Role, **extra: object) -> Membership:
        return Membership.objects.create(shop_id=shop_id, user=user, role=role, **extra)


@tag("integration")
class PermissionTests(AccountsTestCase):
    def test_code_is_unique_and_area_is_its_first_part(self) -> None:
        permission = Permission.objects.create(code="sale.void", description="Void a sale")
        self.assertEqual(permission.area, "sale")
        with self.assertRaises(IntegrityError), transaction.atomic():
            Permission.objects.create(code="sale.void", description="Again")


@tag("integration")
class RoleTests(AccountsTestCase):
    def test_name_is_unique_per_shop_only(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            Role.objects.create(shop_id=self.shop_a.id, name="Cashier")
        Role.objects.create(shop_id=self.shop_b.id, name="Cashier")

    def test_max_discount_percent_is_0_to_100(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            Role.objects.create(shop_id=self.shop_a.id, name="X", max_discount_percent=101)

    def test_each_shop_sees_only_its_roles(self) -> None:
        self.use_shops(self.shop_b)
        self.assertOnlyShops("roles", self.shop_b)
        self.use_shops(self.shop_c)
        self.assertFalse(Role.objects.exists())

    def test_role_permission_must_be_in_the_roles_shop(self) -> None:
        permission = Permission.objects.create(code="sale.create", description="Sell")
        RolePermission.objects.create(
            shop_id=self.shop_a.id, role=self.cashier_a, permission=permission
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            RolePermission.objects.create(
                shop_id=self.shop_b.id, role=self.cashier_a, permission=permission
            )
        self.use_shops(self.shop_b)
        self.assertFalse(RolePermission.objects.exists())


@tag("integration")
class MembershipTests(AccountsTestCase):
    def test_one_membership_per_user_per_shop(self) -> None:
        self.member(self.shop_a.id, self.alice, self.owner_a)
        self.member(self.shop_b.id, self.alice, self.owner_b)  # same person, another shop
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.member(self.shop_a.id, self.alice, self.cashier_a)

    def test_role_must_be_in_the_same_shop(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.member(self.shop_b.id, self.alice, self.owner_a)

    def test_status_is_checked(self) -> None:
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.member(self.shop_a.id, self.alice, self.owner_a, status="gone")

    def test_a_shop_does_not_see_the_users_other_shops(self) -> None:
        self.member(self.shop_a.id, self.alice, self.owner_a)
        self.member(self.shop_b.id, self.alice, self.owner_b)
        self.use_shops(self.shop_a)
        self.assertEqual(
            list(self.alice.memberships.values_list("shop_id", flat=True)), [self.shop_a.id]
        )

    def test_cannot_add_a_member_to_another_shop(self) -> None:
        self.use_shops(self.shop_a)
        with self.assertRaises(DatabaseError), transaction.atomic():
            Membership.objects.create(
                shop_id=self.shop_b.id, user=self.bob, role_id=self.owner_b.id
            )

    def test_branch_limits_must_use_the_same_shop(self) -> None:
        membership = self.member(self.shop_a.id, self.bob, self.cashier_a)
        branch_a = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="A")
        branch_b = Branch.objects.create(shop_id=self.shop_b.id, code="B1", name="B")
        MembershipBranch.objects.create(
            shop_id=self.shop_a.id, membership=membership, branch=branch_a
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            MembershipBranch.objects.create(
                shop_id=self.shop_a.id, membership=membership, branch=branch_b
            )
        self.use_shops(self.shop_b)
        self.assertFalse(MembershipBranch.objects.exists())


@tag("integration")
class ActiveOwnerRuleTests(AccountsTestCase):
    """Rule 10: a shop always keeps at least one active owner (deferred trigger)."""

    def setUp(self) -> None:
        super().setUp()
        self.alice_a = self.member(self.shop_a.id, self.alice, self.owner_a)

    def assertRefused(self, change) -> None:  # noqa: N802
        with self.assertRaisesMessage(IntegrityError, "at least one active owner"):
            with transaction.atomic():
                change()
                check_deferred_constraints_now()

    def test_cannot_suspend_or_remove_the_last_owner(self) -> None:
        for status in (Membership.Status.SUSPENDED, Membership.Status.REMOVED):
            with self.subTest(status=status):
                self.assertRefused(
                    lambda status=status: Membership.objects.filter(pk=self.alice_a.pk).update(
                        status=status
                    )
                )

    def test_cannot_delete_the_last_owner(self) -> None:
        self.assertRefused(lambda: Membership.objects.filter(pk=self.alice_a.pk).delete())

    def test_cannot_demote_the_last_owner(self) -> None:
        self.assertRefused(
            lambda: Membership.objects.filter(pk=self.alice_a.pk).update(role=self.cashier_a)
        )

    def test_cannot_turn_the_owner_role_into_a_normal_role(self) -> None:
        self.assertRefused(lambda: Role.objects.filter(pk=self.owner_a.pk).update(is_owner=False))

    def test_can_change_an_owner_while_another_stays(self) -> None:
        self.member(self.shop_a.id, self.bob, self.owner_a)
        Membership.objects.filter(pk=self.alice_a.pk).update(status=Membership.Status.SUSPENDED)
        check_deferred_constraints_now()

    def test_can_hand_over_inside_one_transaction(self) -> None:
        Membership.objects.filter(pk=self.alice_a.pk).update(role=self.cashier_a)
        self.member(self.shop_a.id, self.bob, self.owner_a)  # new owner before commit
        check_deferred_constraints_now()

    def test_other_changes_to_the_owner_are_fine(self) -> None:
        Membership.objects.filter(pk=self.alice_a.pk).update(failed_pin_count=1)
        check_deferred_constraints_now()
