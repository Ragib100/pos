"""Number sequences (D-026, D-049) and shift constraints under concurrency (rule 9). As the app
role, so RLS applies. The concurrency tests run real parallel transactions in threads."""

import threading

from django.db import IntegrityError, connection, transaction
from django.test import TransactionTestCase, tag

from apps.accounts import services
from apps.accounts.models import (
    Branch,
    Membership,
    NumberSequence,
    Register,
    Role,
    Shift,
    User,
)
from apps.core.tenancy import shop_context
from apps.core.testing import SHOP_A, SHOP_B, TenantTestCase, create_test_shops


@tag("integration")
class NextNumberTests(TenantTestCase):
    def setUp(self) -> None:
        self.use_shops(self.shop_a, self.shop_b)
        self.a1 = Branch.objects.create(shop_id=self.shop_a.id, code="A1", name="Main")
        self.r1 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a1,
            code="R1",
            name="Counter 1",
            device_token_hash="1" * 64,
        )
        self.r2 = Register.objects.create(
            shop_id=self.shop_a.id,
            branch=self.a1,
            code="R2",
            name="Counter 2",
            device_token_hash="2" * 64,
        )

    def test_bill_numbers_per_register_with_the_d026_format(self) -> None:
        texts = [services.next_number(self.a1.id, "bill", self.r1.id).text for _ in range(3)]
        self.assertEqual(texts, ["A1-R1-1", "A1-R1-2", "A1-R1-3"])
        self.assertEqual(services.next_number(self.a1.id, "bill", self.r2.id).text, "A1-R2-1")

    def test_other_types_and_branch_wide_sequences(self) -> None:
        self.assertEqual(services.next_number(self.a1.id, "return", self.r1.id).text, "A1-R1-RT-1")
        self.assertEqual(services.next_number(self.a1.id, "po").text, "A1-PO-1")
        self.assertEqual(services.next_number(self.a1.id, "po").text, "A1-PO-2")
        self.assertEqual(services.next_number(self.a1.id, "bill", self.r1.id).value, 1)

    def test_a_changed_prefix_is_used(self) -> None:
        services.next_number(self.a1.id, "bill", self.r1.id)
        NumberSequence.objects.filter(register=self.r1).update(prefix="DHK1-")
        self.assertEqual(services.next_number(self.a1.id, "bill", self.r1.id).text, "DHK1-2")

    def test_a_failed_transaction_uses_no_number(self) -> None:
        services.next_number(self.a1.id, "bill", self.r1.id)
        try:
            with transaction.atomic():
                services.next_number(self.a1.id, "bill", self.r1.id)
                raise RuntimeError("the sale failed")
        except RuntimeError:
            pass
        self.assertEqual(services.next_number(self.a1.id, "bill", self.r1.id).value, 2)

    def test_unknown_type_and_one_sequence_per_register(self) -> None:
        with self.assertRaises(ValueError):
            services.next_number(self.a1.id, "invoice", self.r1.id)
        services.next_number(self.a1.id, "bill", self.r1.id)
        with self.assertRaises(IntegrityError), transaction.atomic():
            NumberSequence.objects.create(
                shop_id=self.shop_a.id, branch=self.a1, register=self.r1, sequence_type="bill"
            )

    def test_other_shops_cannot_see_the_sequences(self) -> None:
        services.next_number(self.a1.id, "bill", self.r1.id)
        self.use_shops(self.shop_b)
        self.assertFalse(NumberSequence.objects.exists())


def run_in_threads(count: int, work) -> list:
    """Run `work()` in `count` threads that start together; return results and errors."""
    start = threading.Barrier(count)
    results: list = []
    lock = threading.Lock()

    def target() -> None:
        try:
            start.wait()
            outcome = work()
        except Exception as exc:  # noqa: BLE001 - collected for the assertions
            outcome = exc
        finally:
            connection.close()
        with lock:
            results.append(outcome)

    threads = [threading.Thread(target=target) for _ in range(count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


@tag("integration")
class ConcurrencyTests(TransactionTestCase):
    """Parallel transactions: numbers stay unique and gap-free; one open shift per user and per
    register holds (D-049, rule 9)."""

    def setUp(self) -> None:
        create_test_shops()
        with shop_context([SHOP_A.id]):
            self.branch = Branch.objects.create(shop_id=SHOP_A.id, code="A1", name="Main")
            self.registers = [
                Register.objects.create(
                    shop_id=SHOP_A.id,
                    branch=self.branch,
                    code=f"R{n}",
                    name=f"Counter {n}",
                    device_token_hash=f"{n}" * 64,
                )
                for n in (1, 2)
            ]
            role = Role.objects.create(shop_id=SHOP_A.id, name="Owner", is_owner=True)
            self.users = [
                User.objects.create_user(f"0170000010{n}", full_name=f"U{n}") for n in (1, 2)
            ]
            self.members = [
                Membership.objects.create(shop_id=SHOP_A.id, user=u, role=role) for u in self.users
            ]

    def test_parallel_bills_get_unique_gap_free_numbers(self) -> None:
        def take() -> int:
            with shop_context([SHOP_A.id]):
                return services.next_number(self.branch.id, "bill", self.registers[0].id).value

        results = run_in_threads(8, take)
        self.assertEqual(sorted(results), list(range(1, 9)), results)
        with shop_context([SHOP_A.id]):
            self.assertEqual(NumberSequence.objects.count(), 1)

    def open_shift(self, user_index: int, register_index: int, key: str):
        def work() -> str:
            with shop_context([SHOP_A.id]):
                Shift.objects.create(
                    shop_id=SHOP_A.id,
                    branch=self.branch,
                    register=self.registers[register_index],
                    user=self.users[user_index],
                    membership=self.members[user_index],
                    client_request_id=key,
                    opening_cash=0,
                )
            return "opened"

        return work

    def test_one_open_shift_per_user_under_concurrency(self) -> None:
        works = [self.open_shift(0, 0, "a"), self.open_shift(0, 1, "b")]
        results = run_in_threads(2, lambda: works.pop()())
        self.assertEqual(results.count("opened"), 1, results)
        self.assertEqual(sum(isinstance(r, IntegrityError) for r in results), 1, results)

    def test_one_open_shift_per_register_under_concurrency(self) -> None:
        works = [self.open_shift(0, 0, "a"), self.open_shift(1, 0, "b")]
        results = run_in_threads(2, lambda: works.pop()())
        self.assertEqual(results.count("opened"), 1, results)
        with shop_context([SHOP_A.id]):
            self.assertEqual(Shift.objects.filter(status="open").count(), 1)

    def test_another_shop_is_not_affected(self) -> None:
        with shop_context([SHOP_B.id]):
            self.assertFalse(NumberSequence.objects.exists())
