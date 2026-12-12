# Architecture

How the system fits together. The reasons behind each choice are in `DECISIONS.md`; the tables are in `ER-DIAGRAM.md` and `DATA-DICTIONARY.md`; the API conventions are in `CONTRACTS.md`.

## 1. Overview

```mermaid
flowchart LR
    subgraph Counter["Shop counter"]
        T[Cashier terminal<br/>browser or tablet]
        H[Printer, scanner,<br/>cash drawer, scale]
    end
    A[Admin and owner<br/>browser or mobile]
    N[Next.js on Vercel<br/>proxy + UI]
    D[Django + DRF on Render<br/>modular monolith]
    O[(Cloudflare R2<br/>files + dumps)]
    P[(PostgreSQL on Neon<br/>shared schema, RLS)]
    R[(Render Key Value<br/>Redis)]
    C[Celery worker on Render]
    T --> N
    A --> N
    T --- H
    N -->|/api, HTTPS, proxy secret| D
    D --> O
    D --> P
    D -.->|when first job is added| R
    R -.-> C
    C -.-> P
```

- The browser talks **only to Next.js**, which forwards API calls to Django. No CORS for the web app.
- Native clients (Android tablet, owner mobile app) call Django directly with a Bearer token.
- Redis and Celery arrive with the first background job (M12). Dotted lines are not part of the MVP.
- Hardware (printers, scanner, drawer, scale) connects at the counter. Receipts, drawer and cutter go through a small Windows print service on `127.0.0.1` (paired with the app, auto-updating, D-065), or WebUSB where supported (D-027). Android tablets print to network printers through the print service on the shop's PC. Barcode labels are PDFs printed from the browser. No customer display at launch.
- External services: MFS (bKash, Nagad, Rocket) start as a manually entered, cashier-confirmed transaction ID (D-042). SMS and email are deferred. No fiscal device at launch (D-041).
- Receipts print as English text through printer commands (D-040).

## 2. Modules

One Django project, one deployable. Each domain is a Django app under `backend/apps/`.

| App | Owns these tables | Maintainer |
|---|---|---|
| `accounts` | users, shop_types, shops, branches, registers, roles, permissions, role_permissions, memberships, membership_branches, auth_sessions, approvals, shifts, cash_movements, z_reports, notifications, number_sequences, background_jobs (18) | Ragib (BE1) |
| `catalog` | categories, brands, units, tax_rates, attribute_definitions, products, product_variants, variant_barcodes, unit_conversions, combo_items, branch_variants, customer_groups, group_prices (13) | Rashed (BE2) |
| `inventory` | stock_batches, stock_levels, stock_movements, stock_adjustment_reasons, stock_adjustments, stock_adjustment_items, stock_counts, stock_count_items, stock_transfers, stock_transfer_items (10) | Rashed (BE2) |
| `sales` | sales, sale_items, sale_promotions, payment_methods, payments, sale_returns, sale_return_items, expense_categories, expenses, receipt_templates (10) | Ragib (BE1) |
| `customers` | customers, customer_ledger, due_collections, loyalty_transactions, gift_cards, gift_card_transactions (6) | Ragib (BE1) |
| `purchasing` | suppliers, purchase_orders, purchase_order_items, goods_receipts, goods_receipt_items, purchase_returns, purchase_return_items, supplier_payments, supplier_ledger (9) | Rashed (BE2) |
| `promotions` | promotions, promotion_targets, coupons, coupon_redemptions (4) | Ragib (BE1) |
| `audit` | audit_logs, app_settings_history, notification_logs (deferred) (3) | Ragib (BE1) |
| `reports` | no tables; read-only queries over the other apps | Rashed (BE2) |
| `core` | no business tables; shared base models (UUIDv7 keys, `TenantModel`), tenant context (`tenancy.py`), RLS helper and coverage check (`rls.py`), `shop_id`-first index helper and check (`indexes.py`), the import-boundary check (`import_rules.py`), multi-shop test fixtures (`testing.py`), the `seed` command, the app role's table privileges, health checks, file storage with signed URLs (`files.py`, D-036, D-086) (D-071, D-073) | Ragib (BE1) |

That is 73 tables, matching `DATA-DICTIONARY.md` (ownership changes in D-034; maintainers changed in D-075).

**Layering.** An app may call the `services.py` (writes) and `selectors.py` (reads) of apps in layers below it, never above (the one other public module is `accounts.permissions`, the permission checks every API view uses, D-085):

