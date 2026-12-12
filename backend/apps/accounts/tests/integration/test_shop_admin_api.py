"""Shop admin API (API.md 4.4; rule 10, D-033, D-043, D-063, D-081): branches, registers, roles,
permissions and members. Through APIClient as the app role, so RLS applies."""

from django.test import tag

from apps.accounts.models import AuthSession, Membership, Permission, Role, RolePermission, User
from apps.accounts.tests.integration.test_auth_api import PASSWORD, AuthApiTestCase
from apps.audit.models import AuditLog


class ShopAdminTestCase(AuthApiTestCase):
    def setUp(self) -> None:
        super().setUp()
        for code in (
            "branch.manage",
            "register.manage",
            "role.manage",
            "member.manage",
            "member.unlock_pin",
            "audit.view",
        ):
            Permission.objects.get_or_create(code=code, defaults={"description": code})
        self.owner = self.signed_in("01700000001", self.alice_a, self.a1)

    def signed_in(self, phone: str, membership: Membership, branch):
        token = self.choose(self.bearer(self.native_token(phone)), membership, branch).data["token"]
        return self.bearer(token)

    def grant(self, role: Role, *codes: str) -> None:
        for code in codes:
            RolePermission.objects.create(
                shop_id=role.shop_id, role=role, permission=Permission.objects.get(code=code)
            )

    def cashier(self):
        return self.signed_in("01700000002", self.bob_a, self.a2)

    def actions(self) -> list[str]:
        self.use_shops(self.shop_a)
        return list(AuditLog.objects.order_by("created_at", "id").values_list("action", flat=True))


@tag("integration")
class BranchApiTests(ShopAdminTestCase):
    def test_list_is_for_any_member_and_only_this_shop(self) -> None:
        response = self.cashier().get("/api/v1/branches")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([b["code"] for b in response.data["results"]], ["A1", "A2"])
        self.assertEqual((response.data["count"], response.data["next"]), (2, None))
        paged = self.owner.get("/api/v1/branches", {"page_size": 1})
        self.assertEqual(paged.data["next"], 2)

    def test_create_update_and_conflicts(self) -> None:
        created = self.owner.post(
            "/api/v1/branches", {"code": "A3", "name": "Third"}, format="json"
        )
        self.assertEqual(created.status_code, 201, created.data)
        duplicate = self.owner.post("/api/v1/branches", {"code": "A3", "name": "X"}, format="json")
        self.assertEqual((duplicate.status_code, self.error_code(duplicate)), (409, "CONFLICT"))
        updated = self.owner.patch(
            f"/api/v1/branches/{created.data['id']}", {"name": "3rd"}, format="json"
        )
        self.assertEqual(updated.data["name"], "3rd")
        other_shop = self.owner.patch(
            f"/api/v1/branches/{self.b1.id}", {"name": "x"}, format="json"
        )
        self.assertEqual(other_shop.status_code, 404)
        self.assertEqual(self.actions(), ["branch.create", "branch.update"])

    def test_create_needs_branch_manage(self) -> None:
        response = self.cashier().post(
            "/api/v1/branches", {"code": "Z", "name": "Z"}, format="json"
        )
        self.assertEqual(
            (response.status_code, self.error_code(response)), (403, "PERMISSION_DENIED")
        )


