# BE2 · Catalog, stock and back office · Rashed

Maintains: `backend/apps/catalog/**`, `backend/apps/inventory/**`, `backend/apps/purchasing/**`, `backend/apps/reports/**`, `scripts/**`. Only you change this code. A change your task needs in another lane goes to its maintainer as a handoff message, and one you receive is done here (D-069, `CLAUDE.md` "Lanes and handoffs").
Start a task: open Claude Code in the repo folder and type **`I am Rashed. Do B2-00.`** (or `I am BE2. Do B2-00.`). Total: 15 tasks.

**Status lives in GitHub Issues (D-074):** one issue per task, titled `<TASK-ID> · <title>`, with this lane's label and the task's milestone ([open tasks](https://github.com/Ragib100/pos/issues?q=is%3Aissue+label%3Atask)). This file holds the spec; it has no status.
- **Start:** check that every task in `Depends` has a closed issue, add the `in progress` label to the task's issue, then create the task branch.
- **Finish:** the task's pull request says `Closes #<issue>` and adds the Log line below. The task is done when the pull request is merged.
- **Blocked:** keep the label and comment on the issue saying what blocks it.

Sizes are relative (S, M, L) and will be re-estimated after M0.

**Order and dependencies (D-075):** work the tasks in the order they appear here. `Depends` names task IDs, not milestones: a task can start when those tasks are merged. A task marked (BE1) is the other backend lane's; this lane's order puts its own unblocked work first, so it rarely waits. Each backend lane owns whole modules, including the services the other lane calls.

Frontend tasks build against **mocks generated from the OpenAPI schema** until the matching backend task is merged. Backend tasks publish the schema for their endpoints before building them (`CONTRACTS.md`).

---
### B2-00 · RLS migration helpers, CI checks, OpenAPI and fixtures

Size M · Milestone M0 (Foundations) · Depends: none · Unblocks: B1-01 (BE1) · Gate: G1 (frontend tasks)

- Migration helpers for RLS policies and `shop_id`-first indexes.
- CI checks (RLS coverage test, import-boundary test, schema-up-to-date check).
- Drf-spectacular setup and committed schema.
- Test fixtures with several shops, usable from unit and integration tests (D-030).
- Seed command skeleton (`make seed`), refusing to run in production (D-058).
- Settings for Bangla and time zone.
- **API operations (you publish the schema and build them, `API.md` section 2):** none (schema generation set-up).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M0 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-02 · Catalog models, search, import and export

Size L · Milestone M2 (Catalog and pricing) · Depends: B1-01 (BE1; only its first pull request, the tenancy tables) · Unblocks: B2-08 (BE1), B1-02, B2-03, B2-06

- `categories`, `brands`, `units`, `tax_rates` (with `tax_type` and `sd_percent`, D-060), `attribute_definitions`, `products`, `product_variants`, `variant_barcodes`, `unit_conversions`, `combo_items`, `branch_variants`, `customer_groups`, `group_prices` (the last two are catalog tables, D-034; their screens and endpoints come in M8).
- Custom attributes in JSONB.
- CSV and Excel import and export. Import runs inside the request, up to 5,000 rows (D-035).
- File storage set-up (local in development, Cloudflare R2 in staging and production, D-036) and product images (D-036).
- Search over 50,000 products with Bangla support.
- Barcode generation: EAN-13 with in-store prefix `20` (D-046).
- Weighing-scale barcodes: `product_variants.scale_plu`, the shop's `scale_barcode` format, and decoding in `variants.lookup` (D-046).
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.5 except `variants.lookup`, `branch_variants.list` and `branch_variants.put`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M2 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-02 · Pricing resolution, variant lookup and customer-group prices

Size M · Milestone M2 (Catalog and pricing) · Depends: B2-02 · Unblocks: B1-05 (BE1)

*Moved from BE1 to BE2 (D-075): it works on BE2's modules.*

- The pricing resolution service in `catalog` (group price, then branch price, then default). It takes a `customer_group_id` from the caller (D-034); unit tests cover every step of the order.
- Endpoints for `customer_groups` and their prices (catalog tables from B2-02; moved from B2-08, D-075).
- **API operations (you publish the schema and build them, `API.md` section 2):** `variants.lookup`, `branch_variants.list`, `branch_variants.put`, `customer_groups`, `customer_groups.prices_get`, `customer_groups.prices_put`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M2 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-03 · Inventory ledger, batches and stock reports

Size L · Milestone M3 (Inventory) · Depends: B2-02 · Unblocks: B1-03, B2-10 · Gate: G3

- `stock_batches`, `stock_levels`, `stock_movements`, `stock_adjustment_reasons`, `stock_adjustments` and items, `stock_counts` and items.
- Opening stock with batch and expiry, posted as a `stock_adjustments` document of type `opening` with `client_request_id` (D-032).
- Negative-stock policy.
- First-expiring-first-out selection.
- Weighted average cost, including the negative-stock rule (D-048).
- Low-stock and expiry queries.
- Stock report and stock value.
- **API operations (you publish the schema and build them, `API.md` section 2):** all of section 4.6 except `transfers` and `transfers.*` (post-launch, D-025).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M3 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-03 · Stock-posting service and ledger protection

Size M · Milestone M3 (Inventory) · Depends: B2-03 · Unblocks: B1-05 (BE1), B2-09 · Gate: G3

*Moved from BE1 to BE2 (D-075): it works on BE2's modules.*

- Stock concurrency tests (row locks, transactions).
- The stock-posting service the sales module will call.
- Protection that blocks updates and deletes on ledger tables in the database.
- **API operations (you publish the schema and build them, `API.md` section 2):** none (services used by B2-05 and B1-05 in BE1, and by B2-09 and B2-10).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M3 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-09 · Return stock effects

Size M · Milestone M9 (Returns and exchanges) · Depends: B1-03 · Unblocks: B1-09 (BE1)

- Stock effects: good items back to sellable stock, damaged items to a loss adjustment.
- Batch handling on returns.
- **API operations (you publish the schema and build them, `API.md` section 2):** none (a stock service that `returns.create` calls, built by B1-09 in BE1). Build it early, right after B1-03, so B1-09 never waits for it (D-075).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M9 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-06 · Label data and receipt template settings

Size M · Milestone M6 (Receipts and hardware) · Depends: B2-02 · Unblocks: none · Gate: G5

- Label data for barcode printing.
- **API operations (you publish the schema and build them, `API.md` section 2):** `labels.data`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M6 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-10 · Suppliers, orders, receipts and purchase ledger

Size L · Milestone M10 (Suppliers and purchasing) · Depends: B2-03, B2-04 (BE1) · Unblocks: B1-10, B2-12

- `suppliers`, `purchase_orders` and items, `goods_receipts` and items, `purchase_returns` and items, `supplier_payments`, `supplier_ledger`.
- Partial receipts.
- Unit received.
- Batch and expiry on receipt.
- Average cost update.
- Purchase discount, supplementary duty and VAT (D-060).
- Goods receipts are posted on create and idempotent (D-032); `supplier_ledger` references purchase returns (D-039).
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.13 except `supplier_payments.create`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M10 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-10 · Supplier payments and purchasing approvals

Size M · Milestone M10 (Suppliers and purchasing) · Depends: B2-10, B1-04 (BE1) · Unblocks: none

*Moved from BE1 to BE2 (D-075): it works on BE2's modules.*

- Purchasing approval rules, with tests of the ledger posting.
- Supplier payment posting, idempotent (D-032), with "paid from the drawer" linked to the open shift (D-038).
- **API operations (you publish the schema and build them, `API.md` section 2):** `supplier_payments.create`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M10 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-07 · Dashboard queries

Size S · Milestone M7 (Reports v1) · Depends: B1-05 (BE1) · Unblocks: B2-12

*Moved from BE1 to BE2 (D-075): it works on BE2's modules.*

- Dashboard queries: today's sales, bills, average bill, profit (from cost snapshots).
- **API operations (you publish the schema and build them, `API.md` section 2):** `reports.dashboard`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M7 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-07 · Sales reports and reconciliation checks

Size S · Milestone M7 (Reports v1) · Depends: B1-05 (BE1) · Unblocks: B2-12

- Sales reports by day, week, month and custom range.
- Stock report integration.
- Reconciliation checks.
- Daily figures use the business day: midnight to midnight in the shop's time zone (D-066).
- **API operations (you publish the schema and build them, `API.md` section 2):** `reports.sales`, `reports.stock`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M7 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-11 · Promotion review and reporting data

Size S · Milestone M11 (Promotions and coupons) · Depends: B1-11 (BE1) · Unblocks: none

- Review of the engine against stock and pricing.
- Promotion reports data.
- **API operations (you publish the schema and build them, `API.md` section 2):** none.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M11 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-12 · Reports, VAT report and exports

Size L · Milestone M12 (Expenses, reports and alerts) · Depends: B1-07, B2-07, B1-08 (BE1), B1-09 (BE1), B2-10, B1-12 (BE1) · Unblocks: B2-13

- Expiry and low-stock alert jobs in `inventory`, on the Celery set-up of B1-12 (D-034, D-075).
- Reports: by product, category, cashier, branch and payment method.
- Best and worst sellers.
- Profit and loss.
- Customer and supplier dues.
- VAT report by the shop's VAT regime: Mushak 9.1 summary, sales register (6.2), purchase register (6.1), SD, input credit only for `standard` (D-060).
- PDF and Excel export.
- **API operations (you publish the schema and build them, `API.md` section 2):** the `reports.*` operations in section 4.15.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M12 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-13 · Preset definitions, seed data and sample catalogs

Size M · Milestone M13 (Shop-type presets) · Depends: B2-12 · Unblocks: B1-13 (BE1), B2-14

- Final catalog side of each preset (custom fields, units, tax) and its seed step; modules and receipt defaults are in BE1's seed steps (B1-13).
- BE2's seed steps for the demo shops (`shops.is_demo`, at least two per preset, random but repeatable, English and Bangla): preset products, stock and suppliers (D-058, D-073). BE1's steps (B1-13) create the shops, staff, customers and sales history.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M13 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-14 · Backups, export, import tools and runbooks

Size L · Milestone M14 (Hardening and launch readiness) · Depends: B2-13 · Unblocks: none

- Backups on Neon (D-076): point-in-time restore inside Neon's history window, plus a daily encrypted `pg_dump` to Cloudflare R2 kept 30 days; monthly restore drills meeting 15 minutes of data loss and 4 hours to restore (D-053).
- Retention check: business records and audit logs kept at least 6 years (D-054).
- Per-shop data export as a background job (`background_jobs`, D-035), with the archive in file storage (D-036).
- Data import tools for existing shop data.
- Migration runbooks.
- **API operations (you publish the schema and build them, `API.md` section 2):** `shop.export`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M14 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

---

## Log (newest last: date · task · what changed · notes for next task)

- 2026-12-07 · B2-00 · Done by Ragib for Rashed (agreed). In `apps/core`: `shop_index` and the shop-first index coverage test (`indexes.py`), the import-boundary test (`import_rules.py`, layers in `LAYERS`), multi-shop fixtures `TenantTestCase` with `use_shops` and `assertOnlyShops` (`testing.py`), and `manage.py seed` / `make seed` running `settings.SEED_STEPS` with a fixed random seed and refusing production; `SHOP_DEFAULT_TIMEZONE`; D-073. RLS helpers, drf-spectacular and the schema check were already in B1-00. · Fixture shops are ids only until B1-01 creates `shops` rows with the same ids. B2-01: add the preset seed step to `SEED_STEPS`, use `shop_index` and `enable_rls` in every tenant migration. TypeScript types in `contracts/` are generated in F1-00 (Ariful).- 2026-12-12 · B2-02 (part 1, catalog tables; by Ragib for Rashed, agreed) · `catalog` migration 0001: `categories`, `brands`, `units`, `tax_rates`, `attribute_definitions`, `products`, `product_variants`, `variant_barcodes`, `unit_conversions`, `combo_items`, `branch_variants`, `customer_groups`, `group_prices`, all with RLS, 16 same-shop composite FKs, per-shop uniques (SKU, barcode, unit code, field key; scale PLU when set) and value checks (zero-rated/exempt tax has 0% VAT, combo not inside itself, positive factors, non-negative prices). Handoff from B2-01 done: `catalog.services.apply_shop_preset`, registered in `settings.SHOP_CREATED_STEPS`, gives a new shop its preset units (names for known codes in `KNOWN_UNITS`), a default VAT rate and its custom fields (`accounts.selectors.shop_type_attributes`). 261 backend tests. · Next: part 2, the section 4.5 endpoints except `variants.lookup` and `branch_variants.*` (B1-02); part 3, search (pg_trgm), images (storage) and CSV/Excel import and export. B2-08 (BE1) can start now: `customer_groups` exists.
- 2026-12-12 · B2-02 (part 2, catalog API; by Ragib for Rashed) · `apps/catalog/views.py`, `serializers.py`, `urls.py` and services: categories (tree, no loops), brands, units, tax rates (zero/exempt at 0%, in-use rates deactivate), custom fields (choices need options, key fixed), products with variants and barcodes (attributes checked against custom fields; simple/combo/service have one variant), variants list/get/update (price changes audited, scale PLU only for weighted items), `variants.create`, barcodes add/generate (EAN-13, prefix 20)/delete, unit conversions, combo items (no combos inside combos). Cost price only for `product.cost.view`. `accounts.permissions` is now importable by higher apps; `client_ip` moved to `apps.core.http`. D-085. M2 exit criterion covered by a test (a product with variants, barcodes and a unit conversion in each of the four presets). 280 backend tests; 36 new operations in the schema. · Next: part 3, fast search over 50,000 products (pg_trgm, Bangla), product images (storage, signed URLs, D-036) and CSV/Excel import and export.
- 2026-12-12 · B2-02 (part 3, done; by Ragib for Rashed) · Search (`catalog.selectors.search_products`, `search_variants`): names in English and Bangla (NFC), searchable custom fields, SKU, variant name, exact barcode; `pg_trgm` trigram indexes (migration `0002_search_indexes`), about 0.1 s at 50,000 products (tested under 1 s). Product images: `products.image` (PNG or JPEG up to 2 MB, type from the file's bytes), storage in `apps.core.files` (local `backend/media`, R2 when `R2_BUCKET` is set) with signed URLs (`FILE_URL_SECONDS`); `image_url` in product responses. Import and export (`apps/catalog/importing.py`): template, dry run and apply (all or nothing, up to 5,000 rows in the request, about 8 s for 5,000), export in the import layout, CSV and Excel. D-086. · For B1-02: use `selectors.search_variants` in `variants.lookup` and `apps.core.files.signed_url(product.image_path)` for `image_url`.
- 2026-12-12 · B1-02 (by Ragib, reassigned from Rashed) · Price resolution `catalog.selectors.resolve_prices` / `resolve_price` (group, then branch, then default, with `source`), `unit_price` for packs, scale-label decoding (`decode_scale_barcode`, `scale_quantity`). Endpoints: `variants.lookup`, `branch_variants.list` / `put`, `customer_groups` CRUD and `prices_get` / `prices_put`. Added `accounts.selectors.may_use_branch`, `shop_setting` and `accounts.permissions.RequireAnyPermission`. D-087. 331 backend tests. · B2-03: set `settings.VARIANT_LOOKUP_STOCK` to `fn(branch_id, variant_ids) -> {variant_id: Decimal}`. B2-08: set `settings.VARIANT_LOOKUP_CUSTOMER_GROUP` to `fn(customer_id) -> group id or None`. B1-05: price lines with `catalog.selectors.resolve_prices(ids, branch_id, group_id)`. F1-02: `variants.lookup` is in `contracts/schema.yml` now (adds `price_source`).
- 2026-12-12 · B2-03 (by Ragib, reassigned from Rashed) · `inventory` migration 0001: `stock_batches`, `stock_levels`, `stock_movements`, `stock_adjustment_reasons`, `stock_adjustments` and items, `stock_counts` and items, all with RLS and 16 same-shop keys (transfer tables wait for their post-launch endpoints). `inventory.services.post_changes` (row locks, weighted average cost per D-048, negative-stock policy), opening stock, adjustments (draft, post, approval), counts (snapshot, count, complete); selectors for stock on hand, FEFO batches, levels, low stock, expiry, stock value, movements and `ledger_mismatches`. All of section 4.6 except transfers. `VARIANT_LOOKUP_STOCK` now set; default adjustment reasons for new shops. Added `accounts.selectors.needs_approval`, `allowed_branch_ids`, `shop_timezone`, `shop_today` and catalog selectors for stock (`stock_variants`, `unit_factor`, `min_stocks`, `variant_summaries`). D-088. 363 backend tests. · B1-03: sales posting on top of `post_changes` (FEFO via `selectors.fefo_batches`, combo components), the database block on updating or deleting `stock_movements`, and concurrency tests. B2-10: receipts post `purchase` movements with `unit_cost` through `post_changes`.
- 2026-12-12 · B1-03 (by Ragib) · `inventory.services.post_sale` (FEFO across lines, chosen batch, combos to components, services cost-only, line costs for the snapshot, one global lock order) and `reverse_sale` (void: opposite movements at the original cost and batch). Migration `inventory.0002`: app role cannot update or delete `stock_movements`, and a trigger refuses it for every role. Concurrency tests as the app role: parallel sales lose no update, `block` holds under a race (5 of 8 sell), two simultaneous adjustments both apply; owner role also refused. `catalog.selectors.combo_components`, `StockVariant.is_combo`. D-089. 382 backend tests. · B1-05 / B2-05: call `post_sale` in the sale transaction with `SaleLine(line_ref=<sale item>, variant_id, base_quantity, batch_id)` and snapshot `LineCost.unit_cost`; voids call `reverse_sale`. B2-09: returns post `return` movements through `post_changes` (with the original line cost as `unit_cost`).
- 2026-12-13 · B2-06 (done, by Ragib) · `catalog.selectors.label_items` and `labels.data` (GET `/labels`): base-unit barcode (oldest first) with its `barcode_format` (`ean13` or `code128`), the session branch's price, repeated by `copies` in the order asked; at most 200 variants and 1000 labels. D-091. Unit and integration tests (RLS, cross-shop, permission, limits, a printed label scans back to its item); 439 backend tests. · Receipt template settings are B1-06's operations. F2-06 can draw labels as a PDF from this endpoint.
- 2026-12-13 · B2-10 (done, by Ragib) · Migration `purchasing.0001`: suppliers, purchase orders and items, goods receipts and items, purchase returns and items, supplier payments (for B1-10), `supplier_ledger` (append-only); RLS and same-shop FKs on all. `accounts.0011` adds the `purchase_return` number sequence (prefix PR). Services `create_po`, `update_po`, `send_po`, `cancel_po`, `create_receipt` (posted on create, idempotent, landed cost, batches, partial receipts move the order), `create_return` (receipt limit, stock policy), `post_ledger`; selectors `ledger_mismatches`, `shift_totals` (drawer supplier payments). Endpoints: all of 4.13 except `supplier_payments.create`. New: `accounts.selectors.letterhead`. D-094 (landed cost chosen by Ragib). 490 backend tests. · B1-10: `supplier_payments.create` writes a `SupplierPayment` (with `shift` when `from_drawer`) and calls `post_ledger(..., "payment", -amount, supplier_payment_id=...)`; refuse paying more than owed unless decided otherwise. B2-12 reads purchase VAT from `goods_receipts.vat_total` (input credit only in `standard`).
- 2026-12-13 · B2-09 (done, by Ragib) · `inventory.services.post_return(who, branch_id, sale_id, lines)` with `ReturnLine(line_ref, variant_id, base_quantity, condition, batch_id)`: items back into the batches and at the costs they left the sale with (the sale line's batch first), combos as components, services nothing; damaged items straight out again in one posted `Damaged` adjustment; never more back than the sale took, across all its returns (movements `sale_return` point at the sale; an advisory lock serializes returns of one sale). Unit tests (9) and parallel-return tests (3, real transactions, cross-shop). D-096. 521 backend tests. · B1-09: call it inside `returns.create` with the sale's id, store each line's `ReturnedLine.unit_cost` and allocations on `sale_return_items`, and keep `returns.create` idempotent (no once-only check inside). Refund money and the returnable quantity per sale line stay in `sales`.
- 2026-12-13 · B1-10 (done, by Ragib) · `supplier_payments.create` (idempotent; payment and `payment` ledger entry in one transaction; drawer payments are cash on the payer's open shift in that branch). Approvals (rules chosen by Ragib): `supplier_overpay` for paying more than owed (owners excepted), `supplier_payment` and `purchase_return` when the role's `supplier.manage` / `purchase.manage` needs approval; migration `accounts.0013` adds the actions. New: `accounts.selectors.is_owner`. D-097. 531 backend tests. · Frontend, done for Ariful in the same PR: approval dialog labels for the three new actions in `messages/en.json` and `bn.json` (Ariful to review the Bangla). F2-10 builds the supplier payment screen on `supplier_payments.create`.
- 2026-12-13 · B1-07 (done, by Ragib) · `reports.dashboard` (GET `/reports/dashboard`): the day in the shop's time zone, one branch or all of the member's; sales total, bills, average bill, profit from cost snapshots, sales per hour, payment split, low stock, open shifts. Scope by role: own sales without `sale.view_all`, no profit without `report.profit`. New selectors `sales.selectors.day_summary`, `inventory.selectors.low_stock`, `accounts.selectors.open_shifts`; `apps/reports` now has its first view. D-100. 550 backend tests. · B2-07 builds `reports.sales` and `reports.stock` in `apps/reports` the same way; returns must be taken off once B1-09 lands.
- 2026-12-13 · B2-07 (done, by Ragib) · `reports.sales` (day, week from Monday, month in the shop's time zone; filters branch, cashier, payment method; own scope without `sale.view_all`) with `checks`: bills against the stock ledger per item (combos as components, services left out, same-range voids netted); `reports.stock` (now or `as_of` from the ledger, today's average cost and value with `product.cost.view`, expiry status of the earliest batch). New selectors `sales_by_period`, `sold_base_quantities`, `stock_report`, `sale_movement_quantities`, `reports.selectors.reconcile`. D-101. 562 backend tests. · B1-09 fills `returns_total` and takes returns off; B2-12 builds the full reports on these selectors.
- 2026-12-16 · B2-11 (done) · Review of the promotion engine against stock and pricing, pinned by tests: offers count in base units (a box of 12 is 12 pieces), `bogo` counts whole kg on weighed items, offers apply on group prices and price overrides, free units leave stock and the sales-stock check balances (voids too), combos move their parts, a return refunds the line's share after offers. Fixed `coupons.validate` accepting quantities a sale refuses. Report data: `reports.selectors.promotion_report` (totals, per promotion, per coupon; same bills as `reports.sales`) on new selectors `sales.selectors.promotion_figures`, `promotions.selectors.promotion_summaries`, `coupon_promotions`. No migration, schema unchanged. M11 exit criteria covered by B1-11's tests (order, non-stackable stop, parallel coupon limits). D-105. 661 backend tests. · Open for Ragib in D-105: packs and weighed items in offers, offers on overridden prices, taking back the free part on a partial return, a below-cost warning. B2-12 (or later) can add a `reports.promotions` operation on `promotion_report`.
- 2026-12-16 · B2-12 (done, by Rashed) · `reports.sales_breakdown`, `top_products`, `profit_loss`, `dues`, `vat` (summary, sales and purchase registers by VAT regime) and `expiry`, plus `reports.export` to PDF and Excel for those and `sales` and `stock`, in `apps/reports/builders.py` and `exports.py` (PDF written without a library; Bangla prints as `?` in PDF only). New selectors in `sales`, `customers`, `purchasing`, `inventory`, `catalog` and `accounts` (`recently_alerted` takes a branch). Daily Celery jobs `inventory.tasks.low_stock_alerts` and `expiry_alerts`. D-106. 24 new tests. · The VAT logic follows D-060 and waits for gate G8: only `builders.vat` and the VAT selectors change when the accountant answers. F2-12 can build the report screens on these endpoints and download files from `reports.export`.