| Layer | Apps |
|---|---|
| base | `core` (imported by every app; imports none of them, D-071) |
| 0 | `audit` (a sink: depends on no other app; every app may call `audit.services`) |
| 1 | `accounts` |
| 2 | `catalog` (includes the price service, which takes the customer group from its caller) |
| 3 | `inventory`, `customers`, `promotions` |
| 4 | `sales`, `purchasing` |
| 5 | `reports` (read-only, through each app's `selectors.py`) |

Apps in the same layer do not call each other. Background jobs that raise alerts live in the app that owns the data they read (for example the low-stock job in `inventory`) and write `notifications` through `accounts.services` (D-034).

Rules (checked in CI):
- No app writes to another app's models. Use that app's `services.py`.
- No app imports another app's views or serializers.
- Foreign keys between apps are allowed (for example `sale_items.variant_id`).
- The `shop_id` and `branch_id` of any related object must match (enforced by database constraints, see D-017).

**Other modules and maintainers** (one designated maintainer each; only the maintainer changes a module, and other lanes ask for changes with a handoff message, D-069):

| Module | Where | Maintainer |
|---|---|---|
| Terminal screens | `frontend/src/app/(terminal)` | Ariful (FE) |
| Admin screens | `frontend/src/app/(admin)` | Ariful (FE) |
| Shared UI components and design tokens | `frontend/` shared package | Ariful (FE) |
| Local print service | `frontend/print-service/` | Ariful (FE), with Ragib |
| API contract (OpenAPI schema and generated types) | `contracts/` | Rashed (BE2) |
| Infrastructure, CI/CD, deployment files | `infra/`, `.github/workflows/` | Ragib (BE1) |
| Load tests | `loadtest/` | Ragib (BE1) |
| Helper and data scripts | `scripts/` | Rashed (BE2) |
| Docs | `docs/` | whoever maintains the related module updates its docs |

## 3. Request lifecycle

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js proxy
    participant D as Django (DRF)
    participant S as Service layer
    participant P as PostgreSQL
    B->>N: POST /api/v1/sales (cookie)
    N->>D: forward request
    D->>P: look up session by token hash (auth_sessions, global)
    D->>D: check user, membership, shop active
    D->>P: BEGIN, set_config('app.shop_ids', ..., true)
    D->>S: sales.services.create_sale(...)
    S->>P: sale, items, payments, stock movements, shift totals
    P-->>S: rows visible only for this shop (RLS)
    S-->>D: result
    D->>P: COMMIT
    D-->>B: 201 (or the original sale if client_request_id repeats)
```

Key points:
- The shop comes from the verified session and membership, never from the request body (D-004).
- A sale is **one transaction**: bill, lines, payments, stock movements and shift totals succeed or fail together.
- Stock rows are locked (`select_for_update`) while stock is posted, so concurrent sales cannot corrupt quantities.
- Row-level security is the second line of defence: even a code bug cannot read another shop's rows.
- Before a context exists (login, terminal device check, PIN screen), the few lookups that must read shop rows go through `SECURITY DEFINER` functions owned by a separate `pos_auth` role; the app role cannot bypass RLS any other way (D-031).

## 4. Authentication and sessions

Opaque server-side sessions on `auth_sessions` (D-020): login, choose shop, branch and register, then every request is checked against the session row. Terminals are identified by a device code whose hash is stored on `registers` (D-033). Revoking the session ends access on the next request. Details and rules are in `DECISIONS.md` (D-020) and `CLAUDE.md`.

## 5. Data

- One shared PostgreSQL database and schema. Every shop-owned table has `shop_id`; branch-scoped tables also have `branch_id` (D-003).
- Stock and balances are append-only ledgers, with cached balances updated in the same transaction (D-009).
- Completed sales are immutable; sale lines are snapshots (D-010).
- Shop types are configuration: presets, feature flags and custom fields (D-007).
- The application connects as a limited role; migrations run as a separate role (D-004).
- Reports count a business day from midnight to midnight in the shop's time zone (default `Asia/Dhaka`, D-066).

## 6. Background work

None in the MVP; product import runs inside the request, up to 5,000 rows (D-035). From M12, Celery with Redis runs expiry, low-stock, overdue-due and shift-difference alert jobs (writing `notifications`), shop export and large imports (tracked in `background_jobs`). Jobs must set the shop context themselves. SMS and email sending is deferred (D-015) and would be the first candidate to split into its own service.

## 7. Resilience matrix

What should happen when something fails. Each row needs evidence (a test, a screenshot or a log line) saved in `docs/results/` before launch (TM-02).

| # | Failure | Expected behaviour | Proven in |
|---|---|---|---|
| 1 | Network drops mid-bill | The bill in progress stays on the device, the cashier sees a clear message, and can resume. No duplicate on retry. | F1-05, F1-14 |
| 2 | The same sale is submitted twice | One sale only (`client_request_id` unique per shop) | B1-05 |
| 3 | Browser refresh or power cut mid-bill | The draft bill is restored | F1-05, F1-14 |
| 4 | Two cashiers sell the last unit at once | Stock follows the negative-stock policy and the ledger stays consistent | B2-05, B1-05 |
| 5 | Session revoked mid-bill | Next request returns 401, the draft is kept, login resumes the bill | B1-01, F1-01 |
| 6 | Printer offline or out of paper | The sale stays completed, the error is visible, and reprint is available | F1-06 |
| 7 | Cash drawer does not open | Manual open; no data impact | F1-06 |
| 8 | A card or MFS payment cannot be confirmed, or turns out bad later | At the counter the cashier removes an unconfirmed payment line and takes another method. A bad payment found later is marked failed with manager approval; it becomes customer due or a shift loss and shows on the Z-report. A shift cannot close with pending payments (D-042) | B1-05, F1-05 |
| 9 | Database restarts or fails over | Requests fail fast with a clear error; transactions leave no partial writes | B1-14 |
| 10 | Redis or Celery is down | Sales are unaffected; alerts are delayed | B1-12 |
| 11 | A user tries to read another shop's data | Denied by row-level security, even if application code is wrong | B1-00, B1-14 |
| 12 | A migration fails during deploy | The release rolls back; the app role cannot change the schema | B1-14 |
| 13 | Restore from backup | A restore drill loses at most 15 minutes of data and finishes within 4 hours (D-053), and a single shop can be exported | B2-14 |

## 8. Files

Product images, receipt logos and export files go through Django's storage API: the local file system in development, Cloudflare R2 (S3-compatible) in staging and production (D-056). Tables store paths that start with the shop ID; the API returns short-lived signed URLs (D-036).

## 9. Deployment

Hosting (D-076, replacing the VM and Cloudflare Tunnel of D-056; set up at the end, D-072):
- Environments: development (PostgreSQL in Docker, Django with uv on each PC, D-078), staging and production. Each of staging and production has a Vercel environment, a Render web service and a Neon project, all in Singapore: Vercel functions in `sin1`, Render's Singapore region, Neon on AWS `ap-southeast-1`.
- Secrets are environment variables in Render and Vercel (D-061); none are committed. Neon gives two connection strings per environment: the pooled one for the app role and the direct one for the migration role.
- Staging is reseeded with demo shops after each release (D-066).
- **Frontend:** Next.js on Vercel. Pull requests get preview deployments that call the staging API.
- **Backend:** Django (Gunicorn) as a Render web service built from the production image (`infra/backend.Dockerfile`, target `prod`), with Render's health check on `health.ready`. From M12, a Celery worker as a Render background worker and Render Key Value as Redis.
- **Database:** PostgreSQL 17 on Neon. The app role connects through Neon's pooler (transaction mode); the tenant context is transaction-local (`set_config(..., true)`), so it works through the pooler. Migrations use the direct connection as the migration role. The roles of D-031 are created once per Neon project.
- The Render service has a public HTTPS address. The Next.js proxy adds the shared `X-Proxy-Secret` header and forwards the client IP; requests without the secret must carry a Bearer token (native clients).
- Files go to Cloudflare R2 (D-036).
- Deploys: after a green CI on `main`, Render deploys the new backend image: migrations first (migration role), then the new instances take traffic once `health.ready` passes, so a release does not stop sales.
- Demo shops are seeded in development, CI and staging only; production holds real shops only (D-058).
- The frontend and the backend are built, versioned and deployed **independently** (D-022). The committed OpenAPI contract keeps them compatible: every API change is backward compatible, or uses a new path version. For an additive change, deploy the backend first, then the frontend.
- CI (unit and integration tests, D-030, and repository checks, see `SETUP.md`, section D) runs on every pull request, with path filters so a frontend-only change does not rebuild the backend, and the reverse. CD deploys from `main` automatically: Vercel for the frontend, Render for the backend. Any approval step for production is set up in M14.
- Releases must not stop sales (NFR-13). Errors go to Sentry (backend and frontend, personal data scrubbed), logs are structured JSON collected centrally, and an uptime check calls `health.ready` (D-055).
- Backups: point-in-time restore on Neon within its history window, plus a daily encrypted `pg_dump` to R2 kept 30 days; monthly restore drills (NFR-07, D-053).
- Retention: business records and audit logs kept at least 6 years; expired sessions deleted after 90 days (D-054).
- Versions: Python 3.14, Django 5.2 LTS, PostgreSQL 17, Node.js 24 LTS (D-044).