@tag("integration")
class RegisterApiTests(ShopAdminTestCase):
    def test_create_returns_a_device_code_once(self) -> None:
        body = {"branch_id": str(self.a2.id), "code": "R1", "name": "Counter 2-1"}
        created = self.owner.post("/api/v1/registers", body, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        code = created.data["device_code"]
        check = self.bearer("unused")
        check.credentials(HTTP_X_DEVICE_ID=code)
        self.assertEqual(check.post("/api/v1/auth/device/check").status_code, 200)
        listed = self.owner.get("/api/v1/registers", {"branch_id": str(self.a2.id)})
        self.assertNotIn("device_code", listed.data["results"][0])
        rotated = self.owner.post(f"/api/v1/registers/{created.data['id']}/rotate-device")
        self.assertNotEqual(rotated.data["device_code"], code)

    def test_code_is_unique_per_branch_and_the_branch_must_be_ours(self) -> None:
        same = self.owner.post(
            "/api/v1/registers",
            {"branch_id": str(self.a1.id), "code": "R1", "name": "x"},
            format="json",
        )
        self.assertEqual(self.error_code(same), "CONFLICT")
        other = self.owner.post(
            "/api/v1/registers",
            {"branch_id": str(self.b1.id), "code": "R9", "name": "x"},
            format="json",
        )
        self.assertEqual(self.error_code(other), "VALIDATION_ERROR")

    def test_needs_register_manage(self) -> None:
        self.assertEqual(self.cashier().get("/api/v1/registers").status_code, 403)


@tag("integration")
class RoleApiTests(ShopAdminTestCase):
    def test_create_update_and_delete(self) -> None:
        body = {
            "name": "Manager",
            "max_discount_percent": "10",
            "permissions": [
                {"code": "branch.manage"},
                {"code": "member.unlock_pin", "requires_approval": True},
            ],
        }
        created = self.owner.post("/api/v1/roles", body, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(
            [p["code"] for p in created.data["permissions"]], ["branch.manage", "member.unlock_pin"]
        )
        url = f"/api/v1/roles/{created.data['id']}"
        updated = self.owner.patch(url, {"permissions": [{"code": "audit.view"}]}, format="json")
        self.assertEqual([p["code"] for p in updated.data["permissions"]], ["audit.view"])
        self.assertEqual(self.owner.delete(url).status_code, 204)
        self.assertEqual(self.actions(), ["role.create", "role.update", "role.delete"])

    def test_unknown_codes_and_undeletable_roles(self) -> None:
        bad = self.owner.post(
            "/api/v1/roles", {"name": "X", "permissions": [{"code": "nope.nope"}]}, format="json"
        )
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")
        with_members = self.owner.delete(f"/api/v1/roles/{self.cashier_a.id}")
        self.assertEqual(self.error_code(with_members), "CONFLICT")
        Role.objects.filter(pk=self.owner_a.pk).update(is_system=True)
        Membership.objects.filter(role=self.owner_a).update(role=self.owner_a)
        system = self.owner.delete(f"/api/v1/roles/{self.owner_a.id}")
        self.assertEqual(self.error_code(system), "CONFLICT")

    def test_non_owners_cannot_escalate(self) -> None:
        self.grant(self.cashier_a, "role.manage")
        client = self.cashier()
        own = client.patch(
            f"/api/v1/roles/{self.cashier_a.id}",
            {"permissions": [{"code": "member.manage"}]},
            format="json",
        )
        self.assertEqual(self.error_code(own), "PERMISSION_DENIED")
        more = client.post(
            "/api/v1/roles",
            {"name": "Boss", "permissions": [{"code": "member.manage"}]},
            format="json",
        )
        self.assertEqual(self.error_code(more), "PERMISSION_DENIED")
        same = client.post(
            "/api/v1/roles",
            {"name": "Helper", "permissions": [{"code": "role.manage"}]},
            format="json",
        )
        self.assertEqual(same.status_code, 201)

    def test_permissions_catalog(self) -> None:
        response = self.owner.get("/api/v1/permissions")
        self.assertIn(
            {"code": "audit.view", "description": "See the audit log", "area": "audit"},
            response.data["results"],
        )


@tag("integration")
class MemberApiTests(ShopAdminTestCase):
    def create(self, client=None, **fields):
        body = {
            "full_name": "Carol",
            "phone": "01700000003",
            "password": PASSWORD,
            "role_id": str(self.cashier_a.id),
            "branch_ids": [str(self.a1.id)],
            **fields,
        }
        return (client or self.owner).post("/api/v1/members", body, format="json")

    def test_create_list_get_and_update(self) -> None:
        created = self.create(pin="2468")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual([b["name"] for b in created.data["branches"]], ["Main"])
        self.assertTrue(created.data["has_pin"])
        listed = self.owner.get("/api/v1/members", {"branch_id": str(self.a1.id)})
        names = {m["user"]["full_name"] for m in listed.data["results"]}
        self.assertEqual(names, {"Alice", "Carol"})  # Alice has all branches; Bob only A2
        url = f"/api/v1/members/{created.data['id']}"
        updated = self.owner.patch(url, {"all_branches": True}, format="json")
        self.assertTrue(updated.data["all_branches"])
        self.assertEqual(self.owner.get(url).data["user"]["phone"], "01700000003")
        self.assertEqual(self.actions(), ["member.create", "member.update"])

    def test_existing_account_keeps_its_password_and_duplicates_conflict(self) -> None:
        self.use_shops(self.shop_b)
        created = self.create(
            client=self.signed_in(
                "01700000001",
                Membership.objects.get(shop_id=self.shop_b.id, user=self.alice),
                self.b1,
            ),
            phone="01700000002",
            password="ignored",
            role_id=str(self.owner_b.id),
            branch_ids=[str(self.b1.id)],
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(self.login(self.client, "01700000002").status_code, 200)
        again = self.create(phone="01700000002")
        self.assertEqual(self.error_code(again), "CONFLICT")  # Bob is already in shop A

    def test_new_account_needs_a_password(self) -> None:
        self.assertEqual(self.error_code(self.create(password="")), "VALIDATION_ERROR")

    def test_the_last_owner_cannot_leave(self) -> None:
        url = f"/api/v1/members/{self.alice_a.id}"
        for response in (
            self.owner.delete(url),
            self.owner.patch(url, {"status": "suspended"}, format="json"),
            self.owner.patch(url, {"role_id": str(self.cashier_a.id)}, format="json"),
        ):
            self.assertEqual((response.status_code, self.error_code(response)), (422, "LAST_OWNER"))
        self.create(role_id=str(self.owner_a.id), all_branches=True)  # a second owner
        self.assertEqual(
            self.owner.patch(url, {"status": "suspended"}, format="json").status_code, 200
        )

    def test_removing_a_member_ends_their_sessions(self) -> None:
        bob = self.cashier()
        self.assertEqual(self.owner.delete(f"/api/v1/members/{self.bob_a.id}").status_code, 204)
        self.assertEqual(bob.get("/api/v1/auth/me").status_code, 401)
        self.assertFalse(
            AuthSession.objects.filter(membership=self.bob_a, revoked_at=None).exists()
        )
        listed = self.owner.get("/api/v1/members")
        self.assertNotIn(str(self.bob_a.id), [m["id"] for m in listed.data["results"]])
        back = self.create(phone="01700000002", password="")  # a removed member can return
        self.assertEqual(back.status_code, 201, back.data)

    def test_only_owners_change_owners(self) -> None:
        self.grant(self.cashier_a, "member.manage")
        client = self.cashier()
        promote = client.patch(
            f"/api/v1/members/{self.bob_a.id}", {"role_id": str(self.owner_a.id)}, format="json"
        )
        self.assertEqual(self.error_code(promote), "PERMISSION_DENIED")
        touch_owner = client.put(
            f"/api/v1/members/{self.alice_a.id}/pin", {"pin": "1111"}, format="json"
        )
        self.assertEqual(self.error_code(touch_owner), "PERMISSION_DENIED")

    def test_pins_and_unlock(self) -> None:
        url = f"/api/v1/members/{self.bob_a.id}"
        self.assertEqual(
            self.owner.put(f"{url}/pin", {"pin": "12"}, format="json").status_code, 400
        )
        self.assertEqual(
            self.owner.put(f"{url}/pin", {"pin": "1357"}, format="json").status_code, 204
        )
        self.use_shops(self.shop_a)
        Membership.objects.filter(pk=self.bob_a.pk).update(failed_pin_count=3)
        self.assertEqual(self.owner.post(f"{url}/unlock-pin").status_code, 204)
        self.use_shops(self.shop_a)
        self.assertEqual(Membership.objects.get(pk=self.bob_a.pk).failed_pin_count, 0)

    def test_reset_password_only_for_members_of_this_shop_alone(self) -> None:
        response = self.owner.post(f"/api/v1/members/{self.bob_a.id}/reset-password")
        self.assertEqual(response.status_code, 200, response.data)
        bob = User.objects.get(pk=self.bob.pk)
        self.assertTrue(bob.must_change_password)
        self.assertTrue(bob.check_password(response.data["temporary_password"]))
        Membership.objects.create(
            shop_id=self.shop_a.id,
            user=User.objects.create_user("01700000004", PASSWORD, full_name="Dan"),
            role=self.owner_a,
            all_branches=True,
        )
        refused = self.owner.post(f"/api/v1/members/{self.alice_a.id}/reset-password")
        self.assertEqual(self.error_code(refused), "CONFLICT")  # Alice also owns shop B
