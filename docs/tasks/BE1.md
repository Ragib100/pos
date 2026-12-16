# BE1 · Core and transactions · Ragib

Maintains: `backend/apps/core/**`, `backend/apps/accounts/**`, `backend/apps/customers/**`, `backend/apps/sales/**`, `backend/apps/promotions/**`, `backend/apps/audit/**`, project settings, the `Makefile`, CI and `infra/**`. Only you change this code. A change your task needs in another lane goes to its maintainer as a handoff message, and one you receive is done here (D-069, `CLAUDE.md` "Lanes and handoffs").
Start a task: open Claude Code in the repo folder and type **`I am Ragib. Do B1-00.`** (or `I am BE1. Do B1-00.`). Total: 15 tasks.

**Status lives in GitHub Issues (D-074):** one issue per task, titled `<TASK-ID> · <title>`, with this lane's label and the task's milestone ([open tasks](https://github.com/Ragib100/pos/issues?q=is%3Aissue+label%3Atask)). This file holds the spec; it has no status.
- **Start:** check that every task in `Depends` has a closed issue, add the `in progress` label to the task's issue, then create the task branch.
- **Finish:** the task's pull request says `Closes #<issue>` and adds the Log line below. The task is done when the pull request is merged.
- **Blocked:** keep the label and comment on the issue saying what blocks it.

Sizes are relative (S, M, L) and will be re-estimated after M0.

**Order and dependencies (D-075):** work the tasks in the order they appear here. `Depends` names task IDs, not milestones: a task can start when those tasks are merged. A task marked (BE2) is the other backend lane's; this lane's order puts its own unblocked work first, so it rarely waits. Each backend lane owns whole modules, including the services the other lane calls.

Frontend tasks build against **mocks generated from the OpenAPI schema** until the matching backend task is merged. Backend tasks publish the schema for their endpoints before building them (`CONTRACTS.md`).

---
### B1-00 · Django skeleton, DB roles, tenant context, CI

Size M · Milestone M0 (Foundations) · Depends: none · Unblocks: B1-01 · Gate: G1 (frontend tasks)

- Versions from D-044: Python 3.14 with uv, Django 5.2 LTS, PostgreSQL 17, pinned.
- CSRF (`X-CSRFToken`, `csrftoken`) and the `__Host-pos_session` cookie settings (D-045).
- Django project and app skeleton (`accounts`, `catalog`, `inventory`, `sales`, `customers`, `purchasing`, `promotions`, `audit`, and a read-only `reports`).
- PostgreSQL with separate migration and app roles.
- **tenant context first (D-004)**: per-request `set_config` in a transaction.
- Custom user model.
- Shared abstract tenant base model.
- UUIDv7 keys.
- CI pipeline.
- Docker dev environment (PostgreSQL only since D-078; Django runs with uv).
- Staging: deferred to the end (D-072) and moved to Vercel, Render and Neon (D-076); now part of B1-14.
- `.env.example` lists the backend's environment variable names (D-061).
- ruff and mypy (on `services.py` and `selectors.py`) and `make lint`, enforced in CI (D-062).
- GitHub rules for `main`: pull request and green CI, no force push or deletion, no bypass; one approval once the whole team is active (D-064, D-074, D-077).
- CI workflows with path filters (D-022), running backend and frontend unit and integration tests (D-030).
- Test layout `apps/<app>/tests/unit/` and `tests/integration/`, tags `unit` and `integration`, and `make test`, `make test-unit`, `make test-integration` (D-030).
- The `pos_auth` role for pre-context lookups and the shared RLS policy helper with the null-safe `app.shop_ids` form (D-031).
- Create `contracts/` with the OpenAPI schema generation and the generated TypeScript types.
- **API operations (you publish the schema and build them, `API.md` section 2):** `health.live`, `health.ready`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M0 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-01 · Auth, sessions, tenancy models and platform admin

Size L · Milestone M1 (Identity, tenancy and admin) · Depends: B1-00, B2-00 (BE2) · Unblocks: B2-01, B1-04, B2-02 (BE2) · Gate: G2

- `users`, `shops`, `shop_types`, `branches`, `registers`, `roles`, `permissions`, `role_permissions`, `memberships`, `membership_branches`, `auth_sessions`.
- Session auth (D-020): login, select context, token rotation, logout, revoke, "log out everywhere".
- **First pull request: the tenancy tables** (`shop_types`, `shops`, `branches`, `registers`) with their models, so BE2 can start the catalog (B2-02) without waiting for the rest of this task (D-075).
- Proxy trust: check `X-Proxy-Secret`, take the client IP from the first `X-Forwarded-For` entry only then, otherwise from the entry Render adds; require a Bearer token without the secret (D-056, D-076).
- PIN login on registered devices. Register `code`; the device code is shown once and only its hash is stored (D-033).
- `SECURITY DEFINER` lookup functions for login, device check, terminal staff and PIN login, and platform-admin context setting (D-031), with integration tests that the app role still cannot read another shop.
- Lockout and throttling: 5 wrong passwords lock the account 15 minutes, doubling on repeats up to 24 hours; 5 wrong PINs lock the PIN 5 minutes; `members.unlock_pin` and `platform.users.unlock` (D-043).
- At-least-one-owner rule.
- `create_platform_admin` management command, `users.must_change_password` with `AUTH_PASSWORD_CHANGE_REQUIRED`, and `platform.users.reset_password` (D-063).
- `audit_logs` (in `audit`) and `approvals` (in `accounts`, D-034), including platform-level audit rows (D-031).
- Platform-admin APIs (create, suspend shop, assign first owner).
- Session lifetimes by `client_type` as server settings with the D-043 defaults (terminal 12 h; web 12 h, 2 h idle; platform 8 h, 30 min idle; mobile 30 days, 7 days idle), and the shop setting `idle_lock_minutes` (default 5).
- **API operations (you publish the schema and build them, `API.md` section 2):** all `auth.*`; `platform.shops.*`; `branches`, `registers`, `registers.rotate_device`, `roles`, `permissions`, `members`, `members.set_pin`, `members.reset_password`, `audit_logs`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M1 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-01 · Shop-type presets, settings and default roles

Size L · Milestone M1 (Identity, tenancy and admin) · Depends: B1-01 · Unblocks: B2-08 · Gate: G2

*Moved from BE2 to BE1 (D-075): it works on BE1's modules.*

- `shop_types` presets and seed data (generic, grocery, pharmacy, clothing: modules, attributes, units, tax defaults).
- `shops.enabled_modules` and settings APIs, including `vat_regime` and `turnover_tax_percent` (D-060).
- Permission catalog and default roles per shop.
- Shop details (name, logo, BIN, phone, email).
- Terms acceptance: `shops.terms_version`, `terms_accepted_at`, `terms_accepted_by`, `shop.accept_terms`, and `TERMS_NOT_ACCEPTED` on other shop-scoped calls until accepted (D-067).
- Preset stock policy: pharmacy sets `block`, the other presets `warn_allow` (D-025).
- **API operations (you publish the schema and build them, `API.md` section 2):** `platform.shop_types.*`, `shop.get`, `shop.update`, `settings.get`, `settings.update`, `settings.modules_update`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M1 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-04 · Shifts, cash movements and Z-report

Size M · Milestone M4 (Shifts and cash) · Depends: B1-01 · Unblocks: B2-04, B1-05, B1-12, B1-10 (BE2)

- `shifts`, `cash_movements`, `z_reports`.
- One open shift per user and per register (partial unique indexes).
- Open and close rules. `shifts.open` is idempotent with `client_request_id` (D-032).
- Expected-cash calculation (formula in D-038), with unit tests for each kind of cash flow.
- Frozen Z-report snapshot with the keys in D-038 plus `failed_payments` (D-042). `shifts.close` refuses with `PAYMENT_PENDING` while a payment is pending.
- Manager approval flow.
- **API operations (you publish the schema and build them, `API.md` section 2):** all of sections 4.2 and 4.7.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M4 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-04 · Number sequences and shift constraints

Size S · Milestone M4 (Shifts and cash) · Depends: B1-04 · Unblocks: B1-05, B2-10 (BE2)

*Moved from BE2 to BE1 (D-075): it works on BE1's modules.*

- `number_sequences` (per register or branch), gap-free: numbers taken in the document's transaction with the row locked (D-049).
- Shift constraint tests (one open shift per user and per register under concurrency).
- Shift reports query base.
- **API operations (you publish the schema and build them, `API.md` section 2):** none.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M4 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-08 · Customers, ledgers, loyalty and gift cards

Size L · Milestone M8 (Customers, credit and loyalty) · Depends: B2-01, B2-02 (BE2) · Unblocks: B1-08, B1-12

*Moved from BE2 to BE1 (D-075): it works on BE1's modules.*

- `customers`, `customer_ledger` (with `balance_type`, D-039), `due_collections`, `loyalty_transactions`, `gift_cards`, `gift_card_transactions` (with `balance_after`).
- Due balances from the ledger.
- Loyalty earn and redeem rules (D-050: default 1 point per 100 taka on non-point payments, 1 point = 1 taka, no expiry).
- Customer deletion by anonymizing (`customers.anonymize`, D-054).
- Overdue due list.
- **API operations (you publish the schema and build them, `API.md` section 2):** every operation in section 4.11 except `due_collections.create` (B1-08) and the `customer_groups` operations (B1-02, BE2).
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M8 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-05 · Sales, payments and the sale transaction

Size L · Milestone M5 (Billing and payments) · Depends: B1-04, B2-04, B1-02 (BE2), B1-03 (BE2) · Unblocks: B2-05, B1-06, B1-08, B1-11, B1-07 (BE2), B2-07 (BE2) · Gate: G4

- `sales`, `sale_items`, `payment_methods`, `payments`.
- One transaction per sale: bill, lines, payments, stock movements, shift totals.
- Card and MFS payments need a transaction ID and the cashier's confirmation and are saved as `verified`; no pending state at the counter. Marking a payment failed needs approval and turns it into customer due or a shift loss (D-042).
- `client_request_id` idempotency on `sales.create`; `sales.complete` is safe to retry by locking the held sale (D-032).
- Bill numbers.
- VAT, supplementary duty and service charge, following the shop's VAT regime: per line amount after discounts, then SD, then VAT on amount plus SD; no VAT for turnover-tax and exempt shops (D-060). No rounding settings and no grand-total rounding (D-037).
- Optional buyer name, address and BIN on the sale for a Mushak 6.3 tax invoice (D-060).
- Manual item and bill discounts with role limits.
- Hold and recall.
- Void while the shift is open with reversing entries.
- Snapshot lines, including `unit_factor` and `base_quantity` (D-039).
- Bill numbers use the branch and register prefix, continuous, no reset (D-026), and have no gaps: taken in the sale's transaction, held bills numbered only on completion (D-049).
- Discounts reduce the VAT base; service charge is off by default and VAT-able (D-047). Unit tests with worked examples.
- Cost of a sale below zero stock uses the last average cost (D-048).
- VAT is rounded once per bill: add the VAT of all lines (each keeps two decimals), then round half up to a whole taka (a fraction below 0.5 rounds down, otherwise up), through one shared function (D-026).
- Write worked examples for VAT-inclusive and VAT-exclusive prices in the docs (where the rounding difference lands).
- **API operations (you publish the schema and build them, `API.md` section 2):** all of section 4.8 except `sales.list` and `sales.get`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M5 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B2-05 · Stock deduction and price resolution in sales

Size L · Milestone M5 (Billing and payments) · Depends: B1-05 · Unblocks: none · Gate: G4

*Moved from BE2 to BE1 (D-075): it works on BE1's modules.*

- Stock deduction through the stock service (batches, weighted items, combos, unit conversions).
- Price resolution in the sale flow.
- Sale-related queries.
- Performance tests (bill completed within 3 seconds).
- **API operations (you publish the schema and build them, `API.md` section 2):** `sales.list`, `sales.get`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M5 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-06 · Receipt data and reprint rules

Size M · Milestone M6 (Receipts and hardware) · Depends: B1-05 · Unblocks: none · Gate: G5

- Receipt data endpoint (shop details, BIN, bill number, cashier, QR, Mushak 6.3 fields and buyer details when given), English text only for now (D-040, D-060).
- Reprint marking (`print_count`).
- `receipt_templates`.
- **API operations (you publish the schema and build them, `API.md` section 2):** `receipts.get`, `receipts.printed`, `receipt_templates.get`, `receipt_templates.put`, `receipt_templates.logo`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M6 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-08 · Credit sales, gift cards and store credit payments

Size L · Milestone M8 (Customers, credit and loyalty) · Depends: B1-05, B2-08 · Unblocks: B1-09, B2-12 (BE2)

- Credit sale in the payment flow.
- Gift card and loyalty payment methods.
- Store credit as a payment method.
- Credit-limit checks with approval.
- Due collections at the counter, counted in the shift's expected cash (D-038).
- Customer ledger entries carry `balance_type` (D-039).
- **API operations (you publish the schema and build them, `API.md` section 2):** `due_collections.create`, and credit, gift card, loyalty and store-credit payments inside `sales.create` and `sales.complete`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M8 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-11 · Promotion engine and coupons

Size M · Milestone M11 (Promotions and coupons) · Depends: B1-05 · Unblocks: B2-11 (BE2)

- `promotions`, `promotion_targets`, `coupons`, `coupon_redemptions`, `sale_promotions`.
- Evaluation engine (item, category, bill; BOGO; minimum purchase; schedule; priority; stacking).
- Coupon limits.
- Discount order on a bill: promotions by priority, then the coupon, then manual discounts; the role limit is checked on the manual part (D-052).
- **API operations (you publish the schema and build them, `API.md` section 2):** all of section 4.14.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M11 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-09 · Returns and refunds

Size M · Milestone M9 (Returns and exchanges) · Depends: B1-08, B2-09 (BE2) · Unblocks: B2-12 (BE2)

- `sale_returns`, `sale_return_items`.
- Return window check.
- Refund by cash, store credit or exchange.
- Refund payments (`direction = out`).
- Return numbers, and a Mushak 6.7 credit note number when the sale has a buyer BIN (D-060).
- Approval rules (`return`, `return_window`).
- Ledger entries for returns reference `sale_return_id` (customer ledger, loyalty, gift cards, D-039). `returns.create` is idempotent (D-032).
- Refund VAT amounts come from the original sale lines and are never re-rounded (D-026).
- Cash back is always paid in cash at launch, even for card or MFS sales (D-051). Loyalty points earned on returned lines are reversed, and points used are given back in proportion (D-050).
- **API operations (you publish the schema and build them, `API.md` section 2):** all of section 4.12.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M9 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-12 · Background jobs, alerts and expenses

Size L · Milestone M12 (Expenses, reports and alerts) · Depends: B1-04, B2-08 · Unblocks: B1-13, B2-12 (BE2)

- Celery and Redis introduced.
- Background jobs for overdue-due and shift-difference alerts. The expiry and low-stock jobs belong to `inventory` and come in B2-12 on this Celery set-up (D-034, D-075).
- `notifications`. Alert jobs live in the app that owns the data and write through `accounts.services` (D-034).
- `background_jobs` table and `jobs.get` (D-035), with job results in file storage (D-036).
- `expense_categories` and `expenses`; a drawer expense is not also a cash movement (D-038).
- Job that deletes `auth_sessions` rows 90 days after they expire or are revoked (D-054).
- **API operations (you publish the schema and build them, `API.md` section 2):** `expense_categories`, `expenses`, `notifications.*`, `jobs.get`.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M12 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-13 · End-to-end acceptance suite per preset

Size M · Milestone M13 (Shop-type presets) · Depends: B1-12, B2-13 (BE2) · Unblocks: B1-14

- End-to-end acceptance test suite, one scenario per preset (requirements section 9), run on the seeded demo shops in staging (D-058).
- Test data builders shared with the unit and integration suites (D-030).
- BE1's seed steps for the demo shops (D-058, D-073): shops, branches, registers, staff, modules and receipt defaults per preset, customers and sales history. BE2's steps (B2-13) add the catalog, stock and suppliers.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M13 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

### B1-14 · Security, load tests, monitoring and deployment

Size L · Milestone M14 (Hardening and launch readiness) · Depends: B1-13 · Unblocks: none

- Security review and penetration testing.
- Full RLS and role audit.
- Load tests with k6 (50 branches, 10,000 bills a day, 50,000 products).
- Sentry alerts go to the person on call; support line and on-call rota of Ragib, Rashed and Ariful, 9:00 to 23:00 daily (D-067).
- Error logging and monitoring: Sentry for backend and frontend with personal data scrubbed, structured JSON logs, uptime check on `health.ready` (D-055).
- Staging and production hosting (D-076, set up at the end, D-072): frontend on Vercel (`sin1`); backend as a Render web service in Singapore from the production image, health check on `health.ready`, migrations as the migration role before each release; database on Neon in Singapore (AWS `ap-southeast-1`), the app on the pooled connection and migrations on the direct one. Render instance size chosen after the load test. Releases without downtime come from Render's health-checked deploys. Check the seed command refuses to run in production (D-058).
- Check on Neon that the D-031 roles work as designed (an app role without `BYPASSRLS`, and `pos_auth` with it); if Neon does not allow `pos_auth`, record the alternative in `DECISIONS.md` before launch.
- **API operations (you publish the schema and build them, `API.md` section 2):** none.
- **Done when:** unit tests cover the task's logic and integration tests cover its endpoints (as the app role, with RLS and a cross-shop case) (D-030), your part of the M14 exit criteria passes (see `PLAN.md`), tests are green, the OpenAPI schema is current, and the docs are updated.

---

## Log (newest last: date · task · what changed · notes for next task)

- 2026-12-07 · B1-00 (part 1) · Database roles (`infra/postgres/init-roles.sh`), `core` app (UUIDv7 base models, tenant context, RLS helper and coverage check, app-role privileges, `health.live`, `health.ready`), custom user model, tests run as the app role, Docker dev environment, `Makefile`, CI on the real roles (D-071). · Still open in B1-00: staging VM, Cloudflare Tunnel and CD; GitHub rules for `main`; CI check that no app imports another app's models; TypeScript types in `contracts/` (handoff to Rashed). B1-01: inherit `TenantModel`, call `enable_rls` in each tenant migration, and call `set_shop_context` from the session authentication class.
- 2026-12-07 · B1-00 (part 2) · Staging, the Cloudflare Tunnel and CD are deferred by Ragib: for now the project keeps CI only, no deploy pipeline. Added `backend/.dockerignore` so `.env` never goes into an image. · When CD is picked up again, the dropped draft is on branch `b1-00-staging-cd` before this commit (production image with Gunicorn, server compose, deploy workflow, runbook). GitHub rules for `main` are still to set in the repository settings.

- 2026-12-07 · B1-00 (part 3) · CD brought back (reverses the deferral in part 2): production image (Gunicorn, non-root), production settings behind Cloudflare, `infra/compose.server.yml`, deploy workflow to staging (GHCR, SSH through Cloudflare Access, migrate as the migration role, wait for `health.ready`), runbook `docs/DEPLOY.md`. · Left before `[x]`: DEPLOY.md steps 1 to 4 (Droplet, Cloudflare Tunnel and Access, `staging` secrets, `main` ruleset; the repository is public, so rulesets are available), then one deploy. Rashed is not yet a collaborator on the repository. Staging reseed (D-066) waits for `make seed` (M1).
- 2026-12-07 · B1-00 (done) · Marked `[x]` by Ragib. Code, CI and the deploy pipeline are on `main`; CI is green. · Deferred to the end, before launch: DEPLOY.md steps 1 to 4 (staging VM, Cloudflare Tunnel and Access, `staging` secrets, `main` ruleset) and the first deploy, together with the Vercel project (F2-00). TypeScript types in `contracts/` wait on Rashed. The import-boundary CI check belongs to B2-00. B1-01: inherit `TenantModel`, call `enable_rls` in each tenant migration, and call `set_shop_context` from the session authentication class.
- 2026-12-12 · B1-01 (part 1, tenancy tables) · `accounts` migration 0002: global `shop_types` and `shops` (all DATA-DICTIONARY columns, incl. terms and `is_demo`), tenant `branches` and `registers` with RLS, `UNIQUE (shop_id, code)` and `UNIQUE (shop_id, branch_id, code)`, globally unique `device_token_hash`, and a composite FK `registers (shop_id, branch_id) → branches (shop_id, id)` for the same-shop rule. `apps.core.testing.TenantTestCase` now creates the three fixture shops as real rows. · B2-02 (BE2) can start: tenant models inherit `TenantModel` and reference `accounts.Shop`; branch-scoped tables use the same composite FK to `branches (shop_id, id)`. `shops.default_language` defaults to `bn`; every shop has both languages (D-079).
- 2026-12-12 · B1-01 (part 2, roles and memberships) · `accounts` migration 0003: global `permissions`; tenant `roles`, `role_permissions`, `memberships`, `membership_branches` with RLS, per-shop uniques and same-shop composite FKs to `roles`, `memberships` and `branches`. Rule 10 as a deferred constraint trigger (`accounts_require_active_owner`) on membership changes and on roles losing `is_owner`. Join tables keep a UUID `id` with a unique pair instead of a composite PK (docs updated). · Next in B1-01: `auth_sessions`, login and context selection; the members API maps the trigger error (constraint `shop_active_owner_required`) to `LAST_OWNER`. Permission codes and default roles come with B2-01. Tests that change owners call `SET CONSTRAINTS ALL IMMEDIATE`, because a test transaction never commits.
- 2026-12-12 · B1-01 (part 3, sessions and login) · `auth_sessions` (migration 0004) and the D-031 function `auth_user_memberships(user_id)` owned by `pos_auth`; `SessionTokenAuthentication` (cookie `__Host-pos_session` or Bearer, revoked/expired/idle checks, membership and shop must be active, sets the shop context, CSRF on cookie requests); permissions `HasShopContext` (default), `IsSignedIn`, `IsSignedInMayChangePassword`; endpoints `auth.login`, `auth.memberships`, `auth.context` (token rotation, register makes a terminal session), `auth.me`, `auth.logout`, `auth.logout_all`, `auth.change_password`; password lockout and a per-IP login throttle; error envelope and `X-Request-ID` in `apps/core/errors.py`. Schema published for these operations. D-080 (native login without the proxy secret; client types). · Next: part 4, terminal login (device check, terminal staff, PIN login, verify/set PIN, PIN lockout) with the other D-031 functions. `auth.me` returns `open_shift_id: null` until B1-04 and `terms_accepted` from `terms_accepted_at` until B2-01 defines the current terms version. Tests that change a shop's only owner must add another owner first: Django's test teardown runs the deferred owner check.
- 2026-12-12 · B1-01 (part 4, terminal login) · Migration 0005: the D-031 functions `auth_register_by_device`, `auth_terminal_staff`, `auth_pin_membership` (owned by `pos_auth`). Endpoints `auth.device_check`, `auth.terminal_staff`, `auth.pin_login` (public with `X-Device-Id`, no proxy secret needed, per-IP `pin` throttle), `auth.verify_pin` and `auth.set_pin`. PIN lockout (5 wrong, 5 minutes) counted outside the request transaction. Device codes: `services.new_device_code` / `rotate_device_code` (shown once, hash stored, D-033). The authentication class now sets the RLS context only inside a transaction and always puts `request.shop_id` on the request; non-atomic views open `shop_context([request.shop_id])` themselves. · Next: part 5, `audit_logs` and `approvals`. `registers.rotate_device`, `members.set_pin` and `members.unlock_pin` endpoints come in part 7 on top of these services.
- 2026-12-12 · B1-01 (part 5, audit and approvals) · `audit` migration 0001: append-only `audit_logs` (app role has no UPDATE/DELETE), RLS with the D-031 platform predicate (rows without a shop only with `app.is_platform_admin`), same-shop branch FK; `audit.services.record(...)` and `audit.selectors.audit_logs(...)`. `accounts` migration 0006: `approvals` with RLS and a same-shop branch FK; `services.consume_approval` (single use, must match action, requester, branch, record and time; row locked). `RequirePermission.of(code)` (owners hold every code). Cursor pagination in `apps/core/pagination.py` (`limit`, `cursor`, `{results, next}`). Endpoint `GET /audit-logs` (`audit.view`) lives in `accounts` and reads through `audit.selectors`, since `audit` sits below `accounts`. · Next: part 6, platform admin (`create_platform_admin`, `platform.shops.*`, reset password, unlock user; audit rows for platform actions). `approvals.create` and `approvals.managers` come in B1-04 on top of `check_pin` and this table; its expiry time is decided there. Audit rows are not yet written for auth events; part 7 writes them for roles, members, branches and registers.
- 2026-12-12 · B1-01 (part 6, platform admin) · `IsPlatformAdmin`; `platform.shops.list` (cursor, owner and branch counts), `create` (shop from its type's default modules and settings, a system Owner role, the first owner; an existing user keeps their password), `get`, `update`, `suspend` (reason required; members' sessions end on the next request), `reactivate`, `add_owner`; `platform.users.reset_password` (temporary password, must change, sessions revoked) and `platform.users.unlock`. Every platform access writes an audit row (user actions as platform-level rows). `create_platform_admin` command (password from a prompt or `PLATFORM_ADMIN_PASSWORD`; promotes an existing user). Code in `apps/accounts/platform_views.py` and `services.platform_*`. · For B2-01: shop creation applies only modules, settings and the Owner role; the Manager, Cashier and Stock keeper roles with their permission codes are B2-01. The catalog side of a preset (custom fields, units, tax defaults) cannot be applied from `accounts`, which sits below `catalog`: B2-01 needs a way (for example a catalog service run after creation by a higher layer, or catalog seeding on first use). `platform.shop_types.*` is B2-01. Next: part 7, shop admin APIs, which closes #18.
- 2026-12-12 · B1-01 (part 7, shop admin; task done) · `apps/accounts/admin_views.py`: `branches` (list for any member; create and update with `branch.manage`), `registers` (with `register.manage`; create returns `device_code` once) and `registers.rotate_device`, `roles` (permission set replaced on update; system roles and roles with members cannot be deleted) and `permissions`, `members` (cursor list, create, get, update, delete = removed with sessions revoked), `members.set_pin`, `members.unlock_pin`, `members.reset_password`. Every change audited. `SmallListPagination` (`page`, `page_size`, `{results, count, next}`). `LAST_OWNER` (422) checked in the services before the deferred trigger. D-081: non-owners cannot escalate through custom roles; member password resets only for people of this shop alone; member password only for new accounts. 200 backend tests; schema has all B1-01 operations. · B1-01 is complete except what other tasks own: presets, default roles and the permission catalog, `shop.*`, `settings.*` (with `idle_lock_minutes`) and `platform.shop_types.*` are B2-01 (also the catalog side of presets, see part 6); `approvals.create` and `approvals.managers` are B1-04. Branch scope for lists (a manager sees their branch) is not applied yet; add it with the first branch-scoped reports and sales lists. Staging hosting is B1-14 (D-072, D-076).
- 2026-12-12 · B2-01 (done, by Ragib after D-075) · Migration `accounts.0007` seeds the 44 permission codes and the four shop types from `apps/accounts/presets.py` (only where missing; the database is the source afterwards); `audit.0002` adds `app_settings_history` (append-only, RLS). Shop creation now copies the type's settings, creates the system roles Owner, Manager, Cashier and Stock keeper (`DEFAULT_ROLES`) and runs `settings.SHOP_CREATED_STEPS`. Endpoints `shop.get`, `shop.update`, `shop.accept_terms`, `settings.get`, `settings.update` (validated, history and audit), `settings.modules_update`, `platform.shop_types.list` and `update`. `TERMS_NOT_ACCEPTED` on every shop-scoped call until the shop accepts `CURRENT_TERMS_VERSION` (env `TERMS_VERSION`). D-082. 213 backend tests. · Waiting on BE2: the catalog's step in `SHOP_CREATED_STEPS` (units, tax rates, custom fields; handoff sent). Ariful must bundle the terms text with the same version string. Test fixtures accept the terms for the three test shops; terms tests reset it. Preset contents are a first version for B2-13.
- 2026-12-12 · B1-04 (part 1, shifts and cash) · Migration `accounts.0008`: `shifts` (one open shift per user and per register by partial unique indexes, `UNIQUE (shop_id, client_request_id)`, same-shop FKs), `cash_movements` and `z_reports` (insert and read only for the app role), RLS on all. `apps/accounts/shifts.py`: totals and the D-038 expected-cash formula (unit test per cash flow). Services `open_shift` (idempotent), `move_cash` (cash out by role flag needs a `cash_out` approval), `close_shift` (refuses `PAYMENT_PENDING`, freezes the Z-report), `shift_totals` with `settings.SHIFT_TOTALS_STEPS`. Endpoints `shifts.current`, `open`, `get`, `list`, `cash_move`, `cash_moves`, `summary`, `close`, `z_report` (blind count for cashiers). D-083. 231 backend tests. · Next: part 2, `approvals.managers` and `approvals.create` with the `approval_minutes` shop setting; then #30 closes. B1-05 must register its `SHIFT_TOTALS_STEPS` step.
- 2026-12-12 · B1-04 (part 2, approvals; task done) · Setting `approval_minutes` (1 to 60, starting value 5) in `BASE_SETTINGS`, the settings API and every shop type (migration `accounts.0009` adds missing setting keys to shop types; existing values kept). `presets.APPROVAL_CODES` maps each approval action to the code that approves it. `selectors.approvers` (active members with a PIN, allowed in the branch, owner or holding the code without `requires_approval`); `services.create_approval` (no self-approval; manager PIN checked with `check_pin`, so wrong PINs count toward that manager's lockout; outside the request transaction). Endpoints `approvals.managers` and `approvals.create`. M4 exit scenario covered by a test (one cashier, two branches, two shops). 242 backend tests. · B1-05 consumes approvals with `services.consume_approval` (discount over limit, void) and must register its `SHIFT_TOTALS_STEPS` step; B2-04 (number sequences) is next in BE1.
- 2026-12-12 · B2-04 (done, by Ragib after D-075) · Migration `accounts.0010`: `number_sequences` (RLS, same-shop FKs, one sequence per register and type or per branch and type by partial unique indexes). `services.next_number(branch_id, sequence_type, register_id=None)` takes gap-free numbers inside the caller's transaction with the row locked; created on first use with the D-026/D-084 prefix. `selectors.closed_shifts(...)`: closed shifts with their Z-report, the base for shift reports. Concurrency tests with real parallel transactions: unique gap-free numbers, and one open shift per user and per register. D-084. 254 backend tests; no API change. · B1-05 takes bill numbers with `next_number(branch, "bill", register)` inside the sale transaction (held bills only on completion, D-049); B2-10 (BE2) takes `po` and `receipt` numbers the same way. Next in BE1: B2-08 (customers), which needs BE2's `customer_groups` table from B2-02.
- 2026-12-13 · B1-05 (done) · Migration `sales.0001`: `payment_methods` (one per code; cash, card, bKash, Nagad, Rocket for new shops through `SHOP_CREATED_STEPS`), `sales` (`UNIQUE (shop_id, client_request_id)`, bill number unique per branch and null while held), `sale_items` (snapshots, `unit_factor`, `base_quantity`, `price_overridden`), `payments` (verified needs a transaction ID), RLS and same-shop FKs on all. `apps/sales/bill.py`: the bill arithmetic and the one VAT rounding `round_bill_vat` (worked examples in D-090 and unit tests). Services `price`, `create_sale` (idempotent), `update_held`, `complete_held` (safe to retry), `discard_held`, `void_sale` (open shift, reason, approval unless the role holds `sale.void` freely; `reverse_sale` and payments out), `fail_payment`; `selectors.shift_totals` registered in `SHIFT_TOTALS_STEPS`. New reads: `catalog.selectors.sale_variants` (in BE2's module, agreed with Ragib; Rashed to review), `accounts.selectors.discount_limit`, `open_shift`, `shift_is_open`. Endpoints `payment_methods` list, create, update; `sales.preview`, `create`, `update_held`, `complete`, `discard_held`, `void`; `payments.update`. Concurrency test: 12 parallel sales on 3 registers agree with stock, payments and shift totals, with gap-free bill numbers; a retried request makes one bill. D-090. 427 backend tests. · B2-05 adds `sales.list` and `sales.get` (reuse `views.sale_out`) and the 3-second performance test. B2-08 must make `customer_id` work (group prices through `sale_variants(..., customer_group_id)`) and add the FK; B1-08 adds credit, gift card, loyalty and store-credit payments and moves failed payments to customer due; B1-11 adds coupons, promotions and `sale_promotions`.
- 2026-12-13 · Fix (no task; D-092) · 22 paged list endpoints declared a bare array in `contracts/schema.yml`, so the real `/platform/shops` crashed the frontend. `core.pagination.paged()` with `CURSOR_PARAMS` / `PAGE_PARAMS` now declares the envelope; `sales/tests/integration/test_list_contract.py` compares every list's real shape with its schema. Renamed the sales `BatchRef` component (`SaleBatchRef`) that clashed with inventory's. Frontend part done for Ariful in the same PR. 440 backend tests. · New paged views must use `paged()`; the contract test catches a miss.
- 2026-12-13 · B2-08 (done) · Migration `customers.0001`: `customers` (phone unique per shop when set), `customer_ledger`, `loyalty_transactions`, `gift_card_transactions` (append-only: REVOKE plus trigger), `due_collections`, `gift_cards`; RLS and same-shop FKs on all. `sales.0002` makes `sales.customer_id` a same-shop FK. Services `post_balance`, `post_points`, `earn_for_sale`, `reverse_sale_points`, `adjust_points`, `issue_gift_card`, `update_gift_card`, `redeem_gift_card`, `refund_gift_card`, `create_customer`, `update_customer`, `anonymize_customer`; selectors `ledger_mismatches`, `dues`, `sale_customer`, `customer_group_id` (fills `VARIANT_LOOKUP_CUSTOMER_GROUP`), `shift_totals` (due collections in the shift). Sales: a customer's group prices the bill, completion earns points (loyalty module), a void takes them back. Endpoints: all of 4.11 except `due_collections.create` and the group operations, plus `customers.sales` in `sales`. New: `accounts.selectors.module_enabled`, `catalog.selectors.customer_group_exists`. D-093. 471 backend tests. · B1-08: credit sales post `credit_sale` with `post_balance` (limit check, `CREDIT_LIMIT_EXCEEDED`), `due_collections.create` posts `due_payment`, gift cards use `redeem_gift_card`, points use `post_points(..., "redeem")`, store credit `store_credit_used`; failed payments with a customer post `failed_payment`. Points earned exclude gift card, loyalty and store-credit payments (`POINTLESS_METHODS`).
- 2026-12-13 · B1-12 (done) · Celery and Redis: `config/celery.py`, settings (`REDIS_URL`, `CELERY_TASK_ALWAYS_EAGER`, beat schedule), Redis in `infra/docker-compose.yml`, `make worker`; tests run tasks eagerly. `apps.core.tasks.for_each_shop`. Migration `accounts.0012`: `notifications`, `background_jobs` (RLS) and the settings `due_alert_days`, `cash_difference_alert`; `sales.0003`: `expense_categories`, `expenses` (RLS, same-shop FKs). Services `notify`, `mark_read`, `mark_all_read`, `create_job`, `job_progress`, `finish_job`, `fail_job`, `purge_old_sessions`, `shift_difference_alert` (queued on shift close); selectors `alert_recipients`, `recently_alerted`; tasks `customers.tasks.due_overdue_alerts`, `accounts.tasks.purge_old_sessions`, `accounts.tasks.shift_difference_alert`. Expenses with drawer rules; `drawer_expenses` in shift totals. Endpoints `expense_categories`, `expenses`, `notifications.*`, `jobs.get`. CI: a Redis service and a broker test (a job through Redis to a worker; `REQUIRE_REDIS`), a beat-schedule check, and a guard that every test class is tagged (the B1-05 bill tests had no tag and never ran in CI; now tagged). D-095. 509 backend tests. · B2-12: the expiry and low-stock jobs go in `inventory/tasks.py` with `for_each_shop`, `alert_recipients("stock.view", branch)` and `notify`, plus a beat entry. B1-14: deploy the Render worker (`celery -A config worker --beat`) and Render Key Value, and set `REDIS_URL`. Profit and loss (B2-12) reads `expenses`.
- 2026-12-13 · B2-05 (done) · `sales.list` (cursor, newest first; filters status, bill_no, q, branch, cashier, customer, shift, mine, dates in the shop's time zone) and `sales.get`; visibility: branch scope, own sales plus the branch's held bills without `sale.view_all` (`views.visible_sales`). A chosen `batch_id` is checked against the item while pricing (an unknown batch used to fail with a 500 at the database); stock-side validation errors map to `VALIDATION_ERROR`. New: `inventory.selectors.batch_owners`. Mixed-bill test (pieces, box price, weight, FEFO batch, combo) and the NFR-01 test: a 10-line bill under 3 s and under 150 queries (98, 0.09 s when written). D-098. 538 backend tests. · B1-06's `receipts.get` can reuse `sale_out` and `visible_sales` for its permission.
- 2026-12-13 · B1-06 (done) · Migration `sales.0004`: `receipt_templates` (RLS, same-shop branch FK, one per level). Services `effective_template`, `put_template` (audited), `set_template_logo`, `mark_printed` (atomic count, reprints audited). Endpoints `receipts.get` (English data, shop time zone, tax breakdown per rate, QR text), `receipts.printed`, `receipt_templates.get`, `put`, `logo`. `accounts.selectors.letterhead` now includes the email. D-099. 545 backend tests. · F1-06 prints from `receipts.get` and calls `receipts.printed` after each print; Z-reports and refund slips (B1-09) can reuse `effective_template` and `letterhead`.
- 2026-12-14 · B1-08 (done, by Rashed for Ragib) · Migration `sales.0005` adds the `credit`, `gift_card`, `loyalty` and `store_credit` payment methods to existing shops; new shops get them from `add_default_payment_methods`. Sales: `_take_payments` takes the four methods (credit, loyalty and store credit need the bill's customer, credit the `credit_sales` module; `gift_card_code` and whole-number `points` only on their method), a credit payment is a `credit` payment row and the sale's `due_amount`; credit over the limit answers `CREDIT_LIMIT_EXCEEDED` unless `approval_id` is a `credit_limit` approval for the customer or the role holds `customer.credit` freely (audited); `sales.complete` now uses its `approval_id`. A void reverses credit and store credit and refunds gift cards (refused once part of the credit is paid off); a failed card or MFS payment with a customer becomes their due. Customers: services `charge_credit`, `spend_store_credit`, `points_value`, `redeem_points`, `reverse_sale_balances`, `refund_sale_gift_cards`, `failed_payment_due`, `collect_due`; endpoint `due_collections.create`. D-102. 588 backend tests. · B1-09: a return of a credit sale posts `return_credit` (or lowers the due) and gives back points in proportion (D-050); `refund_gift_card` is ready for returns paid by gift card. Selling gift cards at the till for money (mentioned in D-093) is not built: it needs its own decision.
- 2026-12-14 · B1-09 (done, by Rashed for Ragib) · Migrations `sales.0006` (`sale_returns`, `sale_return_items` with `sd_amount` and `tax_amount`, `payments.sale_return_id`; RLS and same-shop FKs) and `customers.0002` (`sale_return_id` on `customer_ledger`, `loyalty_transactions`, `gift_card_transactions`). `apps/sales/returns.py`: `returnable`, `line_refund` (shares of the sale line, never re-rounded), `split_refund` (proportional over credit, store credit, points, gift cards and money; the last return settles the bill) and `create_return` (shift, window and approvals, return and credit-note numbers, `inventory.post_return`, customer side, cash `out` or store credit, exchange bill in the same transaction, sale status, audit `sale.return`). Customers: `reduce_due_for_return`, `credit_for_return`, `points_for_return`, `selectors.sale_takes`. Endpoints `sales.returnable`, `returns.create`, `list`, `get`, `slip`. Shift `returns_total`; `reports.sales` takes returns off. D-103. 615 backend tests. · The dashboard still shows gross sales (D-100). Frontend: regenerate `contracts/schema.d.ts` (`pnpm gen:api`).
- 2026-12-14 · B1-11 (done, by Rashed for Ragib) · Migration `promotions.0001`: `promotions`, `promotion_targets`, `coupons` (code unique per shop), append-only `coupon_redemptions`, with RLS and same-shop FKs. Migration `sales.0007`: `sales.coupon_id` becomes a same-shop FK and `sale_promotions` is added. Pure engine `promotions/engine.py` (percent, fixed, BOGO, minimum purchase; item, category with subcategories, bill; branch targets; schedule; priority; per-line stacking); `promotions.selectors.evaluate_bill` feeds `sales.services.price`, and `sales.bill` applies manual discounts on what the offers leave (D-052, D-104). A coupon is counted at completion under a row lock; reason codes shared by `coupons.validate` and `COUPON_INVALID`. Endpoints: all of API.md 4.14. New reads `catalog.selectors.variant_categories`, `existing_variant_ids`, `existing_category_ids` and `accounts.selectors.existing_branch_ids`. Tests: engine and bill unit tests, API and sale integration tests, coupon limits with parallel sales. 621 backend tests. · Open for Ragib in D-104: a void keeps the coupon use; the customer group's `discount_percent` is still not applied. B2-11 can build the promotion screens on 4.14.
