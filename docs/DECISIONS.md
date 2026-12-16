# Design Decisions

A record of the choices that shape the system, with the reasons, so they are not reopened by accident.

**Status values**
- **Accepted:** decided by the project owner.
- **Proposed:** recommended during design, built into the docs, but not yet explicitly confirmed. Confirm or replace these. (None at the moment: all decisions are accepted.)
- **Superseded:** replaced by a later decision (kept for history).

**Rules for this file:** add new entries at the end with the next number. To change a decision, add a new entry and mark the old one superseded. Do not delete entries.

## Index

| ID | Decision | Status |
|---|---|---|
| D-001 | Django and PostgreSQL | Accepted |
| D-002 | Modular monolith, not microservices | Accepted |
| D-003 | Shared database, shared schema, `shop_id` plus RLS | Accepted |
| D-004 | Tenant context comes from the session; limited DB role | Accepted |
| D-005 | Global users with per-shop memberships | Accepted |
| D-006 | Shifts are per register, branch and user | Accepted |
| D-007 | Shop types are configuration | Accepted |
| D-008 | The variant is the sellable unit | Accepted |
| D-009 | Stock and balances are append-only ledgers | Accepted |
| D-010 | Completed sales are immutable, lines are snapshots | Accepted |
| D-011 | Server-generated UUIDv7 keys and per-shop idempotency | Accepted (extended by D-032) |
| D-012 | Money and quantity precision | Accepted |
| D-013 | Authentication: phone or email, per-shop PIN, no 2FA | Accepted |
| D-014 | Offline sync is deferred | Accepted |
| D-015 | SMS and email sending is deferred | Accepted |
| D-016 | In-app notifications stay in scope | Accepted |
| D-017 | Django specifics: custom user, composite keys, migrations | Accepted |
| D-018 | API and tooling stack | Accepted (testing extended by D-030) |
| D-019 | Next.js frontend | Accepted (rendering and UI library decided in D-023) |
| D-020 | API authentication: server-side sessions on `auth_sessions` | Accepted |
| D-021 | Launch scope covers all shop types | Accepted |
| D-022 | Repository, modules, tracking and deployment | Accepted (task tracking superseded by D-029; layering changed by D-034; team changed by D-057; module ownership changed by D-069) |
| D-023 | Next.js rendering and UI library: shadcn/ui (gate G1) | Accepted |
| D-024 | Identity rules and session lifetimes (gate G2) | Accepted |
| D-025 | Branch scope, branch pricing and negative stock (gate G3) | Accepted |
| D-026 | Bill numbers and VAT rounding (gate G4) | Accepted |
| D-027 | Delivery format and receipt printing (gate G5) | Accepted (printer test timing changed by D-059) |
| D-028 | Out of scope for now: offline selling, restaurant mode, shift rosters | Accepted |
| D-029 | Task progress is tracked with checkboxes in the task files | Superseded by D-074 |
| D-030 | Testing: unit and integration tests | Accepted |
| D-031 | Lookups before a shop context, and platform access, under RLS | Accepted |
| D-032 | Idempotency key on every stock or money document | Accepted |
| D-033 | Register device token stored hashed; register code | Accepted |
| D-034 | Module layering and table ownership | Accepted |
| D-035 | Background jobs before and after Celery | Accepted |
| D-036 | File storage for images, logos and exports | Accepted |
| D-037 | No rounding settings; only the VAT rounding of D-026 | Accepted |
| D-038 | Drawer cash, expected cash and the Z-report snapshot | Accepted |
| D-039 | Ledger references and unit snapshots | Accepted |
| D-040 | Receipts print in English text first; Bangla receipts later | Accepted (printer test timing changed by D-059) |
| D-041 | Fiscal device support is not required for launch (gate G6) | Accepted |
| D-042 | Card and MFS payment confirmation and failed payments | Accepted |
| D-043 | Session lifetimes and lockout values | Accepted |
| D-044 | Software versions | Accepted |
| D-045 | API transport: CSRF, cookies, pagination, mock tooling | Accepted |
| D-046 | Generated barcodes and weighing-scale barcodes | Accepted |
| D-047 | VAT base: discounts and service charge | Accepted (confirm with an accountant) |
| D-048 | Average cost when stock is negative | Accepted |
| D-049 | Bill numbers have no gaps | Accepted |
| D-050 | Loyalty points rules | Accepted |
| D-051 | Refunds of card and MFS sales | Accepted |
| D-052 | Order of discounts on a bill | Accepted |
| D-053 | Backups and recovery targets | Accepted |
| D-054 | Data retention and customer deletion | Accepted (confirm record-keeping period with an accountant) |
| D-055 | Hosting timing, monitoring and load testing; phase assignments confirmed | Accepted |
| D-056 | Hosting: Vercel for the frontend, a cloud VM behind Cloudflare Tunnel for the backend (gate G7) | Accepted (backend hosting superseded by D-076) |
| D-057 | Team: three members, one frontend lane | Accepted (backend task split changed by D-075) |
| D-058 | Demo shops for every preset; only real shops in production | Accepted |
| D-059 | Real-printer test moves to final testing | Accepted |
| D-060 | VAT model: regimes, supplementary duty, tax types, buyer BIN, credit notes, Mushak reports | Accepted (to be confirmed by an accountant, gate G8) |
| D-061 | VM provider, region and secrets | Accepted (VM superseded by D-076; secrets rule kept) |
| D-062 | Code quality tools and frontend libraries | Accepted |
| D-063 | First platform admin, forced password change and owner password reset | Accepted |
| D-064 | GitHub rules for status commits | Superseded by D-074 |
| D-065 | Print service, Android printing, labels, scales and customer display | Accepted |
| D-066 | Business day and staging data | Accepted |
| D-067 | Shop billing, terms and privacy, support | Accepted |
| D-068 | Remaining small decisions | Accepted |
| D-069 | Lanes and handoff messages | Accepted |
| D-070 | Frontend design system, forms, fonts and language | Accepted |
| D-071 | Database roles, the core app and running tests as the app role | Accepted |
| D-072 | Staging and the Vercel project come at the end; M0 checks the proxy without `/me` | Accepted |
| D-073 | M0 checks: shop-first indexes, import boundaries, test fixtures and seed steps | Accepted |
| D-074 | Task status moves to GitHub Issues | Accepted |
| D-075 | Backend lanes own whole modules; tasks depend on task IDs | Accepted |
| D-076 | Hosting for now: Vercel, Render and Neon | Accepted |
| D-077 | Ruleset for `main` now, approvals later | Accepted |
| D-078 | Development: only PostgreSQL in Docker | Accepted |
| D-079 | Every shop has Bangla and English; Bangla by default | Accepted |
| D-080 | Native login without the proxy secret; session client types | Accepted |
| D-081 | Shop admin guards, page-number responses and member passwords | Accepted |
| D-082 | Presets as data, default roles, shop-created steps, settings and terms version | Accepted |
| D-083 | Shift totals from other apps, blind count, cash-out and approval rules | Accepted |
| D-084 | Document number prefixes and how sequences are created | Accepted |
| D-085 | Catalog API rules; accounts.permissions is public to API views | Accepted |
| D-086 | Product search, image storage, and the product import file | Accepted |

---

## D-001: Django and PostgreSQL
**Status:** Accepted

**Context:** The backend technology had to be chosen.

**Decision:** Django for the backend and PostgreSQL for the database. The API and tooling choices are in D-018, the frontend in D-019 and API authentication in D-020.

**Consequences:** Django apps form the module boundaries (D-002). PostgreSQL gives Row-Level Security (D-003), partial indexes, JSONB and strong transactions, which the design relies on.

---

## D-002: Modular monolith, not microservices
**Status:** Accepted

**Context:** A sale writes the bill, lines, payments, stock movements, customer ledger, loyalty and shift totals, all of which must succeed or fail together. Scale is small (up to 50 branches, about 10,000 bills a day).

**Decision:** One Django project and one deployable, split into domain apps (`accounts`, `catalog`, `inventory`, `sales`, `customers`, `purchasing`, `promotions`, `audit`). Apps interact through `services.py` interfaces, not by writing to each other's models.

**Alternatives considered:** Microservices. Rejected for now: distributed transactions and sagas for the core sale flow, broken cross-domain foreign keys, much higher operating cost for a small team.

**Consequences:** Simple transactions and one database. Later candidates to split out: notifications, reporting (read replica), print/hardware agent, background jobs. The core (sales, payments, inventory, shifts, ledgers) stays together. A test fails if one app imports another app's models directly, so the module boundaries hold.

---

## D-003: Shared database, shared schema, `shop_id` plus RLS
**Status:** Accepted

**Context:** The system must serve many shops safely, and a new shop must need no backend change.

**Decision:** One database and one schema. Every shop-owned table has `shop_id` (and `branch_id` where relevant). Isolation is enforced by PostgreSQL Row-Level Security, enabled and forced on every shop-owned table.

**Alternatives considered:**
- *Database or schema per shop:* stronger physical isolation, but many connection pools or many migrations, harder cross-shop owner reports, more operations work. Not needed at this scale.
- *One database user per shop:* adds little real security (the app server would hold every shop's credentials, so an app compromise exposes all), costs a connection pool per user, and means storing database credentials in a table. It does not address the main risk, which is an application bug that forgets a `WHERE shop_id`.

**Consequences:** Every table needs an RLS policy and an index starting with `shop_id`. Restoring one shop alone is harder, so a per-shop export is required (NFR-07). A large customer can later be moved to its own database because `shop_id` is everywhere. Build the per-shop export early.

---

## D-004: Tenant context comes from the session; limited database role
**Status:** Accepted

**Context:** RLS only protects data if the allowed shops are set correctly and the application role cannot bypass it.

**Decision:**
- The allowed shops come from the verified membership and session, never from a client-supplied `shop_id`.
- Per request, inside a transaction, the app sets `app.shop_ids` with `set_config(..., true)`.
- The application connects as a role that is not a superuser and not the table owner. Migrations run as a separate privileged role.
- Platform-admin access to shop data is limited and audited.

**Consequences:** Every request runs in a transaction. Tests must try cross-shop access and expect failure (NFR-14). Connection pooling must be compatible with per-transaction settings. Implement this first, before feature work, because retrofitting is painful.

---

## D-005: Global users with per-shop memberships
**Status:** Accepted

**Context:** One account can own several shops. One shop can have several owners. A cashier can work in different branches and shops.

**Decision:** `users` is global. Access to a shop is a `memberships` row with a role, an optional branch restriction and a per-shop PIN. Owners are memberships with an owner role. At least one active owner must remain. Roles are defined per shop. Removing a membership affects only that shop, and a shop cannot see a user's other shops.

**Consequences:** The login flow ends with choosing shop, branch and register. The session records that context (`auth_sessions`).

---

## D-006: Shifts are per register, branch and user
**Status:** Accepted

**Context:** A cashier may work a shift at Shop 1 Branch 1, then Shop 1 Branch 2, then Shop 2 Branch 3.

**Decision:** A shift belongs to one shop, branch, register and user. Moving means a new shift. Partial unique indexes allow only one open shift per user and one per register. Z-reports are frozen snapshots per shift.

**Consequences:** Cash accountability and reports are per shift. Planned rosters are not modelled (not needed, D-028).

---

## D-007: Shop types are configuration
**Status:** Accepted

**Context:** Pharmacy, grocery, clothing and other shops must share one backend. Adding a shop from the admin panel must need no backend change.

**Decision:** Shop type is a preset (`shop_types`). Behaviour is switched per shop with `shops.enabled_modules`. Extra product fields are defined per shop in `attribute_definitions` and stored in JSONB `products.attributes`. Business code has no shop-type branches.

**Consequences:** Frontends render forms from definitions. Restaurant features (tables, kitchen orders, modifiers) are not defined and would be an optional module later.

---

## D-008: The variant is the sellable unit
**Status:** Accepted

**Decision:** Every product has at least one `product_variants` row (a simple product gets one default variant). Sales, stock, prices, barcodes and branch settings reference `variant_id`.

**Consequences:** One uniform model for all shop types. Price resolution order: customer-group price, then branch price, then default price, then promotions.

---

## D-009: Stock and balances are append-only ledgers
**Status:** Accepted

**Decision:** `stock_movements`, `customer_ledger`, `supplier_ledger`, `loyalty_transactions` and `gift_card_transactions` are append-only. `stock_levels` and the cached balances on customers and suppliers are updated in the same transaction and can be rebuilt from the ledgers. `audit_logs` is also append-only.

**Consequences:** Updates and deletes on ledger tables are not allowed (enforce in the database, not only in code). Corrections are new entries. Reconciliation is possible at any time. The customer, supplier, loyalty and gift card ledgers are built together with those features.

---

## D-010: Completed sales are immutable, lines are snapshots
**Status:** Accepted

**Decision:** A completed sale is never edited. Corrections use a void or a return. A **void is allowed only while the sale's shift is still open**, needs manager approval and a reason, and writes reversing entries (reversing stock movements and payments). It never deletes rows. After the shift closes, corrections are returns. Sale lines copy name, price, cost and tax rate at the time of sale. Held bills are stored as `sales` rows with status `held` and do not affect stock.

**Consequences:** History and profit reports do not change when the catalog changes. A closed shift and its Z-report stay frozen, because nothing can be voided into them.

---

## D-011: Server-generated UUIDv7 keys and per-shop idempotency
**Status:** Accepted (extended by D-032)

**Decision:** Primary keys are UUIDv7 and are **generated by the server**. Retry safety comes from `client_request_id` on sales, which is unique **per shop** (`UNIQUE (shop_id, client_request_id)`). Client-chosen primary keys are not accepted. Bill numbers come from per-register sequences in `number_sequences`.

**Why not client-chosen keys now:** a client could submit an ID that already exists in another shop and learn from the error that it exists. A per-shop idempotency key gives the same retry safety without that leak.

**Consequences:** A retried request creates the record only once (NFR-16). Opening a shift is protected against duplicates by the one-open-shift rules (D-006).

---

## D-012: Money and quantity precision
**Status:** Accepted

**Decision:** Money is `numeric(14,2)`, quantity `numeric(14,3)` (weight-based items), percent `numeric(7,4)`. Totals are stored, not recomputed. No floating point.

**Consequences:** The VAT rounding rule is fixed in D-026 (once per bill, half up to a whole taka).

---

## D-013: Authentication: phone or email, per-shop PIN, no 2FA
**Status:** Accepted

**Decision:** Users log in with phone or email plus password. A 4 to 6 digit PIN gives quick login only on a registered terminal, belongs to one shop membership, and locks after repeated wrong attempts. Accounts lock after 5 wrong password attempts. Manager approval is a PIN entered on the cashier's screen, and both requester and approver are recorded. Two-factor authentication and its columns were removed.

---

## D-014: Offline sync is deferred
**Status:** Accepted

**Decision:** No offline selling and no sync in this version (NFR-03). This is now **out of scope until after launch, with no preparation work** (D-028). A bill in progress must still survive a page refresh or power cut (NFR-04).

**Consequences:** No sync tables, no offline tests, no offline-specific design work. If it is wanted after launch, conflict rules for stock and numbering are designed then.

---

## D-015: SMS and email sending is deferred
**Status:** Accepted

**Decision:** No SMS or email sending now. `notification_logs` stays in the design (with `mobile`, `channel`, `purpose`, `status`, `provider_ref`) but is **not created in the first migration**. Nothing else references it, so adding it later changes no other table. Customer and shop phone and email fields stay.

**Consequences:** Later work: gateway integration, message templates, per-shop opt-in settings and a background sender (a likely first service split).

---

## D-016: In-app notifications stay in scope
**Status:** Accepted

**Decision:** Staff alerts (low stock, expiry, overdue dues, shift cash difference) use the `notifications` table with read/unread state, generated by background jobs from stock, ledger and shift data. This is separate from `notification_logs` (D-015). While building, the Phase 1 dashboard shows low stock from a live query; the `notifications` table and its jobs arrive with the Phase 2 alerts.

---

## D-017: Django specifics
**Status:** Accepted

**Decision:**
- Use a custom user model from the first migration (phone or email login). Changing the user model later is painful.
- Django has no native composite foreign key. "Same shop" references are enforced with database constraints added in migrations and covered by tests.
- RLS policies, partial unique indexes and ledger protections go in migrations with `RunSQL` and a reverse.
- Run the application and migrations with separate database roles (D-004).
- Wrap stock, money and ledger changes in `transaction.atomic` and lock rows (`select_for_update`) when updating stock levels and number sequences.
- A test checks that every shop-owned table has RLS enabled and forced.

**Consequences:** Some constraints live in raw SQL migrations, which need extra care in review.

---

## D-018: API and tooling stack
**Status:** Accepted (testing extended by D-030)

**Context:** The API framework and supporting tools had to be chosen on top of Django and PostgreSQL (D-001).

**Decision:**

| Area | Choice |
|---|---|
| Backend | Django |
| API framework | Django REST Framework |
| Database | PostgreSQL, using the psycopg 3 driver |
| ORM | Django ORM |
| API documentation | drf-spectacular (OpenAPI schema, generated and committed) |
| Filtering | django-filter |
| Testing | Django's built-in test runner. pytest-django is optional and not adopted. |
| UUIDv7 | The standard library's `uuid.uuid7` if the chosen Python version provides it, otherwise a small library |
| Background jobs | Celery with Redis. Introduced when the first background job is needed (expiry and low-stock alerts in Phase 2, later SMS and email). Not required for the MVP. |
| CORS | Configured only if the frontend is served from a separate domain |

**Consequences:**
- Money and quantity stay `DecimalField` and are serialized as strings.
- The tenant context (D-004) must be set inside a transaction for API requests, and set explicitly in Celery tasks and management commands.
- The OpenAPI schema is regenerated and committed when the API changes, so the frontend and Claude Code have an exact API reference.
- Pagination is chosen per endpoint. Cursor pagination suits append-only tables.
- Redis is only needed once Celery is introduced.
- API authentication is covered in D-020.

---

## D-019: Next.js frontend
**Status:** Accepted (rendering and UI library decided in D-023)

**Context:** A frontend technology had to be chosen for the POS and admin screens.

**Decision:** Next.js. The browser talks only to the Next.js origin. Next.js forwards API calls to Django (rewrites or route handlers), so the browser and the API appear to be the same origin.

**Consequences:**
- No CORS configuration is needed for the web app (CORS stays conditional, D-018).
- The session cookie (D-020) is scoped to the Next.js origin.
- The committed OpenAPI schema (D-018) can be used to generate a typed API client.
- Native clients (the Android tablet, the owner mobile app) call the Django API directly with a Bearer token.
- The rendering mode and UI libraries are not decided yet. (Later decided in D-023.)

---

## D-020: API authentication: server-side sessions on `auth_sessions`
**Status:** Accepted

**Context:** The API needs authentication that carries the working context (shop, branch, register), can be revoked immediately, and keeps the tenant decision on the server (D-004). Access must also work for a web app now and native clients later.

**Decision:** Opaque session tokens backed by the `auth_sessions` table. Not JWT.

- **Login:** phone or email plus password creates an `auth_sessions` row. The token is a long random string. Only its SHA-256 hash is stored (`token_hash`). A fast hash is acceptable because the token is random and long.
- **Context:** a new session has no shop context. It can only list the user's memberships and select a context. Selecting shop, branch and register sets `membership_id`, `branch_id` and `register_id` on the session and rotates the token. PIN login on a registered terminal sets the context immediately.
- **Every request:** a custom DRF authentication class reads the token (cookie or `Authorization: Bearer`), hashes it and looks up the session. It rejects the request if the session is revoked or expired, or if the user, membership or shop is not active. It then sets the shop context for row-level security (D-004).
- **Revocation:** set `revoked_at`. Removing a membership, suspending a shop or disabling a user must make their sessions fail on the next request. "Log out everywhere" revokes all of a user's sessions.
- **Web transport:** an httpOnly, Secure, SameSite cookie, set through the Next.js proxy (D-019). Never localStorage. CSRF protection is required for unsafe methods because cookies are sent automatically.
- **Native transport:** the same token as a Bearer header.
- **Login protection:** failed-attempt lockout (D-013) plus DRF throttling on login and PIN endpoints.
- `auth_sessions` is a global table without shop-based row-level security, because the lookup happens before the shop is known.

**Alternatives considered:**
- *JWT:* the context would live in the token and go stale, and immediate revocation needs a blocklist, which is a session table by another name. Reconsider JWT only for third-party integrations, which would use separate API keys (not designed yet).
- *Django's built-in sessions or DRF's token authentication:* neither carries the membership, branch and register context, lists a user's sessions, or supports native Bearer clients without extra work.

**Consequences:**
- One indexed database lookup per request. Do not cache sessions at first, because caching delays revocation.
- Schema change: `refresh_token_hash` is renamed `token_hash`, `last_seen_at`, `ip_address` and `user_agent` are added, and `membership_id`, `branch_id` and `register_id` become nullable until the context is chosen (see `ER-DIAGRAM.md` and `DATA-DICTIONARY.md`).
- Session lifetime and idle-timeout values are settings, not yet chosen (values chosen in D-043). The screen lock after inactivity (requirements 3.4) is a client-side lock and does not by itself end the session.

---

## D-021: Launch scope covers all shop types
**Status:** Accepted

**Context:** No first customer or shop type has been chosen. The aim is a production-ready product that can be taken to any shop, so it must support every shop type before going to market.

**Decision:** Launch (v1.0) requires Phases 1 and 2 complete for four presets: generic, grocery, pharmacy and clothing. Phases in the requirements are development stages, not launch stages. Phase 3 is post-launch unless the project owner moves items into launch. The design never targets a single shop type.

**Consequences:**
- Variants, batch and expiry, weight-based items, unit conversion, combos, returns, purchasing, customers and credit, promotions, VAT report, expenses and in-app alerts are all launch scope.
- Build order inside launch: foundation (tenancy, auth, catalog core), then the generic preset as the reference, then enable and test each module per preset. Shop types stay configuration (D-007).
- Each preset has an end-to-end acceptance scenario (requirements, section 9).
- Launch-risk item to validate with real shops: fiscal device support (EFD/SDC) may turn out to be launch-blocking. Offline selling is out of scope (D-028).

---

## D-022: Repository, modules, tracking and deployment
**Status:** Accepted (task tracking superseded by D-029; layering changed by D-034)

**Context:** A four-person team (two backend, two frontend) needs a shared structure so Claude Code sessions and people do not collide. The hackathon repository (a monorepo with `docs/PLAN.md`, `docs/tasks/<NAME>.md`, one Claude conversation per task) is the model, adapted for a production team.

**Decision:**

| Area | Decision |
|---|---|
| Repository | **Monorepo:** `backend/`, `frontend/`, `contracts/`, `infra/`, `loadtest/`, `scripts/`, `docs/`, `.claude/`, `.github/workflows/`, `Makefile`, `.env.example`, `CLAUDE.md` |
| Frontend | **Independent application** (`frontend/`, Next.js): its own dependencies, build, tests and deployment |
| Backend | **Independent application** (`backend/`, Django): its own dependencies, build, tests and deployment |
| Database | **Centralized migrations and schema.** All migrations live in the backend's app `migrations/` folders, with RLS policies and raw-SQL constraints in the same files. Nothing else changes the schema. One shared schema (D-003). |
| Shared code | **Shared contracts and types.** `contracts/` holds the OpenAPI `schema.yml` (generated by the backend and committed) and the TypeScript types generated from it. The frontend imports from it; the backend never imports frontend code. |
| Module structure | **Domain-based modular architecture:** one backend app per domain (D-002) plus a read-only `reports` app (no tables, reads other apps only through their `selectors.py`; shifts stay in `accounts`). In the frontend, feature folders under the `(terminal)` and `(admin)` route groups and a shared UI package. |
| Module ownership | **One designated maintainer per module** (table in `ARCHITECTURE.md`). Anyone may change a module through a pull request; its maintainer reviews it. *(Changed by D-069: only the maintainer changes a module.)* |
| Task tracking | *(Superseded by D-029: checkboxes in the task files.)* **GitHub Issues and a GitHub Project:** one issue per task ID, GitHub milestones M0 to M14, lane labels. The task files in `docs/tasks/` keep the specification (steps, dependencies, done-when) and a short Log of notes for the next task. They no longer hold checkboxes. |
| Branching | **Feature branches off `main`:** one short branch per task. |
| Integration | **Pull requests** with review. Nothing is pushed to `main` directly. |
| Quality checks | **Automated CI/CD:** CI on every pull request (tests, RLS coverage, import boundaries, contract up to date, lint) and automated CD from `main`. |
| Deployment | **Frontend and backend are deployed independently.** |

**Task workflow:** one task is one Claude Code session. The member types `I am <LANE>. Do <TASK-ID>.`, takes the task's GitHub issue, works on a short branch, and opens a pull request that closes the issue. *(Issues superseded by D-029: the task's status box is set to `[~]` on start and `[x]` in its pull request.)* Task IDs are `B1-nn`, `B2-nn`, `F1-nn`, `F2-nn`, where `nn` is the milestone number.

