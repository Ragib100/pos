# BE2 · Catalog, stock and back office · Rashed

Maintains: `backend/apps/catalog/**`, `backend/apps/inventory/**`, `backend/apps/customers/**`, `backend/apps/purchasing/**`, `backend/apps/reports/**`, `scripts/**`. Only you change this code. A change your task needs in another lane goes to its maintainer as a handoff message, and one you receive is done here (D-069, `CLAUDE.md` "Lanes and handoffs").
Start a task: open Claude Code in the repo folder and type **`I am Rashed. Do B2-00.`** (or `I am BE2. Do B2-00.`). Total: 15 tasks, one per milestone.

**Status lives in GitHub Issues (D-074):** one issue per task, titled `<TASK-ID> · <title>`, with this lane's label and the task's milestone ([open tasks](https://github.com/Ragib100/pos/issues?q=is%3Aissue+label%3Atask)). This file holds the spec; it has no status.
- **Start:** check the `Depends` milestones have no open issues, add the `in progress` label to the task's issue, then create the task branch.
- **Finish:** the task's pull request says `Closes #<issue>` and adds the Log line below. The task is done when the pull request is merged.
- **Blocked:** keep the label and comment on the issue saying what blocks it.

Sizes are relative (S, M, L) and will be re-estimated after M0. Support tasks are one step smaller than their milestone.
Frontend tasks build against **mocks generated from the OpenAPI schema** until the matching backend task is merged. Backend tasks publish the schema for their endpoints before building them (`CONTRACTS.md`).

---

### B2-00 · RLS migration helpers, CI checks, OpenAPI and fixtures

Size M · Milestone M0 (Foundations) · Depends: none · Unblocks: M1, M2 · Gate: G1 (frontend tasks)

- Migration helpers for RLS policies and `shop_id`-first indexes.
- CI checks (RLS coverage test, import-boundary test, schema-up-to-date check).
- Drf-spectacular setup and committed schema.
- Test fixtures with several shops, usable from unit and integration tests (D-030).
- Seed command skeleton (`make seed`), refusing to run in production (D-058).
- Settings for Bangla and time zone.
- **API operations (you publish the schema and build them, `API.md` section 2):** none (schema generation set-up).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M0 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-01 · Shop-type presets, settings and default roles

Size L · Milestone M1 (Identity, tenancy and admin) · Depends: M0 · Unblocks: M4 · Gate: G2

- `shop_types` presets and seed data (generic, grocery, pharmacy, clothing: modules, attributes, units, tax defaults).
- `shops.enabled_modules` and settings APIs, including `vat_regime` and `turnover_tax_percent` (D-060).
- Permission catalog and default roles per shop.
- Shop details (name, logo, BIN, phone, email).
- Terms acceptance: `shops.terms_version`, `terms_accepted_at`, `terms_accepted_by`, `shop.accept_terms`, and `TERMS_NOT_ACCEPTED` on other shop-scoped calls until accepted (D-067).
- Preset stock policy: pharmacy sets `block`, the other presets `warn_allow` (D-025).
- **API operations (you publish the schema and build them, `API.md` section 2):** `platform.shop_types.*`, `shop.get`, `shop.update`, `settings.get`, `settings.update`, `settings.modules_update`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M1 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-02 · Catalog models, search, import and export

Size L · Milestone M2 (Catalog and pricing) · Depends: M0 · Unblocks: M3

- `categories`, `brands`, `units`, `tax_rates` (with `tax_type` and `sd_percent`, D-060), `attribute_definitions`, `products`, `product_variants`, `variant_barcodes`, `unit_conversions`, `combo_items`, `branch_variants`, `customer_groups`, `group_prices` (the last two are catalog tables, D-034; their screens and endpoints come in M8).
- Custom attributes in JSONB.
- CSV and Excel import and export. Import runs inside the request, up to 5,000 rows (D-035).
- File storage set-up (local in development, Cloudflare R2 in staging and production, D-056) and product images (D-036).
- Search over 50,000 products with Bangla support.
- Barcode generation: EAN-13 with in-store prefix `20` (D-046).
- Weighing-scale barcodes: `product_variants.scale_plu`, the shop's `scale_barcode` format, and decoding in `variants.lookup` (D-046).
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.5 except `variants.lookup`, `branch_variants.list` and `branch_variants.put`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M2 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-03 · Inventory ledger, batches and stock reports

Size L · Milestone M3 (Inventory) · Depends: M2 · Unblocks: M5 · Gate: G3

- `stock_batches`, `stock_levels`, `stock_movements`, `stock_adjustment_reasons`, `stock_adjustments` and items, `stock_counts` and items.
- Opening stock with batch and expiry, posted as a `stock_adjustments` document of type `opening` with `client_request_id` (D-032).
- Negative-stock policy.
- First-expiring-first-out selection.
- Weighted average cost, including the negative-stock rule (D-048).
- Low-stock and expiry queries.
- Stock report and stock value.
- **API operations (you publish the schema and build them, `API.md` section 2):** all of section 4.6 except `transfers` and `transfers.*` (post-launch, D-025).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M3 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-04 · Number sequences and shift constraint review

Size S · Milestone M4 (Shifts and cash) · Depends: M1 · Unblocks: M5

- `number_sequences` (per register or branch), gap-free: numbers taken in the document's transaction with the row locked (D-049).
- Review of shift constraints and tests.
- Shift reports query base.
- **API operations (you publish the schema and build them, `API.md` section 2):** none.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M4 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-05 · Stock deduction and price resolution in sales

Size L · Milestone M5 (Billing and payments) · Depends: M3, M4 · Unblocks: M6, M7, M9 · Gate: G4

- Stock deduction through the stock service (batches, weighted items, combos, unit conversions).
- Price resolution in the sale flow.
- Sale-related queries.
- Performance tests (bill completed within 3 seconds).
- **API operations (you publish the schema and build them, `API.md` section 2):** `sales.list`, `sales.get`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M5 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-06 · Label data and receipt template settings

Size M · Milestone M6 (Receipts and hardware) · Depends: M5 · Unblocks: M7 · Gate: G5

- Label data for barcode printing.
- **API operations (you publish the schema and build them, `API.md` section 2):** `labels.data`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M6 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-07 · Sales reports and reconciliation checks

Size S · Milestone M7 (Reports v1) · Depends: M5, M6 · Unblocks: M8, M10, M11

- Sales reports by day, week, month and custom range.
- Stock report integration.
- Reconciliation checks.
- Daily figures use the business day: midnight to midnight in the shop's time zone (D-066).
- **API operations (you publish the schema and build them, `API.md` section 2):** `reports.sales`, `reports.stock`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M7 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-08 · Customers, ledgers, loyalty and gift cards

Size L · Milestone M8 (Customers, credit and loyalty) · Depends: M7 · Unblocks: M9, M12

- `customers`, `customer_ledger` (with `balance_type`, D-039), `due_collections`, `loyalty_transactions`, `gift_cards`, `gift_card_transactions` (with `balance_after`).
- Endpoints for `customer_groups` and their prices (tables created in M2 by B2-02).
- Due balances from the ledger.
- Loyalty earn and redeem rules (D-050: default 1 point per 100 taka on non-point payments, 1 point = 1 taka, no expiry).
- Customer deletion by anonymizing (`customers.anonymize`, D-054).
- Overdue due list.
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.11 except `due_collections.create`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M8 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-09 · Return stock effects

Size M · Milestone M9 (Returns and exchanges) · Depends: M5, M8 · Unblocks: M12

- Stock effects: good items back to sellable stock, damaged items to a loss adjustment.
- Batch handling on returns.
- **API operations (you publish the schema and build them, `API.md` section 2):** none (stock effects inside `returns.create`, built by B1-09).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M9 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-10 · Suppliers, orders, receipts and purchase ledger

Size L · Milestone M10 (Suppliers and purchasing) · Depends: M7 · Unblocks: M12

- `suppliers`, `purchase_orders` and items, `goods_receipts` and items, `purchase_returns` and items, `supplier_payments`, `supplier_ledger`.
- Partial receipts.
- Unit received.
- Batch and expiry on receipt.
- Average cost update.
- Purchase discount, supplementary duty and VAT (D-060).
- Goods receipts are posted on create and idempotent (D-032); `supplier_ledger` references purchase returns (D-039).
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.13 except `supplier_payments.create`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M10 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-11 · Promotion review and reporting data

Size S · Milestone M11 (Promotions and coupons) · Depends: M7 · Unblocks: M12

- Review of the engine against stock and pricing.
- Promotion reports data.
- **API operations (you publish the schema and build them, `API.md` section 2):** none.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M11 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-12 · Reports, VAT report and exports

Size L · Milestone M12 (Expenses, reports and alerts) · Depends: M8, M9, M10, M11 · Unblocks: M13

- Reports: by product, category, cashier, branch and payment method.
- Best and worst sellers.
- Profit and loss.
- Customer and supplier dues.
- VAT report by the shop's VAT regime: Mushak 9.1 summary, sales register (6.2), purchase register (6.1), SD, input credit only for `standard` (D-060).
- PDF and Excel export.
- **API operations (you publish the schema and build them, `API.md` section 2):** the `reports.*` operations in section 4.15.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M12 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-13 · Preset definitions, seed data and sample catalogs

Size M · Milestone M13 (Shop-type presets) · Depends: M12 · Unblocks: M14

- Final preset definitions and seed data per type (modules, custom fields, units, tax, receipt defaults).
- Demo shops for every preset (`shops.is_demo`), at least two per preset, with random but repeatable data in English and Bangla: branches, registers, staff, preset products, stock, customers, suppliers and sales history (D-058).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M13 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-14 · Backups, export, import tools and runbooks

Size L · Milestone M14 (Hardening and launch readiness) · Depends: M13 · Unblocks: none

- Continuous WAL archiving plus daily base backups to Cloudflare R2 (D-056), 30-day retention, encrypted and off the VM; monthly restore drills meeting 15 minutes of data loss and 4 hours to restore (D-053).
- Retention check: business records and audit logs kept at least 6 years (D-054).
- Per-shop data export as a background job (`background_jobs`, D-035), with the archive in file storage (D-036).
- Data import tools for existing shop data.
- Migration runbooks.
- **API operations (you publish the schema and build them, `API.md` section 2):** `shop.export`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M14 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

---

## Log (newest last: date · task · what changed · notes for next task)

- 2026-12-07 · B2-00 · Done by Ragib for Rashed (agreed). In `apps/core`: `shop_index` and the shop-first index coverage test (`indexes.py`), the import-boundary test (`import_rules.py`, layers in `LAYERS`), multi-shop fixtures `TenantTestCase` with `use_shops` and `assertOnlyShops` (`testing.py`), and `manage.py seed` / `make seed` running `settings.SEED_STEPS` with a fixed random seed and refusing production; `SHOP_DEFAULT_TIMEZONE`; D-073. RLS helpers, drf-spectacular and the schema check were already in B1-00. · Fixture shops are ids only until B1-01 creates `shops` rows with the same ids. B2-01: add the preset seed step to `SEED_STEPS`, use `shop_index` and `enable_rls` in every tenant migration. TypeScript types in `contracts/` are generated in F1-00 (Ariful).