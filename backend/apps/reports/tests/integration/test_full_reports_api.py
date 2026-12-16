"""Full reports, the VAT report, exports and the stock alert jobs (API.md 4.15, B2-12; FR-RP-03 to
FR-RP-08, FR-I-02, FR-I-03, D-060, D-106) through APIClient as the app role, so RLS applies."""

import io
from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid4

from django.test import tag
from openpyxl import load_workbook

from apps.accounts.models import Membership, Notification, Permission, RolePermission, Shop
from apps.accounts.selectors import shop_today
from apps.catalog.models import BranchVariant, Category, Product
from apps.reports.tests.integration.test_reports_api import today_range
from apps.sales.models import ExpenseCategory
from apps.sales.tests.integration.test_returns_api import ReturnTestCase
from apps.sales.tests.integration.test_sales_list_api import MixedBillTestCase

D = Decimal
R = "/api/v1/reports"


class FullReportTestCase(ReturnTestCase):
    """Two tea bills (2 cash 115.00, 1 card 58.00), one tea back from the first, a credit sale to
    Rahim, a 200.00 rent expense and a goods receipt with 30.00 VAT."""

    def setUp(self) -> None:
        super().setUp()
        self.first = self.sell().data
        card = {
            "payment_method_id": self.card,
            "amount": "58.00",
            "transaction_ref": "T",
            "confirmed": True,
        }
        self.second = self.sell(lines=[self.line("1")], payments=[card]).data
        back = self.give_back(self.first, [(0, "1")])
        self.assertEqual(back.status_code, 201, back.data)
        self.back = back.data
        self.rent = ExpenseCategory.objects.create(shop_id=self.shop_a.id, name="Rent")
        spent = self.till.post(
            "/api/v1/expenses",
            {
                "branch_id": str(self.a1.id),
                "expense_category_id": str(self.rent.id),
                "amount": "200.00",
                "expense_date": str(shop_today(self.shop_a.id)),
                "payment_method_id": self.card,
            },
            format="json",
        )
        self.assertEqual(spent.status_code, 201, spent.data)
        supplier = self.owner.post(
            "/api/v1/suppliers", {"name": "ACI", "bin_number": "000111222"}, format="json"
        )
        self.supplier = supplier.data["id"]
        receipt = self.owner.post(
            "/api/v1/goods-receipts",
            {
                "client_request_id": str(uuid4()),
                "supplier_id": self.supplier,
                "supplier_invoice_no": "INV-9",
                "vat_total": "30.00",
                "items": [
                    {
                        "variant_id": self.tea,
                        "unit_id": str(self.pcs.id),
                        "quantity": "5",
                        "unit_cost": "40.00",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(receipt.status_code, 201, receipt.data)
        self.receipt = receipt.data

    def get(self, path, client=None, **query):
        response = (client or self.owner).get(f"{R}/{path}", query)
        self.assertEqual(response.status_code, 200, getattr(response, "data", response))
        return response.data

    def period(self, **query):
        return {**today_range(self.shop_a.id), **query}


@tag("integration")
class SalesBreakdownTests(FullReportTestCase):
    def test_by_product_and_category(self) -> None:
        data = self.get("sales/breakdown", **self.period(by="product"))
        (tea,) = data["rows"]
        # 2 + 1 pieces; 115.00 + 57.50 on the lines; 150.00 without VAT less 3 x 40.00 cost
        self.assertEqual(
            (tea["code"], tea["bills"], tea["quantity"], tea["sales_total"], tea["profit"]),
            ("TEA-1", 2, "3.000", "172.50", "30.00"),
        )
        self.assertEqual(data["totals"]["sales_total"], "172.50")
        drinks = Category.objects.create(shop_id=self.shop_a.id, name="Drinks")
        Product.objects.filter(variants__id=self.tea).update(category=drinks)
        (row,) = self.get("sales/breakdown", **self.period(by="category"))["rows"]
        self.assertEqual((row["key"], row["label"], row["bills"]), (str(drinks.id), "Drinks", 2))

    def test_by_cashier_branch_and_payment_method(self) -> None:
        (alice,) = self.get("sales/breakdown", **self.period(by="cashier"))["rows"]
        self.assertEqual(
            (alice["label"], alice["bills"], alice["sales_total"]), ("Alice", 2, "173.00")
        )
        (main,) = self.get("sales/breakdown", **self.period(by="branch"))["rows"]
        self.assertEqual((main["label"], main["sales_total"]), ("Main", "173.00"))
        data = self.get("sales/breakdown", **self.period(by="payment_method"))
        methods = {r["code"]: r for r in data["rows"]}
        self.assertEqual(
            (methods["cash"]["sales_total"], methods["card"]["sales_total"]), ("115.00", "58.00")
        )
        self.assertIsNone(methods["cash"]["profit"])
        self.assertEqual(
            (data["totals"]["sales_total"], data["totals"]["quantity"]), ("173.00", None)
        )

    def test_scope_and_profit_follow_the_role(self) -> None:
        bob = self.bob_till(("report.sales", False))
        self.sell(client=bob, lines=[self.line("1")], payments=[self.cash_pay("58.00")])
        data = self.get("sales/breakdown", client=bob, **self.period(by="product"))
        (tea,) = data["rows"]
        self.assertEqual((data["scope"], tea["quantity"], tea["profit"]), ("own", "1.000", None))
        self.assertIsNone(data["totals"]["profit"])
        refused = bob.get(
            f"{R}/sales/breakdown", self.period(by="product", branch_id=str(self.a1.id))
        )
        self.assertEqual(self.error_code(refused), "VALIDATION_ERROR")  # not his branch
        bad = self.owner.get(f"{R}/sales/breakdown", self.period(by="colour"))
        self.assertEqual(self.error_code(bad), "VALIDATION_ERROR")


@tag("integration")
class TopProductsTests(FullReportTestCase):
    def test_best_and_worst(self) -> None:
        self.product(name="Biscuit", variants=[{"sku": "BIS", "sale_price": "10.00"}])
        (best,) = self.get("products/top", **self.period(order="best", limit=1))
        self.assertEqual(
            (best["variant"]["sku"], best["quantity_sold"], best["sales_total"]),
            ("TEA-1", "3.000", "172.50"),
        )
        worst = self.get("products/top", **self.period(order="worst"))
        self.assertEqual([r["variant"]["sku"] for r in worst], ["BIS", "TEA-1"])
        self.assertEqual(worst[0]["quantity_sold"], "0.000")
        too_many = self.owner.get(f"{R}/products/top", self.period(order="best", limit=500))
        self.assertEqual(self.error_code(too_many), "VALIDATION_ERROR")


@tag("integration")
class ProfitLossTests(FullReportTestCase):
    def test_sales_less_returns_cost_and_expenses(self) -> None:
        data = self.get("profit-loss", **self.period())
        # one tea back: 57.50 refunded, 7.50 of it VAT; its 40.00 cost comes off the cost of goods
        self.assertEqual(
            (
                data["sales"],
                data["returns"],
                data["net_sales"],
                data["cost_of_goods"],
                data["gross_profit"],
                data["expenses_total"],
                data["net_profit"],
            ),
            ("150.00", "50.00", "100.00", "80.00", "20.00", "200.00", "-180.00"),
        )
        self.assertEqual(
            data["expenses_by_category"],
            [{"category_id": str(self.rent.id), "category": "Rent", "amount": "200.00"}],
        )

    def test_needs_report_profit(self) -> None:
        bob = self.bob_till(("report.sales", False))
        self.assertEqual(
            self.error_code(bob.get(f"{R}/profit-loss", self.period())), "PERMISSION_DENIED"
        )


@tag("integration")
class DuesTests(FullReportTestCase):
    def test_customer_and_supplier_dues(self) -> None:
        self.sell_to_rahim([self.pay("cash", "15.00"), self.pay("credit", "100.00")])
        data = self.get("dues", type="customer")
        (rahim,) = data["rows"]
        today = str(shop_today(self.shop_a.id))
        self.assertEqual(
            (rahim["party"]["name"], rahim["balance"], rahim["oldest_date"], data["total"]),
            ("Rahim", "100.00", today, "100.00"),
        )
        yesterday = shop_today(self.shop_a.id) - timedelta(days=1)
        before = self.get("dues", type="customer", as_of=str(yesterday))
        self.assertEqual((before["rows"], before["total"]), ([], "0.00"))
        payable = self.owner.get(f"/api/v1/suppliers/{self.supplier}").data["payable_balance"]
        suppliers = self.get("dues", type="supplier")
        (aci,) = suppliers["rows"]
        self.assertEqual(
            (aci["party"]["name"], aci["balance"], aci["oldest_date"]), ("ACI", payable, today)
        )

    def test_each_side_needs_its_own_permission(self) -> None:
        bob = self.bob_till(("report.sales", False))
        self.assertEqual(
            self.error_code(bob.get(f"{R}/dues", {"type": "customer"})), "PERMISSION_DENIED"
        )
        RolePermission.objects.create(
            shop_id=self.shop_a.id,
            role=self.cashier_a,
            permission=Permission.objects.get(code="customer.view"),
        )
        self.assertEqual(bob.get(f"{R}/dues", {"type": "customer"}).status_code, 200)
        self.assertEqual(
            self.error_code(bob.get(f"{R}/dues", {"type": "supplier"})), "PERMISSION_DENIED"
        )


@tag("integration")
class VatReportTests(FullReportTestCase):
    def month(self) -> str:
        return str(shop_today(self.shop_a.id))[:7]

    def test_standard_regime_summary(self) -> None:
        data = self.get("vat", month=self.month())
        s = data["summary"]
        self.assertEqual(
            (data["vat_regime"], data["sales"], data["purchases"]), ("standard", None, None)
        )
        self.assertEqual(
            (s["bills_count"], s["sales_total"], s["sales_vat_total"], s["vat_rounding"]),
            (2, "173.00", "23.00", "0.50"),  # VAT is rounded once per bill (D-026)
        )
        (standard,) = s["sales_by_tax_type"]
        self.assertEqual(
            (standard["tax_type"], standard["rate"], standard["taxable"], standard["vat"]),
            ("standard", "15.00", "150.00", "22.50"),
        )
        self.assertEqual((s["returns_count"], s["returns_vat"]), (1, "7.50"))
        self.assertEqual((s["purchase_vat_total"], s["input_credit"]), ("30.00", "30.00"))
        self.assertEqual(s["net_vat_payable"], "-14.50")  # 23.00 - 7.50 - 30.00
        self.assertEqual((s["turnover"], s["turnover_tax"]), ("115.50", None))  # 173.00 - 57.50

    def test_other_regimes(self) -> None:
        Shop.objects.filter(id=self.shop_a.id).update(settings={"vat_regime": "reduced_no_credit"})
        s = self.get("vat", month=self.month())["summary"]
        self.assertEqual((s["input_credit"], s["net_vat_payable"]), (None, "15.50"))
        Shop.objects.filter(id=self.shop_a.id).update(
            settings={"vat_regime": "turnover_tax", "turnover_tax_percent": "4.00"}
        )
        s = self.get("vat", month=self.month())["summary"]
        self.assertEqual(
            (s["net_vat_payable"], s["turnover_tax_percent"], s["turnover_tax"]),
            (None, "4.00", "4.62"),  # 4% of 115.50
        )
        Shop.objects.filter(id=self.shop_a.id).update(settings={"vat_regime": "exempt"})
        s = self.get("vat", month=self.month())["summary"]
        self.assertEqual((s["sales_by_tax_type"], s["net_vat_payable"]), ([], None))

    def test_registers(self) -> None:
        sales = self.get("vat", month=self.month(), register="sales")["sales"]
        self.assertEqual([r["kind"] for r in sales], ["sale", "sale", "return"])
        self.assertEqual(sales[2]["bill_no"], self.first["bill_no"])
        self.assertEqual((sales[2]["vat"], sales[2]["total"]), ("7.50", "57.50"))
        (row,) = self.get("vat", month=self.month(), register="purchases")["purchases"]
        self.assertEqual(
            (row["supplier_bin"], row["supplier_invoice_no"], row["vat"]),
            ("000111222", "INV-9", "30.00"),
        )
        empty = self.get("vat", month="2020-01")["summary"]
        self.assertEqual((empty["bills_count"], empty["net_vat_payable"]), (0, "0.00"))
        for month in ("2026-13", "26-01", ""):
            bad = self.owner.get(f"{R}/vat", {"month": month})
            self.assertEqual(self.error_code(bad), "VALIDATION_ERROR", month)

    def test_needs_report_vat(self) -> None:
        bob = self.bob_till(("report.sales", False))
        refused = bob.get(f"{R}/vat", {"month": self.month()})
        self.assertEqual(self.error_code(refused), "PERMISSION_DENIED")


@tag("integration")
class ExportTests(FullReportTestCase):
    def export(self, name, client=None, **query):
        return (client or self.owner).get(f"{R}/{name}/export", query)

    def test_excel_and_pdf_of_each_report(self) -> None:
        month = str(shop_today(self.shop_a.id))[:7]
        reports = {
            "sales": self.period(group_by="day"),
            "sales-breakdown": self.period(by="product"),
            "top-products": self.period(order="best"),
            "profit-loss": self.period(),
            "dues": {"type": "supplier"},
            "vat": {"month": month},
            "expiry": {},
            "stock": {},
        }
        for name, query in reports.items():
            for file_format in ("xlsx", "pdf"):
                with self.subTest(report=name, format=file_format):
                    response = self.export(name, format=file_format, **query)
                    self.assertEqual(response.status_code, 200)
                    self.assertIn(f'.{file_format}"', response["Content-Disposition"])
                    body = response.content
                    if file_format == "pdf":
                        self.assertTrue(body.startswith(b"%PDF-1.4"))
                        self.assertTrue(body.rstrip().endswith(b"%%EOF"))
                    else:
                        sheet = load_workbook(io.BytesIO(body)).active
                        self.assertEqual(sheet.cell(row=2, column=1).value, "Shop A")
        sheet = load_workbook(
            io.BytesIO(self.export("profit-loss", format="xlsx", **self.period()).content)
        ).active
        values = [c for row in sheet.iter_rows(values_only=True) for c in row if c is not None]
        self.assertIn(
            D("-180.00"), [D(str(v)) for v in values if isinstance(v, int | float | Decimal)]
        )

    def test_bad_requests(self) -> None:
        self.assertEqual(self.error_code(self.export("nothing", format="pdf")), "VALIDATION_ERROR")
        self.assertEqual(
            self.error_code(self.export("vat", format="docx", month="2026-12")), "VALIDATION_ERROR"
        )
        self.assertEqual(self.error_code(self.export("vat", format="pdf")), "VALIDATION_ERROR")

    def test_needs_report_export_and_the_report_permission(self) -> None:
        bob = self.bob_till(("report.sales", False))
        refused = self.export("sales", client=bob, format="pdf", **self.period(group_by="day"))
        self.assertEqual(self.error_code(refused), "PERMISSION_DENIED")
        RolePermission.objects.create(
            shop_id=self.shop_a.id,
            role=self.cashier_a,
            permission=Permission.objects.get(code="report.export"),
        )
        ok = self.export("sales", client=bob, format="pdf", **self.period(group_by="day"))
        self.assertEqual(ok.status_code, 200)
        vat = self.export("vat", client=bob, format="pdf", month="2026-12")
        self.assertEqual(self.error_code(vat), "PERMISSION_DENIED")

    def test_another_shop_sees_none_of_it(self) -> None:
        self.use_shops(self.shop_b)
        membership = Membership.objects.get(shop_id=self.shop_b.id, user=self.alice)
        shop_b = self.bearer(
            self.choose(self.bearer(self.native_token()), membership, self.b1).data["token"]
        )
        data = shop_b.get(f"{R}/sales/breakdown", {**today_range(self.shop_b.id), "by": "product"})
        self.assertEqual(data.data["rows"], [])
        self.assertEqual(shop_b.get(f"{R}/dues", {"type": "supplier"}).data["rows"], [])
        vat = shop_b.get(f"{R}/vat", {"month": str(shop_today(self.shop_b.id))[:7]}).data
        self.assertEqual(
            (vat["summary"]["bills_count"], vat["summary"]["purchase_vat_total"]), (0, "0.00")
        )


@tag("integration")
class ExpiryAndAlertTests(MixedBillTestCase):
    def test_expiry_report(self) -> None:
        days_left = (date(2027, 1, 31) - shop_today(self.shop_a.id)).days
        (n1,) = self.owner.get(f"{R}/expiry", {"within_days": days_left}).data
        self.assertEqual(
            (n1["variant"]["sku"], n1["batch_no"], n1["expiry_date"], n1["days_to_expiry"]),
            ("NAPA", "N1", "2027-01-31", days_left),
        )
        self.assertEqual((n1["quantity"], n1["branch_id"]), ("30.000", str(self.a1.id)))
        self.assertIsNotNone(n1["value"])
        both = self.owner.get(f"{R}/expiry", {"within_days": days_left + 200}).data
        self.assertEqual([r["batch_no"] for r in both], ["N1", "N2"])
        Shop.objects.filter(id=self.shop_a.id).update(
            settings={"expiry_warning_days": days_left - 1}
        )
        self.assertEqual(self.owner.get(f"{R}/expiry").data, [])  # the shop's warning days
        cashier = self.cashier("report.stock")  # Bob works in A2: nothing there, and no cost
        self.assertEqual(cashier.get(f"{R}/expiry", {"within_days": 999}).data, [])

    def test_low_stock_and_expiry_alerts_once_a_week(self) -> None:
        from apps.inventory.tasks import alert_expiring, alert_low_stock

        BranchVariant.objects.create(
            shop_id=self.shop_a.id, branch=self.a1, variant_id=self.tea, min_stock=D("100")
        )
        days = (date(2027, 6, 30) - shop_today(self.shop_a.id)).days
        Shop.objects.filter(id=self.shop_a.id).update(settings={"expiry_warning_days": days})
        self.use_shops(self.shop_a)
        self.assertEqual(alert_low_stock(self.shop_a.id), 1)  # Alice, the owner
        self.assertEqual(alert_low_stock(self.shop_a.id), 0)  # not again this week
        self.assertEqual(alert_expiring(self.shop_a.id), 2)  # N1 and N2
        self.assertEqual(alert_expiring(self.shop_a.id), 0)
        low = Notification.objects.get(notification_type="low_stock")
        self.assertEqual(
            (low.user_id, low.branch_id, str(low.entity_id)), (self.alice.id, self.a1.id, self.tea)
        )
        self.assertIn("Tea", low.title)
        titles = sorted(n.title for n in Notification.objects.filter(notification_type="expiry"))
        self.assertIn("batch N1 expires on 2027-01-31", titles[0])