**Consequences:**
- `CLAUDE.md` and `docs/SETUP.md` describe the loop. *(Superseded by D-029: B1-00 creates no issues or Project.)*
- Because the two applications deploy at different times, every API change must be backward compatible (new optional fields or new endpoints) or use a new path version. For an additive change, deploy the backend first, then the frontend (see `CONTRACTS.md`).
- CI uses path filters so a frontend-only change does not rebuild the backend, and the reverse.
- Claude Code does not see GitHub issue status unless the `gh` CLI is used. *(No longer relevant after D-029.)* The task ID in the prompt and the task file are what tell it what to do.
- The load-test tool (k6 is a candidate) and the hosting setup are still open (k6 chosen in D-055; hosting chosen in D-056).

---

## D-023: Next.js rendering and UI library: shadcn/ui (gate G1)
**Status:** Accepted

**Decision:** The cashier terminal (`/pos/**`) is rendered on the client: it is interactive and keyboard-driven, and server rendering adds nothing to the sale screen. Admin and platform pages (`/admin/**`, `/platform/**`) may use server rendering where it helps (first load of lists and settings) and are otherwise client-rendered. All API calls go through the Next.js proxy (D-019). The UI library is **shadcn/ui**, with Tailwind CSS: the components are copied into the repository and owned by the team. Its default sizes are compact and desktop-oriented, so task F2-00 defines touch-sized variants (buttons, inputs, the PIN keypad) in the design tokens and chooses the Bangla font.

**Consequences:** F1-00 and F2-00 can start. FE1 and FE2 share one component set, owned by FE2 (one lane since D-057). Terminal screens use the touch-sized variants.

---

## D-024: Identity rules and session lifetimes (gate G2)
**Status:** Accepted

**Decision:**
- One shop is one legal entity with one BIN. There is no organization layer above shops for now.
- The PIN is per shop membership (D-005).
- Customers belong to one shop and are never shared between an owner's shops.
- Session lifetime (D-020): an absolute lifetime of about one working day for terminals, and a longer one for the owner mobile app. A client-side lock after a few idle minutes locks the screen but does not end the session. The exact values are configuration: server settings per client type (set in B1-01) and the shop setting `idle_lock_minutes`.

**Consequences:** No `organizations` table. An owner with several shops under one company gets VAT reports per shop. The screen lock needs the PIN (`auth.verify_pin`).

---

## D-025: Branch scope, branch pricing and negative stock (gate G3)
**Status:** Accepted

**Decision:**
- **In launch:** branches and registers, per-branch stock, per-branch price overrides (not full price lists), restricting a member to chosen branches (FR-T-05), and per-branch reports through the branch filter (FR-B-01, FR-B-02 and the per-branch part of FR-B-03).
- **After launch:** stock transfers between branches (FR-I-06, page PG-31, `transfers.*` operations), the combined view across an owner's shops (FR-T-08 and the cross-shop part of FR-B-03), and branch overrides of settings other than the receipt template (FR-ST-06).
- **Negative stock:** the shop default is `warn_allow` (warn, then allow). The product flag `allow_negative_stock` allows it regardless of the shop policy. The pharmacy preset sets the shop policy to `block`.
- **Shift rosters** are not needed; actual shifts are enough.

**Consequences:** The transfer tables stay in the data model, but their endpoints and pages are built after launch. Requirement phases in `REQUIREMENTS.md` change: FR-T-05, FR-B-01 and FR-B-02 move to Phase 2 (launch).

---

## D-026: Bill numbers and VAT rounding (gate G4)
**Status:** Accepted

**Decision:**
- **Bill number format:** a prefix built from the branch and register codes, then a continuous number per register that never resets, for example `<branch code>-<register code>-<number>`. Sequences live in `number_sequences`.
- **VAT rounding method:** round half up to a whole taka. If the fraction is below 0.5 the amount is rounded down (floor), otherwise up (ceiling). The bill's VAT total is therefore a whole taka, stored as a number ending in `.00`.
- **VAT rounding scope:** once per bill. Each line's VAT keeps two decimals; the VAT of all lines is added, and that total is rounded with the rule above. There is no per-shop setting for this now; a per-line option can be added later if a shop needs it.

**Consequences:** B1-05 builds one shared rounding function. Returns and voids reverse the VAT amounts recorded on the original sale and are never re-rounded (D-010). B1-05 also writes worked examples for VAT-inclusive and VAT-exclusive prices (where the rounding difference lands). It is still worth checking the rule against the NBR VAT form with an accountant before launch; changing it later is a code change, not a data change. Gate G4 is fully answered.

---

## D-027: Delivery format and receipt printing (gate G5)
**Status:** Accepted (validate on a real printer first)

**Decision:** The same Next.js app is delivered as an **installable web app** on Windows desktop and Android tablet. Receipts, cash drawer opening and paper cut use raw printer commands through a **small local print service**, or WebUSB where the browser supports it. Plain browser printing is only a fallback, because it cannot reliably open a drawer or cut paper. Before building, task F1-06 runs a short test on the real printer (print, cut, drawer). If the test fails, this decision is revisited.

**Consequences:** `HARDWARE.md` (written in F1-14, D-065) records the printer model and the test result. The local print service is a small extra deliverable owned by FE1 with BE1 support (Ariful with Ragib's support since D-057). The receipt endpoint already returns structured data, so no backend change is needed.

---

## D-028: Out of scope for now: offline selling, restaurant mode, shift rosters
**Status:** Accepted

**Decision:**
- **Offline selling and sync** are out of scope **completely** until after launch: no preparation work, no offline acceptance tests, and no launch-risk check about it. Selling needs an internet connection. If the connection drops, the bill in progress is kept in the browser and the cashier sees a clear message (NFR-04). Idempotent submissions stay, for retry safety only.
- **Restaurant mode** is not in scope.
- **Shift rosters** are not needed.

**Consequences:** Shops with unreliable internet are outside the launch audience. Revisit after launch if there is demand. Fiscal device support (EFD/SDC) is a separate question that stays in gate G6 (answered in D-041).

---

## D-029: Task progress is tracked with checkboxes in the task files
**Status:** Superseded by D-074 (task status in GitHub Issues). Originally supersedes the "Task tracking" row of D-022 and the GitHub Issues and Project setup.

**Context:** The team wants progress visible in the repository itself, next to the task specification, instead of in GitHub Issues.

**Decision:**
- Each task heading in `docs/tasks/<LANE>.md` ends with a status box: `[ ]` todo, `[~]` in progress, `[x]` done (merged to `main`).
- **Start:** before writing code, the member changes the task's box from `[ ]` to `[~]`, commits only that change (`B1-05: start`) and pushes it **directly to `main`**. This status-only commit is the one exception to "nothing is pushed to `main` directly". Then they create the task branch.
- **Finish:** the task's pull request changes the box from `[~]` to `[x]` and adds the Log line. The task is done when that pull request is merged.
- A commit pushed directly to `main` may change only status boxes. Anything else goes through a pull request.
- If a push of the `[~]` mark is rejected because someone else pushed first, pull, check the task is still `[ ]`, and push again. A task already marked `[~]` belongs to whoever marked it.
- Blocked tasks stay `[~]` with a Log line explaining the block.
- A milestone is done when all four of its tasks are `[x]` on `main`.
- GitHub Issues, the GitHub Project and GitHub milestones are not used for task tracking.

**Consequences:** `main` must allow direct pushes from team members (or a bypass rule for status-only commits) while still requiring pull requests in practice. Claude Code can read task status from the files without the `gh` CLI. B1-00 no longer creates issues or a Project.

---

## D-030: Testing: unit and integration tests
**Status:** Accepted. Extends the testing row of D-018.

**Decision:**
- **Backend** (Django's built-in test runner, no pytest):
  - **Unit tests** in `backend/apps/<app>/tests/unit/`: services, selectors and pure functions (VAT rounding, price resolution, promotion engine, expected-cash calculation) without HTTP. Pure functions use `SimpleTestCase`; code that needs the database uses `TestCase`.
  - **Integration tests** in `backend/apps/<app>/tests/integration/`: API endpoints through DRF's `APIClient` against real PostgreSQL, connected as the limited app role so RLS applies. They cover permissions, the error envelope, cross-shop isolation (every tenant table) and ledger consistency. Concurrency tests (two sales of the last unit, coupon limits, number sequences) use `TransactionTestCase` with threads.
  - Tests are tagged (`@tag("unit")`, `@tag("integration")`) so each kind runs on its own.
- **Frontend:**
  - **Unit tests** with Vitest and React Testing Library: components, hooks, formatting (money strings, Bangla digits), draft-bill storage.
  - **Integration tests** with Playwright: pages run against the mock API server generated from `contracts/schema.yml`, covering the flows in `PAGES.md`.
- **End-to-end acceptance** (B1-13, M13): the preset scenarios run against the real backend and frontend.
- `make test` runs everything; `make test-unit` and `make test-integration` run one kind. CI runs both on every pull request.
- Every task ships unit tests for its logic and integration tests for its endpoints or pages.

---

## D-031: Lookups before a shop context, and platform access, under RLS
**Status:** Accepted

**Context:** Forced RLS hides every shop row while `app.shop_ids` is unset. Some requests must read shop rows before the shop is known: login lists the user's memberships, the terminal finds its register by device token, the PIN screen lists the branch's staff, PIN login checks a membership. Platform-admin operations work across shops.

**Decision:**
- **Pre-context lookups** go through a small set of `SECURITY DEFINER` SQL functions created in `accounts` migrations, owned by a separate `pos_auth` role (not the app role, not superuser) that has `BYPASSRLS` and `SELECT` only on the tables they read. Each function returns only the minimum columns: `auth_user_memberships(user_id)`, `auth_register_by_device(token_hash)`, `auth_terminal_staff(register_id)`, `auth_pin_membership(register_id, user_id)`. The app role may `EXECUTE` them and has no other way around RLS.
- **Policy form** on every tenant table: `shop_id = ANY (coalesce(nullif(current_setting('app.shop_ids', true), ''), '{}')::uuid[])`. An unset setting means no rows, never an error.
- **Platform admins:** after checking `users.is_platform_admin`, a platform operation sets `app.shop_ids` to the one shop it works on (or the new shop's ID when creating one) inside its transaction, and writes an audit log row. `platform.shops.list` reads only the global `shops` table.
- **Platform-level audit rows** (`audit_logs.shop_id` is null, for example a preset change) are visible only when `app.is_platform_admin` is `on` for the transaction: the `audit_logs` policy adds `OR (shop_id IS NULL AND current_setting('app.is_platform_admin', true) = 'on')`.

**Consequences:** B1-00 creates the `pos_auth` role and the policy helper; B1-01 writes the functions and integration tests proving the app role cannot read another shop's rows through them.

---

## D-032: Idempotency key on every stock or money document
**Status:** Accepted. Extends D-011.

**Decision:** Every operation that creates a stock or money document takes a client-made `client_request_id`, stored on that document with `UNIQUE (shop_id, client_request_id)`: `sales`, `shifts`, `sale_returns`, `goods_receipts`, `due_collections`, `supplier_payments` and `stock_adjustments` (opening stock is posted as a `stock_adjustments` row with `adjustment_type = opening`). Repeating the key returns the original result with HTTP 200. `sales.complete` needs no key: it locks the held sale row and, if the sale is already completed, returns it unchanged.

---

## D-033: Register device token stored hashed; register code
**Status:** Accepted

**Decision:** The device code shown once when a register is created or rotated is a secret, like a session token. Only its SHA-256 hash is stored (`registers.device_token_hash`, unique). Registers get a `code`, unique within the branch, used in bill numbers (`<branch code>-<register code>-<number>`, D-026).

---

## D-034: Module layering and table ownership
**Status:** Accepted. Changes the layering in `ARCHITECTURE.md` (D-022).

**Context:** `accounts` and `audit` were both layer 0, so `accounts` could not write audit logs. Price resolution needs customer-group prices, which lived in `customers`, a layer above `catalog`, and arrived only in M8.

**Decision:**
- Layers: 0 `audit` (a sink that depends on nothing), 1 `accounts`, 2 `catalog`, 3 `inventory`, `customers`, `promotions`, 4 `sales`, `purchasing`, 5 `reports`. An app calls only apps in lower layers; any app may call `audit.services`.
- `approvals` moves from `audit` to `accounts` (it checks manager PINs on memberships).
- `customer_groups` and `group_prices` move from `customers` to `catalog`; they are pricing data. The price service in `catalog` takes a `customer_group_id`; `sales` looks up the customer's group through `customers.selectors` and passes it in. The tables are created in M2; their screens and endpoints come in M8.
- New table `background_jobs` in `accounts` (D-035). Total: 73 tables.

---

## D-035: Background jobs before and after Celery
**Status:** Accepted

**Decision:**
- Until Celery arrives (M12), nothing runs in the background. `products.import` with `mode=apply` runs inside the request and returns the result directly, for files up to 5,000 rows. Larger files are split, or loaded with the data import tool of B2-14.
- In M12, B1-12 adds Celery, Redis and the shop-scoped `background_jobs` table (type, status, progress, result file, errors, requested by). `jobs.get` reads it. `shop.export` (M14) and imports above the limit use it.

---

## D-036: File storage for images, logos and exports
**Status:** Accepted

**Decision:** Files are stored through Django's storage API: the local file system in development, S3-compatible object storage in staging and production (Cloudflare R2, D-056) (the provider is chosen with hosting in M14). Tables store the storage path (`products.image_path`, `receipt_templates.logo_path`, `background_jobs.result_path`), never a public URL; paths start with the shop ID. The API returns short-lived signed URLs. Uploads accept PNG or JPEG up to 2 MB. B2-02 sets up storage for product images.

---

## D-037: No rounding settings; only the VAT rounding of D-026
**Status:** Accepted

**Decision:** The only rounding is the per-bill VAT rounding of D-026. There is no rounding setting and no rounding of the grand total, so `sales.rounding_adjustment` and the `rounding` setting are removed. The bill number format is fixed by D-026 and is not a setting either. FR-ST-02 is limited to VAT rates and currency.

---

## D-038: Drawer cash, expected cash and the Z-report snapshot
**Status:** Accepted

**Decision:**
- Expected cash at shift close = opening cash + cash payments in − cash refunds out + cash due collections + cash movements in − cash movements out − expenses paid from the drawer − supplier payments paid from the drawer. Only rows with that `shift_id` count.
- A drawer expense is recorded only in `expenses` (with `shift_id`), never also as a cash movement. `cash_movements` is for other cash in or out (float top-up, owner withdrawal).
- `supplier_payments` gets a nullable `shift_id`; a cash payment from the drawer sets it.
- The Z-report stays a frozen JSONB snapshot in `z_reports.summary` with these keys: `opening_cash`, `sales_count`, `sales_total`, `by_payment_method`, `returns_total`, `voids_count`, `voids_total`, `cash_in`, `cash_out`, `drawer_expenses`, `drawer_supplier_payments`, `due_collections`, `tax_total`, `expected_cash`, `counted_cash`, `cash_difference`.

---

## D-039: Ledger references and unit snapshots
**Status:** Accepted

**Decision:**
- `customer_ledger` gets `balance_type` (`due` or `store_credit`); `balance_after` is the balance of that type. It also gets `sale_return_id`.
- `supplier_ledger` gets `purchase_return_id`. `loyalty_transactions` and `gift_card_transactions` get `sale_return_id`; `gift_card_transactions` gets `balance_after`.
- `sale_items` snapshots `unit_factor` (base units per unit sold) and `base_quantity`, so returns and stock use the factor that applied at the time of sale.

---

## D-040: Receipts print in English text first; Bangla receipts later
**Status:** Accepted. Narrows FR-S-10 and the receipt part of D-027.

**Context:** Common thermal printers have no Bangla font, so Bangla receipts would have to be printed as images. The team wants to start with the simplest path that works on any receipt printer.

**Decision:**
- For launch, receipts, refund slips, Z-reports and purchase orders print in **English as plain printer text** (ESC/POS commands) on 58 mm and 80 mm thermal printers, through the local print service or WebUSB (D-027). Paper cut and drawer kick use printer commands too.
- Receipts use the English fields (`name`, `name_snapshot`). Bangla fields (`name_bn`) are still stored, searched and shown in the interface; only printing is English.
- `receipt_templates.language` and the `lang` query on print endpoints accept only `en` for now. `bn` and `both` are reserved for when Bangla printing (as images) is added after launch.
- The QR code uses the printer's own QR command. The logo prints as a small image only if the printer test shows it works; otherwise it is left off.
- The printer test at the start of F1-06 checks English text, QR, logo, cut and drawer on both paper widths. *(Moved to final testing in M14 by D-059.)*

**Consequences:** FR-S-10 (Bangla receipts) moves to after launch. The interface stays fully bilingual (FR-ST-03, NFR-09). The M6 exit criterion and the MVP acceptance criterion about Bangla receipts change to English receipts.

---

## D-041: Fiscal device support is not required for launch (gate G6)
**Status:** Accepted. Answers gate G6.

**Decision:** Launch does not include EFD/SDC fiscal device support. The system still follows the NBR VAT rules for calculation and the VAT report (NFR-12). No device code or columns are built now. If a target shop needs a fiscal device, it is designed then as a hook after the sale is committed, with fiscal fields added to `sales`, and a device failure must never block a sale.

**Consequences:** M14 no longer waits for G6. Launch is aimed at shops that do not need a fiscal device; a VAT consultant should confirm which shops these are before sales start.

---

## D-042: Card and MFS payment confirmation and failed payments
**Status:** Accepted. Settles resilience matrix row 8 and the open contract question on payment states.

**Decision:**
- **At the counter there is no pending state.** For a card or MFS payment the cashier checks the card slip or the MFS confirmation, enters the transaction ID and confirms. The payment is saved with `verification_status = verified`. If the cashier cannot confirm, they remove that payment line and the customer pays another way. Cash, credit, gift card, loyalty and store-credit payments use `none`.
- `pending` is reserved for when MFS or card APIs are integrated later. A shift cannot close while any of its payments is `pending` (`PAYMENT_PENDING`).
- **A payment found bad after the sale** (for example a fake MFS message) is marked `failed` by a manager with approval (`payment_failed`) and a reason. The sale stays unchanged. If a customer is attached, the amount is added to their due (`customer_ledger`, `entry_type = failed_payment`). Otherwise it is a loss on that shift. Either way it shows on the Z-report (`failed_payments`, added to the keys of D-038) and in profit and loss.

---

## D-043: Session lifetimes and lockout values
**Status:** Accepted. Fills in the values left open by D-020 and D-024.

**Decision:** Default values, kept as server settings so they can be tuned:

| Client (`auth_sessions.client_type`) | Absolute lifetime | Server-side idle expiry | Screen lock |
|---|---|---|---|
| `terminal` (session with a register) | 12 hours | none (the screen lock covers it) | 5 minutes (`idle_lock_minutes`, shop setting) |
| `web` (admin web) | 12 hours | 2 hours | none |
| `platform` (platform admin) | 8 hours | 30 minutes | none |
| `mobile` (owner app, Phase 3) | 30 days | 7 days | app PIN or biometric |

- Idle expiry compares `auth_sessions.last_seen_at` with the limit. Tokens rotate when the context is chosen; mobile tokens also rotate once a day.
- **Password lockout:** after 5 wrong passwords the account is locked for 15 minutes; each further lockout in a row doubles the time (up to 24 hours). A successful login resets it. Platform admins can unlock an account.
- **PIN lockout:** after 5 wrong PINs the membership's PIN is locked for 5 minutes. An owner or manager of that shop can unlock it (`members.unlock_pin`).

---

## D-044: Software versions
**Status:** Accepted

**Decision:** Python 3.14 (managed with uv; gives `uuid.uuid7`), Django 5.2 LTS, Django REST Framework, psycopg 3, PostgreSQL 17 (needed for `NULLS NOT DISTINCT`, available from 15), Node.js 24 LTS with pnpm, and the stable Next.js release current at M0. Versions are pinned in `backend/` and `frontend/` lock files and in `infra/` images, and are upgraded only by a pull request that runs the full test suite.

---

## D-045: API transport: CSRF, cookies, pagination, mock tooling
**Status:** Accepted. Answers the open questions in `CONTRACTS.md`.

**Decision:**
- **CSRF:** Django's CSRF protection with the `X-CSRFToken` header and the `csrftoken` cookie, on unsafe methods of cookie-authenticated requests. Bearer requests (native clients) are exempt.
- **Session cookie:** `__Host-pos_session`, httpOnly, Secure, SameSite=Lax, path `/`, set through the Next.js proxy.
- **Pagination:** cursor pagination (`limit`, `cursor`) for sales, returns, payments, ledgers, stock movements, audit logs, notifications, products, variants, customers, suppliers and purchase documents. Page numbers (`page`, `page_size`) only for small master data: categories, brands, units, tax rates, attribute definitions, roles, permissions, payment methods, branches, registers, expense categories, adjustment reasons, customer groups.
- **Mock and types:** TypeScript types are generated with `openapi-typescript` into `contracts/`. The mock server is Prism, run from `contracts/schema.yml`; frontend integration tests (Playwright) run against it.

---

## D-046: Generated barcodes and weighing-scale barcodes
**Status:** Accepted

**Decision:**
- **Generated barcodes** (`barcodes.generate`) are EAN-13 in-store codes with prefix `20`, a running number per shop and a check digit, unique within the shop.
- **Weighing-scale barcodes:** a shop can configure one scale format in `shops.settings.scale_barcode`: `prefix` (default `21`, must differ from `20`), `item_digits` (default 5), `value_type` (`weight` in grams or `price` in poisha), `value_digits` (default 5), plus the EAN-13 check digit. The item code matches the variant's `scale_plu`. A scan of such a code adds the variant with the encoded weight, or with the quantity that gives the encoded price.
- Scale barcodes work only for weighted items (`is_weighted`) and only when the shop sets a format.

**Consequences:** `product_variants` gets `scale_plu` (unique within the shop, nullable). `variants.lookup` returns the decoded quantity for a scale barcode.

---

## D-047: VAT base: discounts and service charge
**Status:** Accepted. Confirm with an accountant together with the D-026 check.

**Decision:**
- Discounts (promotions, coupons and manual discounts) reduce the amount VAT is charged on. For VAT-exclusive prices, line VAT = (line amount after discounts) × rate. For VAT-inclusive prices, the VAT is extracted from the discounted line amount. A bill-level discount is spread over the lines in proportion to their amounts before VAT is worked out.
- Service charge is off by default (`service_charge_percent = 0`). When a shop turns it on, it is charged on the bill after discounts and before VAT, and it is VAT-able at the shop's default tax rate. Its VAT is added to the lines' VAT before the single per-bill rounding (D-026).

---

## D-048: Average cost when stock is negative
**Status:** Accepted

**Decision:** A sale that takes stock below zero uses the last known `avg_cost` of that stock row (or the variant's `cost_price` if there is none) for its cost snapshot and stock movement. When stock is received while the quantity is zero or negative, the new average cost is the cost of that receipt; the weighted average resumes once the quantity is positive.

---

## D-049: Bill numbers have no gaps
**Status:** Accepted

**Decision:** Bill numbers (and return, purchase, receipt and adjustment numbers) are taken from `number_sequences` inside the same transaction as the document, with the sequence row locked (`select_for_update`). If the transaction fails, the number is not used, so the numbers per register have no gaps. Held bills get their bill number only when they are completed. This replaces the "gap-tolerant" wording in the data model.

---

## D-050: Loyalty points rules
**Status:** Accepted

**Decision:**
- Earn rule in `shops.settings.loyalty_rule`: `points_per_amount` (default 1 point per 100 taka) on the amount paid by methods other than points, gift card and store credit, after discounts; points are whole numbers rounded down.
- Value: `point_value` (default 1 point = 1 taka) when redeemed as a payment.
- Points never expire at launch (`expire` entries are reserved).
- A return reverses the points earned on the returned lines and gives back points used, in proportion to the refund.

---

## D-051: Refunds of card and MFS sales
**Status:** Accepted

**Decision:** Without card or MFS integration the system cannot reverse those payments, so at launch every refund is paid as cash or store credit, whatever the original method. The refund slip names the original method. Refunds back to card or MFS come with their integrations.

---

## D-052: Order of discounts on a bill
**Status:** Accepted

**Decision:** Discounts apply in this order: (1) automatic promotions, in `priority` order, a non-stackable one stopping the chain; (2) the coupon; (3) the cashier's manual line discounts, then the manual bill discount. The role's discount limit (`max_discount_percent`) is checked on the manual discounts against the amount left after steps 1 and 2. Customer-group prices are part of the price, before step 1 (D-008).

---

## D-053: Backups and recovery targets
**Status:** Accepted

**Decision:** Recovery point objective 15 minutes, recovery time objective 4 hours. PostgreSQL runs with continuous WAL archiving plus a daily base backup, kept 30 days (NFR-07), so the database can be restored to any point in that window. Backups are stored outside the database host and encrypted. A restore drill runs monthly from M14 and before launch, and its result goes in `docs/results/`.

---

## D-054: Data retention and customer deletion
**Status:** Accepted. Confirm the record-keeping period with an accountant.

**Decision:**
- Sales, returns, payments, ledgers, purchase documents and audit logs are kept at least 6 years. Nothing is deleted automatically at launch.
- Expired or revoked `auth_sessions` rows are deleted 90 days after they end, by a background job (from M12).
- **Customer deletion** anonymizes: the customer's name becomes "Deleted customer", phone, email, address and birthday are cleared, and status becomes `deleted`. Sales and ledgers stay. A customer with a non-zero due or store credit cannot be deleted. `customers.phone` may be empty only for deleted customers.
- Monitoring and error reports (D-055) must not contain customer phone numbers, passwords, PINs or tokens.

---

## D-055: Hosting timing, monitoring and load testing; phase assignments confirmed
**Status:** Accepted

**Decision:**
- The hosting provider is chosen **before M5** (new gate G7), because file storage, backups and staging depend on it.
- Monitoring: Sentry for backend and frontend errors (with personal data scrubbed), structured JSON logs collected centrally, host metrics, and an uptime check on `health.ready`.
- Load tests use k6 (`loadtest/`).
- The phase assignments in `REQUIREMENTS.md` section 5 are confirmed as written; launch is Phases 1 and 2 (D-021).
- Still for the project owner, not a design decision: the team members for the four lanes and one real shop per preset for user acceptance (TM-03). *(Answered by D-057 and D-058.)*

---

## D-056: Hosting: Vercel for the frontend, a cloud VM behind Cloudflare Tunnel for the backend (gate G7)
**Status:** Accepted. Answers gate G7. The backend part (VM, Cloudflare Tunnel, WAF, deploy over SSH, WAL backups) is superseded by D-076; the Vercel frontend, the proxy secret and R2 for files stay.

**Decision:**
- **Frontend:** the Next.js app is deployed on **Vercel**. Pull requests get Vercel preview deployments that call the staging API; `main` deploys to production.
- **Backend:** Django (Gunicorn), Celery and Redis (from M12) and PostgreSQL 17 run with Docker Compose on **one cloud VM** per environment (staging and production). The VM has **no open inbound ports**: `cloudflared` (Cloudflare Tunnel) publishes the API on an HTTPS hostname such as `api.<domain>`.
- **Proxy path:** browser → Vercel (Next.js) → Cloudflare → tunnel → Django. The browser still talks only to the Vercel origin, so the session cookie and CSRF rules stay as in D-020 and D-045. Native clients call the API hostname directly with a Bearer token.
- **Backend protection:** requests from the Next.js proxy carry a shared secret header (`X-Proxy-Secret`, from Vercel environment variables). Direct API calls without it are accepted only with a Bearer token. Cloudflare WAF and rate limiting sit in front of the tunnel.
- **Client IP:** the proxy forwards the browser's IP in `X-Forwarded-For`; Django trusts it only from requests that carry the proxy secret, and otherwise uses `CF-Connecting-IP`. This IP is used for throttling, `auth_sessions.ip_address` and audit logs.
- **Size limits:** uploads go through the proxy and stay under Vercel's request size limit (uploads are at most 2 MB, D-036; product import files are at most 5,000 rows, D-035). Large downloads (exports) use signed URLs straight from object storage, not the proxy.
- **Object storage and backups:** **Cloudflare R2** (S3-compatible) holds files (D-036) and the encrypted database backups and WAL archive (D-053), off the VM.
- **Deploys:** GitHub Actions builds the backend image, pushes it to GitHub Container Registry and deploys over SSH through Cloudflare Access. Migrations run first as the migration role; the app is then restarted gracefully (two app containers replaced one at a time) so sales do not stop (NFR-13).
- **Restore:** if the VM is lost, a new VM is built from the same Compose files and restored from R2 within the 4-hour target (D-053).

**Consequences:** One VM is a single point of failure; the 99.5% uptime target (NFR-04) relies on fast rebuild and restore, rehearsed in the restore drill. Revisit (managed PostgreSQL, a second VM) if load or uptime needs it.

---

## D-057: Team: three members, one frontend lane
**Status:** Accepted. Changes the team part of D-022.

**Decision:**

| Lane | Member | Task IDs | Task file |
|---|---|---|---|
| BE1 · Core and transactions | Ragib | B1-00 to B1-14 | `docs/tasks/BE1.md` |
| BE2 · Catalog, stock and back office | Rashed | B2-00 to B2-14 | `docs/tasks/BE2.md` |
| FE · Frontend (terminal and admin) | Ariful | F1-00 to F1-14 and F2-00 to F2-14 | `docs/tasks/FE.md` |

- The former FE1 and FE2 lanes are merged into one lane, FE. Task IDs keep their numbers (`F1-nn` terminal, `F2-nn` admin) because codes are stable.
- Ariful maintains all of `frontend/` (terminal screens, admin screens, shared UI) and the local print service. Ragib supports hardware work.
- Start a task with `I am <member or lane>. Do <TASK-ID>.`, for example `I am Ariful. Do F1-05.`
- Reviews: Ragib and Rashed review each other's migrations and RLS. Frontend pull requests are reviewed by Ragib or Rashed (whoever owns the endpoints involved). Every pull request still needs one review.
- Inside a milestone, Ariful does the F2 task (admin, which also builds shared components) before the F1 task where the F1 task uses them, and otherwise follows the critical path.

**Consequences:** The frontend lane has twice the tasks of each backend lane and is likely the critical path. Backend members build contract-first and help with frontend tests when they are ahead.

---

## D-058: Demo shops for every preset; only real shops in production
**Status:** Accepted

**Decision:**
- `make seed` (a management command) creates **demo shops for every preset**: at least two per preset (generic, grocery, pharmacy, clothing), with random but realistic names in English and Bangla, branches, registers, staff, products for the preset (variants, weighted items, batches and expiry, combos, unit conversions as the preset needs), opening stock, customers, suppliers and some sales history. Random data uses a fixed seed so runs are repeatable.
- Demo shops are marked `shops.is_demo = true`.
- The seed command refuses to run when the environment is production. It runs in development, CI and staging.
- Acceptance tests (B1-13) and the final testing (M14) run on the demo shops of every preset, in staging.
- **Production holds only real shops** that have agreed to use the system, created by a platform admin. No demo shop is created in production, and real shop data is never copied to development or staging.

**Consequences:** TM-03 becomes acceptance testing on the staging demo shops of every preset; real shops are onboarded in production after launch readiness, one by one.

---

## D-059: Real-printer test moves to final testing
**Status:** Accepted. Changes the timing in D-027 and D-040.

**Decision:** All software work is built first. F1-06 builds receipt printing (English text through printer commands, D-040), the local print service and drawer and cut commands, and checks the output against a printer emulator: the print service can write the printer command bytes to a file and render a preview, and tests compare it with expected output. The test on real printers (58 mm and 80 mm: English text, QR, logo, cut, drawer kick) is done in the final testing in M14 (F1-14), together with scanner and scale checks.

**Consequences:** A problem found on real printers appears late; the risk is kept small by following the ESC/POS command set common to Xprinter, Rongta and Epson models and by keeping printer commands in one module of the print service. If the final test fails, D-027 is revisited then.

---

## D-060: VAT model: regimes, supplementary duty, tax types, buyer BIN, credit notes, Mushak reports
**Status:** Accepted, to be confirmed by an accountant before M2 (gate G8). Extends D-026 and D-047.

**Context:** The first design assumed every shop charges VAT per line and deducts purchase VAT. Bangladesh shops fall under different VAT regimes, some goods carry supplementary duty (SD), and VAT-registered buyers may need a full tax invoice. These need columns from M2 and M5, so they are designed now and confirmed by an accountant before M2.

**Decision:**
- **VAT regime per shop** (`shops.settings.vat_regime`):
  - `standard`: VAT charged per line; purchase VAT is deducted as input credit.
  - `reduced_no_credit`: VAT charged per line at a reduced rate; purchase VAT is recorded but not deducted.
  - `turnover_tax`: no VAT on bills (`tax_total` is 0, the receipt says it is a turnover-tax shop); the report shows turnover and turnover tax at `turnover_tax_percent` (shop setting, default 4, to be confirmed).
  - `exempt`: no VAT on bills and no VAT report beyond sales totals.
  Presets default to `standard`; the platform admin or owner sets the regime when the shop is created.
- **Tax types** on `tax_rates.tax_type`: `standard`, `reduced`, `zero`, `exempt`, so the report can separate zero-rated from exempt sales.
- **Supplementary duty:** `tax_rates.sd_percent` (default 0). Order of calculation per line: amount after discounts → SD = amount × SD rate → VAT = (amount + SD) × VAT rate. For VAT-inclusive prices, VAT is extracted first, then SD. SD keeps two decimals per line and is **not** rounded to a whole taka; only the bill's VAT total is rounded (D-026). Sale lines snapshot `sd_percent` and `sd_amount`; sales store `sd_total`; goods receipts store `sd_total`.
- **MRP goods** are VAT-inclusive lines: the customer pays the MRP and the VAT is extracted from it.
- **Tax invoice (Mushak 6.3):** a sale can carry optional `buyer_name`, `buyer_address` and `buyer_bin`. The receipt always shows the shop's BIN and the Mushak 6.3 fields, and the buyer fields when given.
- **Credit note (Mushak 6.7):** a return of a sale with a `buyer_bin` gets a `credit_note_no` from `number_sequences` (type `credit_note`), printed on the refund slip.
- **VAT report** (`reports.vat`) follows the regime and returns the data for Mushak 9.1 (monthly return) and the sales and purchase registers (Mushak 6.2 and 6.1), exportable to Excel and PDF. For `standard`, net VAT = sales VAT − purchase VAT; for `reduced_no_credit`, net VAT = sales VAT; SD is reported separately.

**Questions for the accountant (gate G8):** which regimes the target shops use and which may deduct input VAT; which goods carry SD and whether VAT is charged on SD; whether per-bill VAT rounding (D-026) and the VAT base rules (D-047) are acceptable; when a retail sale must be a full Mushak 6.3 invoice and a return a 6.7 credit note; what Mushak 9.1, 6.1 and 6.2 need; the record-keeping period (D-054); and which shops would need a fiscal device (D-041).

**Consequences:** If the answers differ, the columns stay and only calculation and report logic change, as long as the answers arrive before M5. A change after M5 is a code change, not a data change.

---

## D-061: VM provider, region and secrets
**Status:** Accepted. Completes D-056. The DigitalOcean VMs are superseded by D-076; Singapore and the secrets rules (nothing committed, yearly rotation) stay, with Render and Vercel environment variables as the source.

**Decision:**
- Backend VMs are **DigitalOcean Droplets in Singapore (SGP1)**: production 4 vCPU and 8 GB RAM, staging 2 vCPU and 4 GB RAM, resized after the M14 load test. Vercel functions are pinned to Singapore (`sin1`) so the proxy and the API are close to each other and to Bangladesh.
- **Secrets:** GitHub Actions secrets are the source. The deploy job writes them to a root-only `.env` on each VM; the frontend's secrets are Vercel environment variables. Nothing secret is committed; `.env.example` lists the names. The proxy secret, R2 keys and database passwords are rotated yearly and whenever a team member leaves.

---

## D-062: Code quality tools and frontend libraries
**Status:** Accepted

**Decision:**
- **Backend:** ruff for linting and formatting; mypy on every app's `services.py` and `selectors.py`.
- **Frontend:** TypeScript in strict mode, ESLint and Prettier; TanStack Query for API calls and caching; next-intl for Bangla and English text and number formats.
- CI fails on any lint, format or type error (`make lint`).

---

## D-063: First platform admin, forced password change and owner password reset
**Status:** Accepted

**Decision:**
- The first platform admin is created with a management command (`create_platform_admin`) run on the VM. There is no API for it.
- `users.must_change_password`: when true, the user may only call `auth.me`, `auth.change_password` and `auth.logout` until they set a new password (`AUTH_PASSWORD_CHANGE_REQUIRED`). It is set by every temporary password.
- **Owner password reset:** with SMS and email deferred, a platform admin checks the person's identity by phone and calls `platform.users.reset_password`, which returns a one-time temporary password and revokes the user's sessions. `members.reset_password` (by a shop owner, for staff) works the same way.

---

## D-064: GitHub rules for status commits
**Status:** Superseded by D-074 (no status commits, so no bypass). Supported D-029.

**Decision:** If the repository's GitHub plan supports rulesets on private repositories, `main` gets a ruleset that requires a pull request with one approval and green CI, with a bypass for the three team members used only for status-box commits. On a plan without rulesets, `main` has no protection, and the rule is kept by agreement: direct pushes to `main` change only status boxes. CI on `main` checks that a direct push touched only `docs/tasks/*.md` status boxes and flags it otherwise.

---

## D-065: Print service, Android printing, labels, scales and customer display
**Status:** Accepted. Completes D-027, D-040 and D-059.

**Decision:**
- **Local print service:** a small Node.js program in `frontend/print-service/`, packaged as a Windows installer. It starts with Windows, listens only on `127.0.0.1`, accepts requests only from the app's origin with a pairing token set up on the device, prints to USB and network printers, and updates itself from GitHub Releases. It is not code-signed at first, so Windows warns once on install.
- **Android tablets** print to network (LAN) receipt printers through the print service on the shop's Windows PC acting as a relay. A shop with only tablets and no PC sells without printed receipts until an Android wrapper app comes after launch. Bluetooth printing comes after launch.
- **Barcode labels** are made as a PDF in the browser and printed on any label or office printer. Native label-printer commands come later.
- **Weighing scales:** launch supports scale-printed barcode labels (D-046) and typing the weight. Reading the weight directly from a connected scale comes later.
- **Customer display:** not in launch.
- `HARDWARE.md` is written in F1-14 with the tested printer, scanner and scale models and the test results.

---

## D-066: Business day and staging data
**Status:** Accepted

**Decision:**
- A business day runs from midnight to midnight in the shop's time zone (default `Asia/Dhaka`), by each sale's `sold_at`. Daily reports and the dashboard use it. Shift reports follow shifts, so a shift that runs past midnight stays one shift.
- Staging is reseeded with demo shops (D-058) after each release and may be reset at any time. It never holds real data.

---

## D-067: Shop billing, terms and privacy, support
**Status:** Accepted. Business choices, recorded so the design follows them.

**Decision:**
- **Billing shops for the service** happens outside the system at launch: invoices are made by hand, and a platform admin suspends a shop that does not pay (`platform.shops.suspend`). Plans and limits may be added later.
- **Terms of service and privacy policy:** a short terms and privacy page, reviewed by a lawyer against Bangladesh's data protection rules before launch. An owner accepts it the first time they open a shop that has not accepted the current version (`shop.accept_terms`); `shops.terms_version`, `terms_accepted_at` and `terms_accepted_by` record it, and the acceptance is written to `audit_logs`. Until then the shop's owners see only the terms page.
- **Support:** one support phone and WhatsApp number, staffed 9:00 to 23:00 Bangladesh time every day by an on-call rota of Ragib, Rashed and Ariful. Production errors in Sentry alert the person on call.

---

## D-068: Remaining small decisions
**Status:** Accepted

**Decision:**
- `app_settings_history` stays; `settings.update` writes it, and `audit_logs` records who changed what.
- No third-party API (API keys for other systems) at launch. The REST API in requirements section 7 serves only this system's own clients.
- At launch, card and MFS payments are entered by hand (D-042); card terminal and MFS API integrations come later.
- The conventions in `CONTRACTS.md` are accepted; changes go through `DECISIONS.md`.

---

## D-069: Lanes and handoff messages
**Status:** Accepted. Changes the module ownership rule of D-022 and D-057.

**Context:** Each member works through Claude Code in their own lane. Letting anyone change any module through a pull request (D-022) meant members' sessions edited each other's code, which made reviews harder and ownership unclear.

**Decision:**
- Each person changes only their own lane: the `Maintains` paths in their task file (`docs/tasks/BE1.md`, `BE2.md`, `FE.md`). Also allowed: regenerating `contracts/schema.yml` for one's own endpoints, one's own task file's status box and Log, `DECISIONS.md`, and the docs of one's own modules.
- A change needed in another lane is not made by the requester. Claude writes a handoff message (format in `CLAUDE.md`, "Lanes and handoffs"); the requester sends it to the maintainer, who pastes it into their own Claude Code session. The maintainer makes the change on a branch with tests and opens a pull request that names the requesting task; the requester reviews it.
- A task waiting on a handoff stays `[~]`, with a Log line if it is blocked.

**Consequences:** Cross-lane work takes one extra round trip between people. Every change is made by its module's maintainer, so ownership is clear. Code from before this decision (the B1-00 skeleton, which created `frontend/` and `contracts/`) is not moved.

---

## D-070: Frontend design system, forms, fonts and language
**Status:** Accepted (task F2-00). Fills in the details D-023 and D-062 left to the frontend lane.

**Decision:**
- **Look:** taken from the team's reference prototype (BikriKhata-ERP): slate surfaces, emerald primary (`#047857`), bordered cards without shadows, a three-zone top bar (brand, one line of navigation, one primary action) with a context toolbar under it. Tokens live in `frontend/src/app/globals.css`; components use the token names, never raw colours.
- **Touch sizes:** terminal controls are at least 48 px (`size="touch"`), PIN keypad keys 64 px.
- **Fonts:** Plus Jakarta Sans (Latin), Noto Sans Bengali (Bangla), JetBrains Mono with tabular digits for money and quantities; self-hosted from `@fontsource` packages, so there is no request to Google and the installable app works without it.
- **Components:** shadcn/ui style components written into `src/components/ui` (Radix primitives through the `radix-ui` package, `class-variance-authority`); native `<select>` for form choices so scanners, tablets and screen readers work without extra code.
- **Forms:** react-hook-form with zod. Money and quantity inputs accept Bangla or ASCII digits and produce decimal strings; the browser never converts them to floats.
- **Language:** next-intl without locale routing. The choice is kept in the `NEXT_LOCALE` cookie (default `bn`); Intl formats numbers with Bangladesh grouping (12,34,567.50) and Bangla or ASCII digits.
- **Mock API and types:** Prism serves `contracts/schema.yml` (`pnpm mock:api`). The TypeScript types are generated from it into `contracts/schema.d.ts` (committed, D-045) by `frontend/scripts/gen-api.mjs` (`pnpm gen:api`); `pnpm lint` fails when they are out of date. The F2-00 stand-in schema was removed in F1-00 once the contract had the operations.

**Consequences:** The reference prototype's offline outbox, browser-side VAT calculation, Bangla ESC/POS receipts and in-memory session token are not taken over (D-028, D-026, D-040, D-020).

---

## D-071: Database roles, the core app and running tests as the app role
**Status:** Accepted. Implements CLAUDE.md rule 3, D-004 and D-031 (B1-00).

**Decision:**
- **Roles** are created outside migrations by `infra/postgres/init-roles.sh` (Docker on first start, CI, and once on each VM): `pos_migrator` owns the database and every table and runs migrations (`CREATEDB` for the test runner); `pos_app` is what Django connects as (no superuser, no owner, no `BYPASSRLS`, no `CREATEDB`); `pos_auth` cannot log in, has `BYPASSRLS` and will own the D-031 lookup functions (the migration role is a member so it can create them).
- **Table rights** come from the first migration (`core.0001`), which grants the app role `SELECT, INSERT, UPDATE, DELETE` on every table the migration role creates, through default privileges. No DDL, no `TRUNCATE`, so the app role cannot switch RLS off. Ledger tables revoke more for themselves later.
- **Two database aliases** on one database: `default` (app role) for all code and tests, `migrator` (migration role) only for `migrate --database=migrator`.
- **Tests run as the app role.** A custom test runner creates and migrates the test database as the migration role, then switches `default` back to the app role. Only in the test database the app role also gets `TRUNCATE`, which `TransactionTestCase` needs. Test DDL (throwaway tables) uses a separate migration-role connection.
- **A `core` app** below `audit` holds shared foundations with no business tables: `BaseModel` and `TenantModel` (UUIDv7 keys, timestamps, `shop`), the tenant context (`set_shop_context`, `shop_context`), the RLS migration helper (`enable_rls`) and coverage check (`tables_missing_rls`), the privileges migration and the health checks. Every app may import it; it imports none of them.
- **No Django admin, Django sessions or messages.** API sessions are our own (D-020), and the admin could not see tenant rows under RLS. DRF has no default authentication class until B1-01, and the default permission is "authenticated", so a view that forgets to choose is closed.

**Consequences:** Plain `manage.py migrate` fails (the app role cannot create tables), which keeps migrations on the migration role. A new environment runs `init-roles.sh` once before the first migration. Every tenant table's migration calls `enable_rls`, and the RLS coverage test fails until it does.

---

## D-072: Staging and the Vercel project come at the end; M0 checks the proxy without `/me`
**Status:** Accepted. Changes when D-056 and D-061 are set up and the M0 exit criteria in `PLAN.md`; the hosting choice itself is unchanged. The `main` ruleset part is brought forward by D-077.

**Decision:**
- **Staging is set up at the end, not in M0.** The staging VM, Cloudflare Tunnel and Access, the `staging` GitHub secrets, the ruleset for `main`, the first backend deploy (`docs/DEPLOY.md` steps 1 to 4) and the Vercel project in `sin1` are done by Ragib after the feature milestones, and at the latest before M14, whose final testing runs on the staging demo shops (D-058). The deploy pipeline is already on `main` and skips while the secrets are missing.
- **B1-00 and F2-00 are done without them.** Their Log lines record the deferred items.
- **M0 exit criterion:** an API call (`health.live`) reaches the backend through the Next.js proxy, instead of a stub login reaching `/me`. A stub `/me` would be thrown away in B1-01; the `/me` check through the proxy moves to M1, where `auth.me` is built.

**Consequences:** Until staging exists, Vercel preview deployments do not call a staging API (D-056, D-061), and frontend integration tests run only against the mock (D-030). Hosting problems show up late, so the setup must leave time before M14. The ruleset for `main` is not enforced until then, so the CI status-push check is the only guard on direct pushes.

---

## D-073: M0 checks: shop-first indexes, import boundaries, test fixtures and seed steps
**Status:** Accepted. Extends D-071 (B2-00, done by Ragib for Rashed with his agreement).

**Decision:**
- **Indexes:** `apps.core.indexes.shop_index(*fields)` builds a `Meta.indexes` entry that starts with `shop`. A test fails when any table with `shop_id` has no index whose first column is `shop_id` (`tables_missing_shop_index`), next to the RLS coverage test.
- **Import boundaries** are a unit test over the source (`apps.core.import_rules`), not a separate tool. Outside `tests/` and `migrations/`, an app may import another app only as `apps.<app>.services` or `apps.<app>.selectors`, only from a lower layer, `audit.services` from anywhere, and `core` from anywhere; `core` imports no app. The layers live in `LAYERS`; a new app must be added there or the test fails.
- **Test fixtures:** `apps.core.testing.TenantTestCase` gives three shops (grocery, pharmacy, clothing) with fixed ids and the helpers `use_shops` and `assertOnlyShops`; `migrator_table` makes throwaway tables for database-rule tests. Until the `shops` table exists the shops are ids only; B1-01 adds the matching rows with the same ids.
- **Seeding:** `manage.py seed` (`make seed`) refuses to run when `APP_ENV=production` and runs the functions listed in `settings.SEED_STEPS` in order, each `step(rng, log)` with one `random.Random` of a fixed seed (`--random-seed` to change it). Each task that owns demo data adds its step (presets B2-01, shops B1-01, catalogs B2-13).

**Consequences:** Every tenant table migration needs `enable_rls` and a `shop_index`, or the coverage tests fail. Cross-app shortcuts fail the unit tests in CI. Seed data stays in the app that owns it.

---

## D-074: Task status moves to GitHub Issues
**Status:** Accepted. Supersedes D-029 and D-064; changes the status-box wording of D-069.

**Context:** Status boxes in the task files needed a commit pushed straight to `main` to start a task, an exception to the pull-request rule and a CI job to police it. Progress was hard to see at a glance.

**Decision:**
- **One GitHub issue per task ID** (60 issues), titled `<TASK-ID> · <title>`, labelled `task` plus the lane (`BE1`, `BE2`, `FE`), assigned to the lane owner, in a GitHub milestone `M0: Foundations` to `M14: Hardening and launch readiness`. The body links to the task's section in `docs/tasks/<LANE>.md`.
- **States:** open = todo; open with the `in progress` label = started; closed = done. Start a task by adding the label. The task's pull request says `Closes #<issue>`, so the issue closes when it merges.
- **Dependencies:** a milestone is done when it has no open issues (`gh issue list --label task --milestone "<milestone>" --state open`).
- **The task files keep the specs and the Log**, without status boxes. Old Log lines stay as written. A blocked task gets a comment on its issue; a task waiting on a handoff keeps its label and gets a comment.
- **Nobody pushes to `main`.** The CI job that checked direct pushes for status-only changes is removed. The ruleset for `main` has no bypass list (active since D-077).
- Done tasks at the switch (B1-00, B2-00, F2-00) were created closed; F1-00 was created with the `in progress` label.

**Consequences:** Claude Code reads and sets task status with the `gh` CLI. A project board can be added later on top of the labels and milestones (it needs the `project` scope on the GitHub token).

---

## D-075: Backend lanes own whole modules; tasks depend on task IDs
**Status:** Accepted. Changes the backend task split of D-057 and the module maintainers of D-069; task IDs are unchanged (codes are stable).

**Context:** Every milestone had one BE1 and one BE2 task, and many were support work inside the other lane's module (the pricing service in `catalog`, the stock-posting service in `inventory`, presets in `accounts`, stock deduction in `sales`). Each lane waited on the other inside the same milestone, and milestone-wide `Depends` meant a late task in one lane held up every task of the next milestone in both.

**Decision:**
- **Each backend lane owns whole modules**, including the services the other lane calls. Ragib (BE1): `core`, `audit`, `accounts`, `customers` (moved from BE2), `sales`, `promotions`, infra. Rashed (BE2): `catalog`, `inventory`, `purchasing`, `reports`, `contracts`, `scripts`.
- **Tasks move with their module, keeping their IDs:** B2-01 (presets and settings), B2-04 (number sequences), B2-05 (sale flow, `sales.list`, `sales.get`) and B2-08 (customers) go to BE1; B1-02 (pricing, variant lookup, now also the `customer_groups` endpoints), B1-03 (stock-posting service and ledger protection), B1-07 (dashboard) and B1-10 (supplier payments) go to BE2. The GitHub issues are relabelled and reassigned; titles say nothing about "review" any more.
- **Smaller moves inside tasks:** the expiry and low-stock alert jobs move from B1-12 to B2-12 (inventory owns them, D-034); demo-data seed steps are split by owner (B1-13 for shops, staff, customers, sales; B2-13 for catalog, stock, suppliers); B2-09 (return stock service) is built right after B1-03.
- **Backend `Depends` name task IDs, not milestones.** A backend task can start when the tasks it names are merged. Each lane works its task file top to bottom; that order puts the lane's own unblocked work first. Milestones stay as demo groupings and for the frontend.
- **Remaining cross-lane points** are few and early: BE1 merges the tenancy tables (`shop_types`, `shops`, `branches`, `registers`) as B1-01's first pull request so BE2's catalog can start; BE2's catalog, pricing and stock services (B2-02, B1-02, B2-03, B1-03) come before BE1's sales (B1-05). The full list is in `PLAN.md`, section 6.

**Consequences:** BE1 carries more work than before (it took four tasks, including three L, and gave four, none L), in exchange for never building inside a module it waits for. A task ID no longer says who does it; the task file and the issue's label do. Cross-review of migrations and RLS stays as before.

---

## D-076: Hosting for now: Vercel, Render and Neon
**Status:** Accepted. Supersedes the backend hosting of D-056 and the VMs of D-061. "For now": revisit when load tests (M14) or costs say otherwise.

**Decision:**
- **Frontend:** Vercel, functions in Singapore (`sin1`), as before.
- **Backend:** a Render web service in Singapore, built from the production image (`infra/backend.Dockerfile`, target `prod`). Render's health check calls `health.ready`, and a new version takes traffic only once it passes. Migrations run before each release as the migration role (pre-deploy command). From M12, a Celery worker as a Render background worker and Render Key Value as Redis.
- **Database:** PostgreSQL 17 on Neon, AWS `ap-southeast-1` (Singapore), one project per environment. The app role connects through Neon's pooled (transaction-mode) connection; the tenant context is already transaction-local, so it works through the pooler. Migrations use the direct connection as the migration role. Production keeps the database awake (no scale to zero).
- **Files:** Cloudflare R2, unchanged (D-036).
- **Backups:** Neon's point-in-time restore, plus a daily encrypted `pg_dump` to R2 kept 30 days, and monthly restore drills (meets D-053's 15 minutes and 4 hours; replaces WAL archiving to R2).
- **Network:** the Render service has a public HTTPS address; Cloudflare Tunnel, WAF and Access are not used. The proxy secret and Bearer-token rule of D-056 stay. The client IP comes from the first `X-Forwarded-For` entry when the proxy secret matches, otherwise from the address Render adds.
- **Secrets:** environment variables in Render and Vercel; nothing committed (D-061).
- **Still to do (BE1):** settings for separate app (pooled) and migration (direct) hosts with `sslmode=require` and no server-side cursors on the pooled connection; replace the VM deploy files (`infra/compose.server.yml`, `infra/deploy/`, the VM deploy workflow) with the Render setup. Staging and production are still set up at the end (D-072), in B1-14.

**Consequences:** No server to patch, no tunnel, and releases without downtime come from Render. Three providers' plan limits matter: Render pre-deploy commands need a paid instance and free instances sleep; Neon's restore window depends on the plan. Whether Neon allows the `pos_auth` role with `BYPASSRLS` (D-031) must be checked before the D-031 functions go live; if not, the alternative is recorded here. The deploy runbook is `DEPLOY.md`.

---

## D-077: Ruleset for `main` now, approvals later
**Status:** Accepted. Brings the `main` ruleset forward from the end (D-072); changes the approval count of D-064.

**Decision:** The repository ruleset **main** is active from 2026-12-12 on the default branch: pull request required, status check `CI` required, no force pushes, no deletion, no bypass list. It requires **no approving review** for now, because GitHub does not let authors approve their own pull requests and not every member is active on the repository yet. Once all three are, required approvals go to 1.

**Consequences:** Nobody can push to `main` or merge with failing CI. Reviews stay expected by agreement (D-057) until the approval rule is turned on. Since 2026-12-12 a PR must also be up to date with `main` before it merges, so CI runs on the combination that will land; after another PR merges, update the branch and let CI run again.

---

## D-078: Development: only PostgreSQL in Docker
**Status:** Accepted. Changes the development environment of B1-00.

**Decision:** In development, Docker runs only PostgreSQL 17 (`make up`). Django runs on the developer's machine with uv (`make run`, `make migrate`, `make test`). The Django container stays in `infra/docker-compose.yml` behind the profile `backend` (`make up-backend`) for anyone who cannot run uv locally. Comments in `backend/.env.example` sit on their own lines, because Docker's env-file reader takes a comment after an empty value as the value.

**Consequences:** Faster reloads, a local debugger, and one less container to keep in step. Staging and production still run the production image (D-076).

---

## D-079: Every shop has Bangla and English; Bangla by default
**Status:** Accepted (Ragib, B1-01).

**Decision:** Every shop works in both Bangla (`bn`) and English (`en`); a user can switch at any time. `shops.default_language` only picks the language the shop's screens open in and the API's message language when `Accept-Language` is absent. It defaults to `bn` when a shop is created without one. Receipts still print in English for now (D-040).

**Consequences:** No per-shop setting turns a language off. Names on receipts keep both `name` and `name_bn` (CLAUDE.md).

---

## D-080: Native login without the proxy secret; session client types
**Status:** Accepted (Ragib, B1-01). Refines D-056 and D-043.

**Decision:**
- **Native login:** a native client has no token before it signs in and does not go through the Next.js proxy, so `auth.login` is accepted without `X-Proxy-Secret` and without a Bearer token, like the health checks. The proxy secret, when sent, is still verified on every path, so a web login through the proxy keeps the browser's IP for the login throttle and the session. Every other endpoint still needs the secret or a Bearer token. Password lockout (D-043) and the per-IP login throttle protect the open endpoint. The PIN-login endpoints (part 4 of B1-01) follow the same rule, with the registered device code as their credential.
- **Session client type** (`auth_sessions.client_type`, which selects the D-043 limits): `platform` when the user is a platform admin; `mobile` when the login says `X-Client-Type: native`; otherwise `web`. Choosing a context with a register makes it `terminal` (D-043: "session with a register"). A session's absolute lifetime never grows when its type changes.
- **Errors:** every API error uses the CONTRACTS.md envelope with `request_id`; every response carries `X-Request-ID`. Views that run outside the request transaction (login) commit their own work even when they return an error, so a wrong password is always counted.

**Consequences:** The login throttle counts per client IP in each process's memory for now; with several app instances it should move to a shared cache (Redis, from M12).

---

## D-081: Shop admin guards, page-number responses and member passwords
**Status:** Accepted (Ragib, B1-01).

**Decision:**
- **Page-number lists** (branches, registers, roles, permissions and the other small master data, D-045) answer `{"results": [...], "count": n, "next": <next page number or null>}`, like the cursor lists' `{results, next}`.
- **`LAST_OWNER`** is HTTP 422 (a business rule). The application checks it before saving; the deferred trigger of rule 10 stays as the last line of defence.
- **No privilege escalation through custom roles.** The default roles give `role.manage` and `member.manage` only to owners (REQUIREMENTS 3.3), but a custom role can hold them. A non-owner therefore cannot: give or take the owner role, change an owner's membership (role, status, PIN, password), edit the role they hold themselves, or grant a permission code they do not hold. Owners can do all of it (`PERMISSION_DENIED` otherwise).
- **`members.reset_password` only for people who use this shop alone.** A password is global, so a shop owner resetting the password of someone who also belongs to another shop, or is a platform admin, would let one shop take over another's account. That case returns `CONFLICT`, and platform support resets it (`platform.users.reset_password`, D-063).
- **`members.create`**: `password` is needed only when the phone has no account yet; an existing account keeps its own password (API.md already said it is ignored). A removed member can be added again; an active or suspended one returns `CONFLICT`.
- **`members.delete`** sets the membership to `removed` (never deleted) and revokes its sessions; removed members are hidden from the list unless `status=removed` is asked for.

**Consequences:** The frontend's member form sends `password` only when it creates a new account, and shows "ask platform support" for the reset conflict.

---

## D-082: Presets as data, default roles, shop-created steps, settings and terms version
**Status:** Accepted (Ragib, B2-01). Default role discount limits and the return-days rule confirmed by Ragib.

**Decision:**
- **Presets and the permission catalog are data** (rule 11, FR-CFG-01). Migration `accounts.0007` adds the 44 permission codes of API.md section 3 and the four shop types (generic, grocery, pharmacy, clothing) where they are missing, in every environment. After that the database is the source: platform admins change a type with `platform.shop_types.update`, which affects shops created afterwards. The starting contents (`apps/accounts/presets.py`) are a first version that B2-13 finalizes.
- **A shop's settings live on the shop** (`shops.settings`, changed with `settings.update`); a new shop copies them from its type's `default_settings`. So each shop has its own return window, stock policy and so on, and the default for new shops is data too. Starting values: `return_days` 7, `stock_policy` `warn_allow` (pharmacy `block`, D-025), `idle_lock_minutes` 5 (D-043), `service_charge_percent` 0 (D-047), `loyalty_rule` one point per 100 taka paid and one point worth 1 taka (D-050), `digits` `bn`, `expiry_warning_days` 30, `scale_barcode` none (D-046), `vat_regime` `standard` and `turnover_tax_percent` 4 (D-060). Decimal settings are stored as strings (rule 4). Every change is written to `app_settings_history` and `audit_logs` (D-068).
- **Default roles** for every new shop, all system roles (not deletable): Owner (every code), Manager (everything except `shop.settings.update`, `role.manage`, `member.manage`, `data.export` and `stock.transfer`, which is post-launch, D-025; discount limit 100%), Cashier (sell, discount within 0%, shift, customers, view catalog and stock, own sales report; `sale.void`, `return.create`, `cash.move` and `customer.credit` need a manager's approval; limit 0%), Stock keeper (catalog, stock, suppliers, purchasing, stock report). The full mapping is `DEFAULT_ROLES` in `presets.py`, from REQUIREMENTS 3.3; report scope (own branch, own shift) is applied by the reports.
- **Shop-created steps.** The catalog part of a preset (units, tax rates, custom fields) belongs to `catalog`, which sits above `accounts` (D-034), so shop creation cannot call it. Instead `settings.SHOP_CREATED_STEPS` lists dotted paths to `step(shop_id, shop_type_code, preset_settings)`; shop creation runs them in the new shop's context, in its transaction. The catalog adds its step (handoff to BE2). The type's `default_settings` also carries those catalog defaults (`units`, `tax`), which are not shop settings.
- **Terms version.** `settings.CURRENT_TERMS_VERSION` (environment variable `TERMS_VERSION`) is the version owners must accept (D-067). It must equal the version of the terms text bundled with the frontend. Until a shop's `terms_version` equals it, every shop-scoped call except `shop.get` and `shop.accept_terms` returns `TERMS_NOT_ACCEPTED`; `auth.me` reports `terms_accepted` the same way. Changing it makes every owner accept again.
- **Shop logo** is not a shop column: the receipt logo comes with `receipt_templates` (B1-06).

**Consequences:** A deploy that changes `TERMS_VERSION` must ship the new terms text in the frontend at the same time. Adding a permission code later needs a migration that adds it (the catalog is data).

---

## D-083: Shift totals from other apps, blind count, cash-out and approval rules
**Status:** Accepted (Ragib, B1-04). The approval lifetime, cash-out and self-approval rules were chosen by Ragib.

**Decision:**
- **Shift totals from apps above `accounts`.** Shifts live in `accounts`, but the expected cash (D-038) and the Z-report need sales, refunds, due collections, drawer expenses and drawer supplier payments, which live in higher layers (D-034). `settings.SHIFT_TOTALS_STEPS` lists dotted paths to `step(shift_id) -> dict`; each returns some of the keys in `apps/accounts/shifts.py` (`TOTAL_KEYS`), and an unknown key is an error, so money cannot silently drop out. Sales (B1-05: `sales_count`, `sales_total`, `by_payment_method`, `voids_*`, `tax_total`, `cash_payments_in`, `pending_payments`), returns (B1-09: `returns_total`, `cash_refunds_out`), customers (B2-08/B1-08: `due_collections`, `cash_due_collections`), expenses (B1-12: `drawer_expenses`), supplier payments (B1-10: `drawer_supplier_payments`) and failed payments (`failed_payments`, D-042) register their steps. Until they do, those totals are 0.
- **Blind count.** A cashier does not see the expected cash of an open shift; `shift.view_all` sees it live, and everyone sees it after close (API.md 4.7).
- **Cash out needs approval by role, not by amount.** If the actor's role has `cash.move` marked `requires_approval` (the default Cashier role does), cash OUT needs a `cash_out` approval; cash IN never does. Owners never need one. There is no amount limit.
- **Approvals** (`approvals.create`): usable for `settings.approval_minutes` minutes, a per-shop setting stored in the database (starting value 5 for new shops). The approving manager must be a different person from the requester, an active member allowed in the requester's branch, with a PIN, whose role can approve the action (owner, or the action's code granted without `requires_approval`): `discount_over_limit` → `sale.discount`, `void_sale` and `payment_failed` → `sale.void`, `return` and `return_window` → `return.create`, `credit_limit` → `customer.credit`, `stock_adjustment` and `stock_count` → `stock.adjust.approve`, `cash_out` → `cash.move.approve`. A wrong manager PIN counts toward that manager's PIN lockout (D-043).
- **Errors:** `SHIFT_ALREADY_OPEN`, `SHIFT_REQUIRED` and `PAYMENT_PENDING` are 409; `APPROVAL_REQUIRED` is 403. `shifts.current` answers `{"shift": <shift or null>}`. One open shift per user holds across shops (rule 9), so opening a second one in another shop returns `SHIFT_ALREADY_OPEN` too.
- **Frozen records:** the app role may insert and read `cash_movements` and `z_reports`, never change or delete them.

---

## D-084: Document number prefixes and how sequences are created
**Status:** Accepted (Ragib, B2-04). Completes D-026 and D-049.

**Decision:**
- `accounts.services.next_number(branch_id, sequence_type, register_id=None)` is the only way to take a number. It runs inside the document's own transaction, locks the sequence row, and returns the value and the printed text (prefix + number, no padding). A failed transaction uses no number (D-049).
- A sequence is created on first use. The caller decides whether it is per register (bills; returns and credit notes taken at a counter) or branch-wide (purchase orders, goods receipts, transfers, adjustments), by passing a register or not. Two first calls at the same moment are settled by the unique indexes: one sequence per register and type, or per branch and type.
- Default prefix: `<branch code>-<register code>-` for bills (D-026, e.g. `A1-R1-42`), and the same with a type code for other documents: `RT` return, `CN` credit note, `PO` purchase order, `GR` goods receipt, `TR` transfer, `ADJ` adjustment (e.g. `A1-PO-7`). The prefix is stored on the sequence, so a shop can change it later without a code change. Numbers never reset.

**Consequences:** Sales (B1-05), returns (B1-09) and purchasing (B2-10, BE2) call `next_number` from their own services inside their document transaction.

---

## D-085: Catalog API rules; accounts.permissions is public to API views
**Status:** Accepted (Ragib, B2-02 for Rashed). Changes the import rule of D-034 in one place.

**Decision:**
- **`accounts.permissions` is public.** Every app's API views need the same permission checks (`RequirePermission`, `HasShopContext`), so apps above `accounts` may import `apps.accounts.permissions` besides its services and selectors; the import-boundary test allows exactly this. The client-IP helper moves to `apps.core.http`.
- **Cost prices** (`product_variants.cost_price`) are shown only to roles with `product.cost.view`; others get `null`.
- **Variants per product type:** a `simple`, `combo` or `service` product has exactly one variant (its default); only a `variable` product takes more (`variants.create`). A product's type cannot change.
- **Combos** cannot contain combos, which also rules out a combo inside itself, so stock deduction never loops.
- **Custom field values** (`products.attributes`) are checked against the shop's `attribute_definitions`: no unknown keys, required fields present, `number` kept as a decimal string, `date` as ISO date, `bool` as true or false, `select` one of the options. A field's `key` cannot change, and a field in use cannot be deleted.
- **Deleting:** categories, brands and units are deleted only when nothing uses them (`CONFLICT` otherwise); a tax rate in use is set `inactive` instead; a product is deactivated with its variants, never deleted.
- **Generated barcodes** (D-046): the shop's highest in-store code (`20` + 10 digits + check digit) plus one; a clash between two requests retries.
- **Audit:** creating a product or variant, deactivating a product and every change of a variant's cost or sale price write `audit_logs`.

---

## D-086: Product search, image storage, and the product import file
**Status:** Accepted (Ragib, B2-02 for Rashed).

**Decision:**
- **Search** (FR-S-01, NFR-02, NFR-09): `q` matches, case-insensitively anywhere in the text, a product's `name` or `name_bn`, a custom field marked `is_searchable`, or a variant's SKU or name; a barcode must match in full. Trigram indexes (`pg_trgm`, a trusted extension that Neon also offers) on product names, variant names and SKUs keep this near 0.1 s at 50,000 products, and a test checks it stays under 1 s. The search text is normalized to Unicode NFC, so Bangla typed in another form still matches.
- **Files** (D-036): Django storage, the local folder `backend/media` in development and R2 when `R2_BUCKET` is set. Paths are `<shop_id>/products/<product_id>/<id>.<png|jpg>`. On R2 the API returns R2's presigned URL; locally it returns `/api/v1/files/<signed token>`, served without a session because the token is the permission (like a presigned URL). Both expire after `FILE_URL_SECONDS` (default 300). The picture type is read from the file's first bytes, not its name. Replacing a picture deletes the old file after commit.
- **Import file** (FR-PR-04, D-035): one row per variant, columns as in `products.import_template` (fixed columns plus `attr:<key>` per custom field), CSV in UTF-8 or Excel `.xlsx`, up to 5,000 rows.
  - A row whose SKU exists updates that variant and its product; a blank cell keeps the current value; barcodes are only added, never removed. The product type and base unit cannot change through import.
  - Other rows create products: one simple or service product per row; rows of a `variable` product with the same `product_name` become its variants (product columns are read from the first of them), and join an existing variable product of that name. Combos are not imported (their components are set in the app).
  - Categories and brands are matched by name, case ignored, and created when missing; units (by code) and tax rates (by name) must exist. A category name used twice in the shop is refused.
  - Every row is checked before anything is written; `apply` writes the whole file in one transaction, and nothing when any row has an error. Errors carry the file's row number (1 is the header).
  - One `product.import` audit row per applied file, with the counts.
- **Export** uses the same columns, so an export can be edited and imported back; cost prices are blank for roles without `product.cost.view`. CSV files start with a byte-order mark so Excel shows Bangla correctly.
- `format` is an ordinary query parameter (DRF's `?format=` renderer switch is turned off).

---

## D-087: Price resolution, variant lookup and its hooks to higher layers
**Status:** Accepted (Ragib, B1-02, reassigned from Rashed). Builds on D-008, D-034 and D-046.

**Context:** `variants.lookup` lives in `catalog` (layer 3) but takes a `customer_id` and returns `stock_on_hand`, which belong to `customers` and `inventory` (layer 4); neither existed yet. Pack units and scale labels needed a price rule.

**Decision:**
- **Order** (`catalog.selectors.resolve_prices`): the customer group's price, then the branch's `sale_price` override (a `branch_variants` row with a null price falls through), then the variant's `sale_price`. The caller passes the `customer_group_id`. Each result carries its `source` (`group`, `branch`, `default`), also returned by the lookup as `price_source`.
- **Pack units** (`unit_conversions`): the pack's own `sale_price` when set, unless a group price applies (the customer's price wins); otherwise the base price times `factor_to_base`, exactly, not rounded (D-037).
- **Hooks** instead of imports upwards, like `SHOP_CREATED_STEPS`: `settings.VARIANT_LOOKUP_CUSTOMER_GROUP` (`fn(customer_id) -> group id or None`, set by `customers` in B2-08) and `settings.VARIANT_LOOKUP_STOCK` (`fn(branch_id, variant_ids) -> {variant_id: Decimal}`, set by `inventory` in B2-03). While unset, the lookup ignores `customer_id` and returns `stock_on_hand` null; once set, a stock-tracked variant with no row shows 0.
- **Lookup** returns only active variants of active products, and not those switched off at the session's branch (`branch_variants.is_active = false`). `q` search is limited to 50 rows (default 20). A barcode first matches `variant_barcodes` exactly (returning `barcode_unit_id`), then the shop's scale format (D-046).
- **Scale labels:** the item code matches `scale_plu` as stored or without leading zeros, weighted items only, and the EAN-13 check digit must be right. A weight label carries grams: the quantity is grams for a `g` base unit, otherwise grams / 1000 (kg). A price label carries poisha: the quantity is the amount divided by the resolved price, half up to 0.001.
- **Branch overrides** (`branch_variants.put`): only branches the member may use (others are `NOT_FOUND`); `sale_price` needs `product.price.update`, `min_stock` and `is_active` need `catalog.manage`. Price changes are audited.
- **Customer groups** are served now (M2) at `/customer-groups`: names are unique in the shop (case ignored); a group with customers cannot be deleted (`CONFLICT`); its price list goes with it. Discount and price-list changes are audited; `prices_put` replaces the whole list in one audit row.

---

## D-088: Stock posting, average cost, opening stock, adjustments and counts
**Status:** Accepted (Ragib, B2-03, reassigned from Rashed). Builds on D-025, D-032, D-048 and D-083.

**Decision:**
- **One posting path.** `inventory.services.post_changes` writes every stock change: it locks the `stock_levels` row (created on first use, `UNIQUE (shop_id, branch_id, variant_id, batch_id) NULLS NOT DISTINCT` settles races), writes the `stock_movements` row and updates the cached level in the caller's transaction. Rows are locked in a fixed order (variant, batch), so two postings cannot deadlock. B1-03 builds the sales posting (FEFO allocation, combos) and the database protection of the ledger on top of it.
- **Average cost per stock row**, kept to the paisa (half up): a receipt at a known cost (opening, purchase) re-averages; at zero or below its cost becomes the average (D-048). Every other movement uses the row's average, or the variant's `cost_price` when the row has none, as its `unit_cost`, and does not change the average.
- **Negative stock** (D-025): only shop policy `block` refuses it (`OUT_OF_STOCK`, HTTP 422, `details` with `variant_id` and `available`), unless the product has `allow_negative_stock`. `warn_allow` and `allow` post; the warning is the client's, from `stock.lookup`. Opening stock and count corrections never check the policy.
- **Batches:** an item with `track_batches` or `has_expiry` needs a batch on every movement (its expiry lives on the batch); other items take none. A batch is created on its first receipt; the same number with another expiry is refused. Items without `track_stock` (services, combos) have no stock rows.
- **Opening stock** (`stock.opening`, D-032): a posted `opening` adjustment holding `client_request_id`; a repeat returns the first one with HTTP 200. A `unit_id` is a pack unit: quantity times its factor, cost divided by it.
- **Adjustments:** created as numbered drafts (`ADJ` sequence, D-084), posted once (`CONFLICT` after). Posting, and completing a count, need a manager's approval (`stock_adjustment`, `stock_count`) when the actor's role holds `stock.adjust` or `stock.count` marked `requires_approval`, the cash-out rule of D-083. `stock_adjustments.posted_at` records when.
- **Counts:** one count in progress per branch (partial unique index). The snapshot has one line per stock-tracked variant without batches (0 if never stocked) and one per batch with stock. Completing posts `count_correction` = counted minus snapshot for each counted line, so sales made during the count still count; uncounted lines change nothing.
- **Reads:** `stock.levels` lists rows with stock (`include_zero` adds empty ones); `low_stock` keeps variants at or below `branch_variants.min_stock`; stock value is quantity x average cost over rows above zero; cost and value need `product.cost.view`. Dates in filters are days in the shop's time zone. `variants.lookup` reads stock through `settings.VARIANT_LOOKUP_STOCK` (D-087).
- **Setup:** a new shop gets the adjustment reasons Damaged, Lost, Stolen, Expired and Other (English and Bangla) through `SHOP_CREATED_STEPS`.
- **Transfers:** `stock_transfers` and `stock_transfer_items` are created with their endpoints after launch (D-025), not now.

---

## D-089: The stock side of a sale, its void, and the append-only stock ledger
**Status:** Accepted (Ragib, B1-03). Builds on D-048, D-085 and D-088.

**Decision:**
- **`inventory.services.post_sale(who, branch_id, sale_id, lines)`** is what `sales` calls inside the sale's transaction, once per completed sale. Each `SaleLine` carries the caller's `line_ref`, `variant_id`, `base_quantity` (base units, D-039) and optionally a `batch_id`. It returns, per line, the cost per base unit for the `sale_items` snapshot (half up to the paisa) and the movements behind it.
  - Batch items are taken first-expiring-first-out (no expiry last, then the oldest batch), counting what earlier lines of the same sale took; a chosen `batch_id` is used as given. Stock that no batch covers goes on the last batch used and below zero, where the shop's policy decides (`OUT_OF_STOCK` under `block`, D-025). A batch item never received at the branch cannot be sold (`OUT_OF_STOCK`).
  - A combo takes `base_quantity x component quantity` of each component; its cost is the sum of theirs. Items without stock (services) take nothing and cost their `cost_price`.
  - Every row the sale touches is locked in one global order (variant, then batch) before allocating, so parallel sales neither oversell a batch nor deadlock. A sale takes stock once (`Conflict` otherwise).
- **`reverse_sale(who, branch_id, sale_id)`** is the stock part of a void (rule 6): one opposite movement per movement of the sale, same batch, at the cost it left with (it re-averages like a receipt), `movement_type = sale`, `reference_type = sale_void`. Once only; the policy is not checked.
- **Append-only ledger:** the app role may only insert and read `stock_movements` (`REVOKE UPDATE, DELETE`), and a trigger refuses updates and deletes from every role, the owner included. The other ledgers of rule 5 get the same protection in the tasks that create them.
- `post_changes` now returns its movements in the order of the changes passed in.

---

## D-090: The sale transaction, bill arithmetic and what B1-05 leaves for later
**Status:** Accepted (Ragib, B1-05). Builds on D-026, D-032, D-037, D-042, D-047, D-049, D-052, D-060 and D-089. The VAT parts still wait for the accountant (gate G8).

**Decision:**
- **One transaction per completed sale:** the sale row, its lines with their snapshots (name, SKU, unit, `unit_factor`, `base_quantity`, price, tax type and rates, cost), the payments, the stock movements (`inventory.post_sale`, D-089) and the bill number (`next_number(branch, "bill", register)`, D-049). Shift totals are not cached: `sales.selectors.shift_totals` (registered in `SHIFT_TOTALS_STEPS`) sums the shift's sales and payments, so they always agree with them.
- **Bill arithmetic** lives in one pure module, `apps/sales/bill.py`, with the one VAT rounding function `round_bill_vat` that returns and voids must never call again:
  - line amount = unit price x quantity, half up to the paisa (a pack price may be the base price times the factor, not rounded before this);
  - less the line's manual discount, then its share of the bill discount (spread in proportion to the line amounts; the last line takes what rounding leaves);
  - VAT-exclusive: SD = amount x SD rate, VAT = (amount + SD) x VAT rate; VAT-inclusive: VAT extracted first, then SD. Each line keeps two decimals; no VAT for `turnover_tax` and `exempt` shops;
  - the service charge is charged on the lines' amounts without VAT and SD, and its VAT (at the shop's `tax.default_vat_percent`) joins the lines' VAT;
  - the bill's VAT total is rounded once, half up to a whole taka.
  - **Where the rounding difference lands:** when any VAT is added on top of a price (exclusive lines or a service charge), the customer pays the rounded VAT: grand total = inclusive lines + exclusive lines with their SD + service charge + (rounded VAT − the inclusive lines' VAT). When every price includes VAT (MRP goods), the customer pays the shelf price and the difference stays in the shop's revenue (the recorded VAT is the rounded one).
  - `subtotal` is the sum of price x quantity before any discount; `discount_total` is every discount; so subtotal − discount_total is what the lines charge before added taxes.
- **Worked examples** (15% VAT; unit tests in `sales/tests/unit/test_bill.py`):
  1. VAT-exclusive: 3 x 33.33 and 1 x 10.10. Line VAT 15.00 (14.9985) and 1.52 (1.515); sum 16.52, rounded 17.00. Grand total 99.99 + 10.10 + 17.00 = 127.09. The customer pays the 0.48.
  2. VAT-inclusive (MRP 100.00): VAT inside = 100 x 15 / 115 = 13.04, rounded 13.00. The customer pays 100.00; the shop's revenue without VAT is 87.00, not 86.96.
  3. Mixed: MRP 100.00 and 10.10 exclusive. VAT 13.04 + 1.52 = 14.56, rounded 15.00. Grand total 100.00 + 10.10 + (15.00 − 13.04) = 112.06.
  4. Per bill, not per line: two items of 3.00 exclusive. Each line's VAT is 0.45; the bill's is 0.90, rounded 1.00 (per line it would have been 0).
- **Payments** must add up to the grand total exactly; `PAYMENT_NOT_COMPLETE` when short. Change comes only from cash `tendered` (`change_given` = tendered − amount). Card and MFS need `transaction_ref` and `confirmed: true` and are saved `verified` (D-042).
- **Idempotency:** a repeated `client_request_id` returns the first sale (200); two retries racing are decided by the unique index. `sales.complete` locks the sale and returns it unchanged if it is already completed.
- **Held bills** have no number, no sold time and no stock. They keep the prices, discounts and approval of the moment they were held; completing one on another register moves it to that register's shift and cashier. A held bill can be changed or discarded only in its own branch.
- **Manual discounts:** the limit is the role's `max_discount_percent` with `sale.discount` (0 without it, none for owners), checked on all manual discounts together against the bill before them (D-052). Over it needs a `discount_over_limit` approval. A price override needs `sale.price_override`.
- **Void:** a completed sale whose shift is still open, with a reason. It needs a `void_sale` approval for that sale unless the role holds `sale.void` without `requires_approval` (managers, owners), so `approval_id` is optional in the API. It writes `reverse_sale` and one `out` payment per `in` payment (not the failed ones) on the sale's shift; nothing is deleted.
- **Failed payment** (`payments.update`): only a `verified` card or MFS payment, with a `payment_failed` approval. It becomes a loss on the payment's shift (`failed_payments`, left out of `by_payment_method`) until customers exist; then B1-08 moves it to the customer's due when one is attached.
- **Shift totals:** sales count every completed bill of the shift, voided ones too, and voids are counted again in `voids_count` and `voids_total`; VAT counts bills not voided; each method's total is money in less money out.
- **Left for later tasks:** `customer_id` (refused until B2-08; then it prices with the customer's group and gets its foreign key), coupons (`COUPON_INVALID` until B1-11), promotions and `sale_promotions` (B1-11), credit, gift card, loyalty and store-credit payments (B1-08), `payments.sale_return_id` (B1-09). Shops get cash, card, bKash, Nagad and Rocket as their payment methods (`SHOP_CREATED_STEPS`).

---

## D-091: What a barcode label prints
**Status:** Accepted (Ragib, B2-06). Builds on D-065 and D-087.

**Decision:** `labels.data` returns the data; the frontend draws the labels as a PDF (D-065).
- **Barcode:** the variant's oldest barcode for its base unit (a barcode with no unit counts as the base unit). Pack-unit barcodes are left out, because a shelf label is for one base unit. No barcode gives `null`; the frontend shows the SKU or asks the user to generate one.
- **`barcode_format`:** `ean13` when the code is a valid EAN-13 (including in-store `20` codes, FR-PR-03), otherwise `code128`, so the PDF draws it correctly.
- **Price:** the session branch's price (branch override, then the variant's price, D-008). Customer-group prices never go on a label.
- **Limits:** at most 200 variants and 1000 labels per call; unknown variants (other shops' too, under RLS) are a `VALIDATION_ERROR`. Inactive variants still get labels.
- The task title also names receipt template settings; those operations (`receipt_templates.*`) belong to B1-06 (API.md 2).

---

## D-092: Paged lists declare their envelope in the schema
**Status:** Accepted (Ragib, also on Ariful's behalf for the frontend part).

**Context:** 22 list endpoints paged their rows by hand (`paginator.get_paginated_response`) but declared a plain array in `contracts/schema.yml`. The frontend's types and its Prism mock both come from the schema, so every unit and Playwright test passed while the screens crashed against the real backend (`rows.map is not a function` on `/platform/shops`).

**Decision:**
- A paged list declares its response with `apps.core.pagination.paged(ItemSerializer, cursor=...)`: `{results, next}` with a cursor, `{results, count, next}` for the small lists that use page numbers (D-045, D-081). Its parameters add `CURSOR_PARAMS` or `PAGE_PARAMS`. The responses themselves did not change, so this is backward compatible.
- `sales/tests/integration/test_list_contract.py` calls every GET without path parameters and fails when a response's shape (page or array) differs from its schema.
- Frontend: `results(page)` in `src/lib/api/client.ts` reads a page's rows: `call(api.GET(...)).then(results)`. Screens read the first page (50 rows by default); a screen that needs more pages with `next`, like the audit log. Playwright stubs answer lists with `paged(rows)` from `e2e/helpers/api.ts`.

---

## D-093: Customers, their ledgers, loyalty and gift cards
**Status:** Accepted (Ragib, B2-08). Builds on D-039, D-042, D-050, D-054, D-087 and D-090.

**Decision:**
- **Ledgers:** `customer_ledger`, `loyalty_transactions` and `gift_card_transactions` are append-only like `stock_movements` (rule 5, D-089): the app role may only insert and read, and a trigger refuses updates and deletes from every role. Balances change only through `customers.services.post_balance` (due or store credit), `post_points` and the gift card functions, which lock the row, write the entry with its `balance_after` and update the cached balance in the same transaction. Due and store credit never go below zero; points may only go below zero when a void takes back points already spent. `customers.selectors.ledger_mismatches()` checks the M8 rule that every balance equals the sum of its ledger.
- **Ledger rows** carry `note` and `created_by` (who made the change); a manual loyalty adjustment keeps its reason in `note`. `sale_return_id` columns come with `sale_returns` in B1-09.
- **Phones** are stored as digits (and a leading `+`), unique per shop among customers that have one; only an anonymized customer has none (D-054), so a deleted customer's phone is free again. Anonymizing writes an audit row with the reason only, never the cleared data.
- **Loyalty earn** (D-050): when a completed sale has a customer and the shop's `loyalty` module is on, it earns `floor(amount / points_per_amount)` points on the payments not made with points, gift card or store credit. A void reverses the sale's point entries. Customer-group `discount_percent` is not applied yet (promotions, B1-11).
- **Sales and customers:** `sales.customer_id` is now a same-shop foreign key. A sale or preview may name only an active customer; their group's prices apply (D-008). `variants.lookup` reads the group through `VARIANT_LOOKUP_CUSTOMER_GROUP`. `customers.sales` lives in the `sales` app (D-034).
- **Gift cards:** codes are upper-case; an empty code gets 16 random digits. An active card past `expires_at` shows and filters as `expired` (nothing rewrites the row). A cancelled card stays cancelled. `redeem_gift_card` and `refund_gift_card` are ready for B1-08's gift card payments. Issuing a card from the admin records its value; selling cards at the till for money comes with B1-08.
- **Lists:** `customers.list` pages by name with a cursor; deleted customers are left out unless `status=deleted`. `customers.dues` returns every customer who owes in one page, most overdue first; a due's age is the day of the oldest increase not yet paid, paying the oldest first.
- **Shift totals:** `customers.selectors.shift_totals` adds `due_collections` and their cash part to the summary and the expected cash (D-038). `due_collections.create` is B1-08's.

---

## D-094: Goods receipts at landed cost, partial receipts and purchase returns
**Status:** Accepted (Ragib, B2-10; the landed-cost rule chosen by Ragib). Builds on D-032, D-048, D-049, D-060 and D-089.

**Decision:**
- **Landed cost:** a goods receipt puts stock in at each line's landed cost per base unit: the line amount (quantity x unit cost), less its share of the receipt's discount, plus its share of supplementary duty, plus its share of VAT **only when the shop cannot claim it back** (every regime except `standard`, D-060). Shares are in proportion to the line amounts; the last line takes what rounding leaves. The cost per base unit is kept to four decimals on the line (`landed_unit_cost`) and to the paisa on the stock movement, so the weighted average (D-048) includes it.
- **Posting:** a receipt posts on create, in one transaction: number (`receipt`), lines, stock (`purchase` movements; the negative-stock policy is not checked), batches (created on first receipt with their expiry), the supplier ledger (+ total) and the order's received quantities. Repeating `client_request_id` returns the first receipt. Items that keep no stock (services, combos) cannot be received.
- **Orders:** a draft can be changed (its lines are replaced) and sent; goods are received only against a `sent` or `partially_received` order of the same supplier and branch. Received quantity is kept in the unit ordered, converting from the unit received; the order is `received` when every line has at least what was ordered (more is accepted). Cancelling keeps what was received; a received order cannot be cancelled.
- **Purchase returns** take quantities and costs per base unit, post `purchase_return` movements under the shop's negative-stock policy and reduce the payable by their value. Against a receipt, at most what that receipt brought in (per item and batch, less earlier returns) can go back. A new number sequence `purchase_return` (prefix `PR`) numbers them. The payable may go below zero (a credit with the supplier).
- **`supplier_ledger`** is append-only like the other ledgers (rule 5, D-089); `suppliers.payable_balance` changes only through `purchasing.services.post_ledger`, and `purchasing.selectors.ledger_mismatches()` checks the M10 rule that the balance equals the ledger.
- `supplier_payments` exists for B1-10, and `purchasing.selectors.shift_totals` already counts payments tied to a shift as `drawer_supplier_payments` (D-038).
- Orders, receipts and returns belong to the session's branch and follow branch scope; suppliers are shop-wide. `purchase_orders.print` returns English data (D-040) with the shop's and branch's letterhead (`accounts.selectors.letterhead`).

---

## D-095: Celery jobs, staff alerts and expenses
**Status:** Accepted (Ragib, B1-12). Builds on D-034, D-035, D-036, D-038, D-054 and D-076.

**Decision:**
- **Celery with Redis** (`config/celery.py`): Redis is the broker, no task results are stored (a job writes its state to `background_jobs`), tasks are acknowledged late. Locally `make up` starts Redis next to PostgreSQL and `make worker` runs the worker with its schedule (beat); on Render a background worker and Render Key Value (D-076). `CELERY_TASK_ALWAYS_EAGER=true` runs tasks inside the caller (a machine without Redis); the test runner always does.
- **Tasks set the shop context themselves:** `apps.core.tasks.for_each_shop` runs work once per active shop, each in its own transaction with only that shop visible, and logs and skips a shop that fails.
- **Alerts** are `notifications` rows, one per recipient, written through `accounts.services.notify` by the app that owns the data (D-034). Recipients (`accounts.selectors.alert_recipients`): active members who hold `notification.view` and the code that guards the data, owners always, limited to the branch when the alert is about one.
  - **Overdue dues** (`customers.tasks.due_overdue_alerts`, daily 09:00 Dhaka): a customer whose oldest unpaid due is at least the new shop setting `due_alert_days` (default 30) old; code `customer.view`; the same customer at most once a week.
  - **Shift cash difference** (`accounts.tasks.shift_difference_alert`): queued when a shift closes (after the close is saved), when the difference is larger than the new shop setting `cash_difference_alert` (taka, default 0, so any difference); code `shift.view_all`, the shift's branch. If Redis is down the close still succeeds and only the alert is lost (ARCHITECTURE failure row 10).
  - The expiry and low-stock jobs belong to `inventory` (B2-12) and use the same helpers.
- **`background_jobs`** (accounts) and `jobs.get`: `accounts.services.create_job`, `job_progress`, `finish_job(result_path)` and `fail_job(errors)` are what `shop.export` and large imports use; the result is a storage path under the shop's id, returned as a signed URL (D-036).
- **Session clean-up** (`accounts.tasks.purge_old_sessions`, daily): `auth_sessions` rows that expired or were revoked more than 90 days ago are deleted (D-054).
- **Expenses** (`sales`): categories have unique names and cannot be deleted while used. An expense `from_drawer` must be cash and is tied to the recorder's open shift in that branch (`SHIFT_REQUIRED` otherwise); it counts as `drawer_expenses` in that shift's expected cash and is never also a cash movement (D-038). Once that shift is closed the expense cannot be changed or deleted (its Z-report is frozen). Creating, changing and deleting expenses is audited.
- The two new settings are optional in the settings schema, so clients that send the whole set keep working.
- **CI runs Redis** next to PostgreSQL. Tests run tasks inline, except `accounts/tests/integration/test_celery_broker.py`, which sends a job through Redis on its own queue to a worker started in the test and checks its result; it skips itself without Redis, except where `REQUIRE_REDIS` is set (CI). A unit test checks that every task in the beat schedule is registered under that name.
- **Every test class is tagged** `unit` or `integration` (D-030), checked by `core/tests/unit/test_test_tags.py`: CI runs the two tags separately, so an untagged class never ran there (the bill tests of B1-05 were missed this way until B1-12).

---

## D-096: The stock side of a customer return
**Status:** Accepted (Ragib, B2-09). Builds on D-039, D-048, D-089.

**Decision:**
- **`inventory.services.post_return(who, branch_id, sale_id, lines)`** is what `returns.create` (B1-09) calls inside the return's transaction, once per return. Each `ReturnLine` carries the caller's `line_ref`, the sold `variant_id`, `base_quantity` (base units, D-039), `condition` (`good` or `damaged`) and the sale line's `batch_id` when it had one. It returns, per line, the cost per base unit the items came back at (half up to the paisa) and the movements, plus the loss adjustment when any item was damaged.
- **Where items go:** every item comes back into the batch and at the cost it left the sale with (the sale line's batch first, then the batches in the order the sale took them), so the weighted average is restored rather than reset. A combo brings back its components (by today's combo definition); items without stock bring nothing back. The return may be made at another branch; stock comes back where the return is made.
- **Damaged items** come back and go straight out again in one posted adjustment with the reason `Damaged` (created if the shop deleted it), numbered like other adjustments. They never become sellable stock, and the loss shows in the adjustments (M9 exit criterion).
- **Limits:** return movements use `reference_type = sale_return` with the **sale's** id, so all returns of a sale are found from the sale. A batch never gets back more than the sale took from it, across all returns of the sale (`VALIDATION_ERROR` otherwise). Returns of one sale are serialized by a transaction-scoped advisory lock, so parallel returns cannot both pass the limit. `post_return` has no once-only check of its own: `returns.create` is idempotent (D-032).
- No API operation: B1-09 publishes `returns.*`.

---

## D-097: Supplier payments and purchasing approvals
**Status:** Accepted (Ragib, B1-10; the approval rules chosen by Ragib). Builds on D-032, D-038, D-083 and D-094.

**Decision:**
- **`supplier_payments.create`** is idempotent (D-032): a repeated `client_request_id` returns the first payment (200). The payment and its `payment` ledger entry (− amount) are written in one transaction, and the response gives the payable after it. Methods are the shop's active ones except the customer-side `credit`, `gift_card`, `loyalty` and `store_credit`. `branch_id` defaults to the session's and must be one the member works in.
- **From the drawer:** cash only, tied to the payer's open shift in that branch (`SHIFT_REQUIRED` otherwise); it counts as `drawer_supplier_payments` in that shift's expected cash (D-038).
- **Approvals** (new actions, approved by holders of the same code without the approval flag, owners always):
  - `supplier_overpay`: paying a supplier more than the payable balance always needs a manager, except for owners. The approval names the supplier. The payable may then go below zero (a credit with the supplier).
  - `supplier_payment`: any other payment, when the payer's role holds `supplier.manage` marked as needing approval (the D-083 pattern, like cash out).
  - `purchase_return`: a purchase return, when the role holds `purchase.manage` marked as needing approval.
  - The default roles do not mark these codes, so nothing changes until a shop does.
- `payment_methods` belongs to `sales`, a sibling of `purchasing` (D-034), so purchasing reads it through `supplier_payments.payment_method`'s foreign key instead of importing it.

---

## D-098: Who sees which sales, and the sale flow's last checks
**Status:** Accepted (Ragib, B2-05). Builds on D-034, D-089, D-090.

**Decision:**
- **Visibility** (`sales.list`, `sales.get`): only sales of the member's branches. With `sale.view_all` (managers, owners) all of them; otherwise the member's own sales (`cashier_id`), plus the **held bills of the session's branch**, so any cashier there can recall one. `mine=true` narrows to the member's own.
- **`sales.list`** pages with a cursor, newest first by when the bill was started (`created_at`: held bills have no sale time yet). `date_from` / `date_to` are days in the shop's time zone on the sale time, or the start time for held bills. `q` matches part of the bill number or the customer's name or phone; `bill_no` is exact. Rows are the `sales.list` item of API.md 4.8 (`views.sale_summary`, shared with `customers.sales`).
- **A chosen `batch_id`** on a sale line must be a batch of that item, and only items with batches take one (`VALIDATION_ERROR`, checked while pricing, before anything is written). Before B2-05 an unknown batch reached the database's same-shop key and failed with a server error. Stock-side validation errors are also mapped to `VALIDATION_ERROR` in the sales views, as a fallback.
- **NFR-01, the 3-second bill:** a test completes a 10-line bill mixing pieces, a box of 12 with its own price, rice by weight, a batch medicine taken first-expiring-first and a combo, and asserts it takes under 3 seconds and under 150 queries (98 when written). The query budget catches slow regressions long before the time limit would.
- The rest of "stock deduction and price resolution in sales" (batches, weighted items, combos, unit conversions, group prices) was built in B1-05 and B2-08 (D-090, D-093); B2-05 tests them together in one bill.

---

## D-099: Receipt data, reprints and receipt templates
**Status:** Accepted (Ragib, B1-06). Builds on D-026, D-036, D-040, D-060 and D-098.

**Decision:**
- **Templates** (`receipt_templates`, owned by `sales`): one for the shop (no branch) and at most one per branch. A branch without its own uses the shop's; with neither, built-in defaults apply (80 mm, English, no header or footer, QR on). `receipt_templates.get` says which level the values come from (`branch`, `shop` or `default`). Saving a branch's template for the first time starts from what applied before, so it copies the shop's values. `language` accepts only `en` (D-040). Changes are audited.
- **Logo:** PNG or JPEG up to 2 MB under `<shop id>/receipts/` (D-036), returned as a signed URL; the old file is removed once the change is saved.
- **`receipts.get`** returns everything a receipt prints, in English: the shop's name, BIN, phone, email and VAT regime, the branch's name, address and phone, the buyer's Mushak 6.3 fields when given, the template, the bill number, the sale time **in the shop's time zone**, the cashier and register, the customer, the lines with SD and VAT, the totals, a tax breakdown per VAT rate (taxable amount and VAT, summed from the lines' recorded amounts; the bill's `tax_total` is the rounded one, D-026), the money received and the change. A voided sale prints with its `voided` status. Held bills have no receipt (`CONFLICT`). Who may print a sale follows `sales.get` (D-098).
- **QR code** (when the template's `show_qr` is on): plain text `BIN:<shop BIN>;BILL:<bill no>;DATE:<YYYY-MM-DD HH:MM, shop time>;TOTAL:<grand total>;VAT:<VAT>`. No URL, because nothing about a sale is public. To be replaced if the NBR prescribes a format.
- **Reprints:** `receipts.printed` adds one to `print_count` (an atomic update). The first print is the original; every later copy is a duplicate (`is_duplicate`, FR-S-11) and writes an audit row (`sale.reprint`).

---

## D-100: The dashboard's figures and who sees them
**Status:** Accepted (Ragib, B1-07). Builds on D-034, D-038, D-082 and D-090.

**Decision:**
- **`reports.dashboard`** covers one day in the shop's time zone (default today), for one branch or all the member's branches. It counts completed sales (and partially or fully returned ones); held and voided bills do not count. Returns are not taken off (from B1-09 they are in `reports.sales` and the shift totals, D-103).
- **Figures:** `sales_total` (sum of grand totals), `bills_count`, `average_bill` (total / bills, half up to the paisa), `profit` = the lines' amounts without VAT and SD, less their cost (`cost_snapshot x quantity`, rule 7); the service charge and the VAT rounding difference are left out. `sales_by_hour` has all 24 hours (shop time), `payment_split` the money received per method (failed payments left out), `low_stock` the items at or below their branch threshold, lowest against it first (at most 20), and `open_shifts` the shifts open now.
- **Scope by role** (REQUIREMENTS 3.3, D-082): without `sale.view_all` the figures are the member's own sales (`scope = own`); without `report.profit` `profit` is null (M7 exit criterion: a cashier cannot see profit); without `stock.view` no low stock; without `shift.view_all` no open shifts.
- Each figure is read by the app that owns the data (`sales.selectors.day_summary`, `inventory.selectors.low_stock`, `accounts.selectors.open_shifts`); `reports` only combines them (D-034).

---

## D-101: Sales and stock reports, and the sales-stock reconciliation
**Status:** Accepted (Ragib, B2-07). Builds on D-034, D-066, D-089 and D-100.

**Decision:**
- **`reports.sales`** groups completed sales (held and voided left out) by business day, by week (starting Monday) or by month, all in the shop's time zone (D-066), for at most a year at a time. A period is given as its first day. `returns_total` is the refunds of returns made in the period and `net_total = sales_total − returns_total` (D-103). Filters: branch (default all of the member's), cashier, and payment method (sales with a payment in that method). Without `sale.view_all` the report covers only the member's own sales (`scope = own`, D-100).
- **Reconciliation** (M7 exit criterion), in `checks` of `reports.sales` for whole-branch reports: per stocked item, the base quantity on the bills completed in the range (combos as their components by today's definition, services left out), less bills voided in the range, must equal what the stock ledger moved for sales and voids in the range. `stock_matches_sales` is true when they agree; `mismatches` lists the items that don't. Own-scope reports have no checks (one cashier's bills cannot match a branch's stock).
- **`reports.stock`** lists each item's quantity at the member's branches (or one), now or at the end of `as_of` from the ledger, with today's weighted-average cost and value (`product.cost.view` only), and the expiry status of its earliest batch with stock: `expired`, `expiring` (within the shop's `expiry_warning_days`) or `ok`; null for items without expiry. The value at `as_of` uses today's average cost.
- The queries live in the owning apps (`sales.selectors.sales_by_period`, `sold_base_quantities`; `inventory.selectors.stock_report`, `sale_movement_quantities`); `reports.selectors.reconcile` compares them (D-034).

---

## D-102: Credit, gift card, loyalty and store-credit payments, and due collections
**Status:** Accepted (Rashed, B1-08 for Ragib, reassigned from Ragib). Builds on D-038, D-039, D-042, D-050 and D-093.

**Decision:**
- **Methods.** Every shop has `credit`, `gift_card`, `loyalty` and `store_credit` next to cash, card and MFS (new shops through `add_default_payment_methods`, existing shops through migration `sales.0005`). They never take a transaction ID (`payment_methods.update` refuses it), so they are always `verification_status = none` (D-042) and can never be marked failed.
- **A credit payment is a payment row** in the `credit` method, so shift totals and the Z-report show credit by method, and a void pays it out like any other. The sale's `due_amount` is the sum of its credit payments and `paid_total` the rest, so `SUM(payments in) = paid_total + due_amount = grand_total` (the ER invariant is changed to say so). Credit is not cash, so it never enters expected cash.
- **Credit limit.** Credit that would take the due over `credit_limit` needs a manager's `credit_limit` approval naming the customer (`entity_id`), sent as `approval_id`. Without one the call answers `CREDIT_LIMIT_EXCEEDED` with the limit, the due and the amount, so the till can ask for the approval and retry, as with `APPROVAL_REQUIRED`. A role that holds `customer.credit` without approval (owners) passes, and the overrun is audited (`sale.credit_over_limit`). The check runs with the customer row locked. `sales.create` has one `approval_id`: a discount over the role's limit uses it first; a bill that needs both is held with one and completed with the other.
- **Points as payment** carry the whole number of points; the amount must equal points × `point_value` exactly, so the till and the server agree on the value. Credit payments earn points (D-050 excludes only points, gift card and store credit).
- **Void.** Before the stock goes back, the sale's `credit_sale` and `store_credit_used` entries are reversed with opposite entries of the same type, and each gift card gets back what the sale took. If the customer has already paid off part of that credit, the due cannot go below zero, so the void is refused (`SALE_NOT_VOIDABLE`) and a return (B1-09) is the way.
- **Failed payment** (D-042): with a customer on the sale, the amount is posted to their due as `failed_payment`; it still shows in the Z-report's `failed_payments`.
- **Due collections** are written by `customers.services.collect_due`: on the caller's open shift on the session's register, at most the current due, in cash, card or MFS only (card and MFS with a transaction ID), idempotent by `client_request_id`. Each writes a `due_payment` ledger entry linked by `due_collection_id`. `customers` reads the payment method through `DueCollection`'s foreign key, since `sales` is a higher layer it may not import (D-034).
- **Not in this task:** selling gift cards at the till for money (D-093 says it comes with B1-08, but the task file does not list it); it needs its own decision on how the sale line and the card's issue entry fit together. The gift card stays issued from `gift_cards.create`.

---

## D-103: Returns, refunds and exchanges
**Status:** Accepted (Rashed, B1-09 for Ragib, reassigned from Ragib). Builds on D-026, D-032, D-039, D-042, D-050, D-051, D-060, D-083, D-096 and D-102.

**Decision:**
- **Where.** `returns.create` runs on the caller's open shift on the session's register (`SHIFT_REQUIRED` otherwise), at the session's branch, for any completed or partly returned bill of the shop the member can see, also once the bill's shift has closed. The return's number comes from the branch's `return` sequence; a bill with a buyer BIN also gets a Mushak 6.7 number from its `credit_note` sequence (D-060). The bill is locked for the whole return, and `client_request_id` makes it idempotent (D-032).
- **Amounts.** A line's refund, VAT and SD are its share of what the sale line recorded: for `q` more after `r` already came back of `Q` sold, `round(x·(r+q)/Q) − round(x·r/Q)` for each of `line_total`, `tax_amount` and `sd_amount`, half up to the paisa. So the returns of a whole line add up to it exactly and nothing is re-rounded (D-026). `sale_return_items` keeps `sd_amount` and `tax_amount` for the slip. `refund_total` is the lines' refunds; the return that brings back the last of the bill refunds `grand_total` less what earlier returns refunded, so the service charge and the VAT rounding come back only then.
- **Where the money goes back.** The refund is shared over what the bill was paid with, in proportion, as the difference between the shares of everything refunded after and before this return, so a bill's returns give back exactly what each way of paying took. Credit (and a failed payment that became the customer's due, D-042, D-102) comes off the due first, but never below zero: what was already paid off comes back as money. Store credit goes back to store credit, gift card value back on each card, and points used come back in proportion (whole points, rounded down; all of them once the whole bill is back); points earned on the bill are taken back the same way, even below zero (D-050, D-093). Cash, card and MFS shares are money. Every ledger entry names the return (`sale_return_id`, D-039). A bill with a payment still pending, or a failed payment and no customer, cannot be returned (`CONFLICT`).
- **Refund type** decides only the money part. `cash_back` pays it in cash (D-051) as one `out` payment on the return's shift that keeps the sale and names the return, so expected cash and `cash_refunds_out` count it. `store_credit` puts it on the bill's customer (a walk-in bill cannot). `exchange` makes the new bill (a `sales.create` body, always completed, for the bill's customer unless it names another) in the same transaction: the return pays the money part out in cash, and the new bill takes up to its total of it as a cash payment `in` that names the return, before the customer's own payments; what is left is handed back. The drawer's net is what really changed hands, and the slip's `paid_out` is out less in.
- **Approvals** (D-083). Within the shop's `return_days` (default 7) from `sold_at`, a role whose `return.create` needs approval sends a `return` approval naming the sale. After the window everyone but owners needs a `return_window` approval naming the sale (`RETURN_WINDOW_EXCEEDED`, 422, with `window_ends_at`, otherwise); it covers the `return` approval too. Owners may return late, and it is audited (`sale.return` with `outside_window`). `approved_by` is the approving manager.
- **Stock** goes back through `inventory.services.post_return` (D-096): good items to sellable stock in the batches they left, damaged ones out again on one `Damaged` adjustment.
- **Figures.** A sale's status becomes `partially_returned` or `returned`. The shift's `returns_total` is the refund totals of the returns made on it. `reports.sales` takes returns off in the period they were made (by their branch, the cashier who processed them, and with a payment method the returns of bills paid with it): `net_total = sales_total − returns_total` (D-101). The dashboard still shows what was sold (D-100); a returns figure there would change its shape and is left for a later task.
- **Reading.** `returns.list`, `returns.get` and `returns.slip` show returns made in the member's branches; without `sale.view_all` only the ones they processed. An exchange needs `sale.create` too.

## D-104: How the promotion engine applies offers and coupons
**Status:** Accepted (Rashed, B1-11 for Ragib, reassigned from Ragib). Builds on D-047, D-052 and D-090.

**Context:** B1-11 needs the details D-052 leaves open: what "stopping the chain" means line by line, how each offer type works out its amount, when a coupon's use is counted, and how the counter learns why a code fails.

**Decision:**
- **Pure engine:** `promotions/engine.py` has no database access; `promotions.selectors.evaluate_bill` gathers the offers and lines, and `sales.services.price` calls it before the manual discounts (D-052 steps 1 and 2, then 3). `sales.bill` takes each line's offer total as `promotion_discount`, applies the manual line and bill discounts to what is left, and checks the role limit on the manual part against that remainder. Offers lower the VAT base (D-047).
- **Automatic or coupon:** a promotion with any coupon applies only with one of its codes; the others apply by themselves. Automatic offers run by `priority` (then oldest first), and the coupon's offer runs last, whatever its priority.
- **Stacking, per line:** a line that took a non-stackable offer takes no more offers, and a non-stackable offer skips lines that already took one. So a non-stackable offer ends the chain for the lines it touches, and other lines can still take later offers.
- **Amounts:** `percent` takes that percent of what each matched line has left. `fixed` takes its amount per base unit on `item` and `category` offers, and once on `bill` offers, spread over the lines by what they have left (the last line takes the rounding). `bogo` pools the matched lines' whole base units; in each group of `buy_qty + free_qty`, the `free_qty` cheapest are free. `min_purchase` applies when the matched lines come to at least `min_amount`. No offer takes a line below zero. A `category` target covers its subcategories.
- **Schedule:** `weekdays` (ISO, 1 = Monday) and a daily `from_time`-`to_time` window in the shop's time zone (D-066); a window past midnight wraps.
- **Coupons:** codes are upper-case and unique per shop. `sales.preview`, `sales.create` and `coupons.validate` share the checks and the reason codes (API.md 4.14). A code that takes nothing off the bill is `NOT_APPLICABLE`. A held bill keeps the coupon and the discount it was held with (D-090).
- **Counting a use:** a coupon is counted when its sale completes: the coupon row is locked (`FOR NO KEY UPDATE`, which does not wait on the sale's foreign key lock), the usage and per-customer limits are checked again, `used_count` goes up and an append-only `coupon_redemptions` row is written in the sale's transaction. A refused coupon rolls back the whole sale. A void keeps the use (open question below).
- **Records:** `sale_promotions` keeps one row per line for `item` and `category` offers and one row with no line for a `bill` offer; sales and previews show them as `promotions`, and lines show their own.

**Consequences:** Coupon limits hold under parallel sales (M11 exit criterion, tested with threads). Open for Ragib: whether a void should give the coupon use back, and whether the customer group's `discount_percent` (left for B1-11 in the B2-08 notes) should become an automatic offer; it is still not applied.

---

## D-105: Promotion review against stock and pricing, and promotion report data
**Status:** Accepted (Rashed, B2-11). Builds on D-034, D-052, D-101, D-103 and D-104.

**Context:** B2-11 asks for a review of the promotion engine against stock and pricing, and for the data of a promotion report. It lists no API operations.

**Decision:**
- **What the review found, each pinned by a test** (`promotions/tests/unit/test_engine.py` `BaseUnitTests`, `promotions/tests/integration/test_promotion_review.py`):
  - Offers count in the variant's base unit, whatever unit the line is sold in. A box of 12 is 12 pieces: a 1+1 offer on one box frees 6 pieces, and a `fixed` item offer of 5 takes 60 off the box.
  - On a weighed item, `bogo` counts whole base units only (2.5 kg is 2 kg, so 1 kg is free; under 1 kg nothing is free). `percent` and `fixed` per kg use the exact weight.
  - Offers apply to the price the bill charges: a customer group price or a price override gets the offer on top.
  - Free units are sold units: they leave stock at their cost, so a 1+1 bill can show a loss on the dashboard, and the sales-to-stock check of `reports.sales` still balances, voids included (D-101). A combo takes an offer like any item and still moves its components.
  - A return refunds the line's share after its offers (D-103). Returning one of a 1+1 pair refunds half the line, so the customer keeps the other unit at half price.
  - Fixed: `coupons.validate` accepted line quantities a sale refuses (half a piece, more than three decimals). It now checks them as a sale line does and answers `VALIDATION_ERROR`.
- **Report data:** `reports.selectors.promotion_report(branch_ids, start, end, cashier_id=None)` returns a `PromotionReport` for the bills completed in `[start, end)`: the same bills as `reports.sales` (completed, partially returned and returned; voided and held ones left out; returns not taken off). Totals: `bills`, `bills_with_offers`, `sales_total`, `discount_total`, `promotion_total` (offers and coupons) and `manual_total` (the rest). Per promotion: name, type, scope, `is_automatic`, the bills and lines it took something off (0 lines for a bill offer), what it took off, and the grand totals of those bills. Per coupon: code, promotion, the bills that used it and what its own offer took off them. It combines `sales.selectors.promotion_figures` with `promotions.selectors.promotion_summaries` and `coupon_promotions` (D-034). No endpoint yet: a `reports.promotions` operation can be added on it (B2-12 or later), with the scope rules of `reports.sales`.

**Consequences:** No migration and no change to the API schema. Open for Ragib, as business rules, left as they are: whether a pack should count as one unit for `bogo` and `fixed` offers; whether `bogo` on weighed items should count only whole units; whether offers should apply on top of a price override or a group price; whether a partial return of a `bogo` set should take back the free part; whether a sale should warn when offers take a line below its cost. D-104's two open items (a void keeps the coupon use; the customer group's `discount_percent`) stay open.

---

## D-106: Full reports, the VAT report, PDF and Excel exports, and stock alert jobs
**Status:** Accepted (Rashed, B2-12). The VAT part follows D-060 as designed and waits for the accountant (gate G8). Builds on D-026, D-034, D-060, D-066, D-095, D-100, D-101 and D-103.

**Context:** B2-12 finishes the reports of section 4.15. Most figures already exist in the owning apps; the VAT model is still unconfirmed, so its logic must be easy to change without touching data.

**Decision:**
- **Where the code lives.** Each figure is a selector in the app that owns the rows (`sales`, `customers`, `purchasing`, `inventory`, `catalog`, `accounts`); `apps/reports/builders.py` combines them into each report and `apps/reports/exports.py` lays a report out as a file (D-034). `reports.sales` and `reports.stock` moved to the builders unchanged.
- **Breakdown and top products** count bills completed in the range (`completed`, `partially_returned`, `returned`), by product, category, cashier, branch or payment method; returns are not taken off here (`reports.sales` and the profit and loss show them). `profit` is the lines' amount less VAT, SD and cost snapshot (D-100), null without `report.profit`. By payment method the row is the money taken in that method (failed payments left out), with no quantity, discount or profit. Without `sale.view_all` both cover the member's own bills (`scope = own`). `worst` includes active items that sold nothing.
- **Profit and loss** covers whole branches: net sales (sales less returns, both without VAT and SD) less the cost of goods (returned items' cost comes back), less expenses by category in the range (D-095). Service charge and the bill's VAT rounding are left out, as on the dashboard.
- **Dues** read the customer and supplier ledgers at the end of `as_of` (shop-wide, not by branch), with the date of the oldest unpaid entry. Customer dues also need `customer.view`, supplier dues `supplier.manage`.
- **VAT report** (D-060), for one calendar month in the shop's time zone: `summary` gives sales by tax type (taxable, SD, VAT), the bill VAT total and its rounding against the lines (D-026), returns made in the month (refund, SD, VAT), purchase value and VAT from goods receipts, `input_credit` (standard only), `net_vat_payable = sales VAT − returns VAT − input credit` (standard and reduced, null otherwise), `net_sd_payable`, and for `turnover_tax` the turnover (sales less returns) and the tax at `turnover_tax_percent`, rounded half up to the paisa. `exempt` shows no tax-type rows. `register=sales` lists bills and returns with buyer BIN and credit note number (6.2); `register=purchases` lists goods receipts with supplier BIN and invoice number (6.1). Purchase returns are left out: they record no VAT.
- **Exports.** `GET /reports/{name}/export?format=pdf|xlsx` with the report's own filters, needing `report.export` and the report's permission. The heading gives the shop name and BIN and the branch. Excel keeps numbers as numbers. The PDF (A4 landscape, page numbers, headers repeated) is written without a library and uses the PDF's built-in fonts, so letters outside Latin-1, such as Bangla names, print as `?`; the Excel file keeps them. A Bangla font in the PDF is left for later.
- **Alert jobs** in `inventory.tasks`, run daily by Celery beat for each shop: `low_stock_alerts` (03:05) and `expiry_alerts` (03:10, batches with stock expiring within `expiry_warning_days` or already expired). They notify members with `stock.view` at each active branch, and repeat an alert for the same item (or batch) at a branch only after 7 days.

**Consequences:** If the accountant's answers differ (whether returns' VAT is taken off the payable, whether purchase returns need VAT, turnover-tax rounding, what Mushak 9.1, 6.1 and 6.2 need), only `builders.vat`, the VAT selectors and the export layout change. New shop-wide figures go into the owning app's selectors, not into `reports`.

---

## Open items (not yet decided)

Tracked in `REQUIREMENTS.md`, section 11, and in `PLAN.md`, section 3. Still open: the accountant's confirmation of the VAT model (gate G8, before M2: D-026, D-047, D-054, D-060), and the result of the real-printer test in final testing (M14, D-059).
