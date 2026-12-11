# Plan

The planned order of work from an empty repository to launch, for the three-person team (two backend, one frontend; D-057). Task status is tracked **in GitHub Issues**, one issue per task with a lane label and its milestone (D-074). The task files (`docs/tasks/<LANE>.md`) hold the specification. This page shows the order, the dependencies, the gates (with their state) and the exit criteria. A milestone is done when its GitHub milestone has no open issues.

**Launch scope (D-021):** Phases 1 and 2 of `REQUIREMENTS.md` complete for all four shop-type presets (generic, grocery, pharmacy, clothing). Phase 3 and the deferred items come after launch (section 10).

**Sizes** are relative, to be re-estimated by the team after M0. S = about 1 to 2 weeks for a lane, M = 3 to 4 weeks, L = 5 weeks or more. No calendar dates are promised here.

**Task IDs** are `<lane prefix>-<milestone number>`, for example `B1-05` is backend work in milestone M5. IDs never change; since D-075 some backend IDs belong to the other backend lane, so the task file, not the prefix, says who does it. A "session" is one Claude Code conversation: start a fresh one per task (type `/clear`).

---

## 1. Team lanes

Team from D-057.

| Member | Lane | Task file | IDs | Owns |
|---|---|---|---|---|
| **Ragib** (BE1) | Core and transactions | [BE1.md](tasks/BE1.md) | B1-00, B1-01, B1-04 to B1-06, B1-08, B1-09, B1-11 to B1-14, B2-01, B2-04, B2-05, B2-08 | Infrastructure, tenancy, auth, shop-type presets and settings, shifts and number sequences, customers and their ledgers, billing, payments, returns, promotions, background jobs, security and performance |
| **Rashed** (BE2) | Catalog, stock and back office | [BE2.md](tasks/BE2.md) | B2-00, B2-02, B2-03, B2-06, B2-07, B2-09 to B2-14, B1-02, B1-03, B1-07, B1-10 | Catalog and pricing, inventory and the stock services, purchasing and supplier payments, reports and the dashboard, the catalog side of presets, backup, export and data import |
| **Ariful** (FE) | Frontend: terminal and admin | [FE.md](tasks/FE.md) | F1-00 to F1-14 (terminal), F2-00 to F2-14 (admin) | Design system and shared components, POS screen, shifts, payments, receipts, hardware and the local print service, login and admin screens, catalog, inventory, customers, purchasing, reports, settings, shop-type forms, draft-bill safety |

**Backend split (D-075):** each backend lane owns whole modules, including the services the other lane calls, so a lane never has to build inside a module it is waiting for. Backend tasks keep their IDs (an ID no longer says whose task it is; the task file does) and depend on task IDs, not milestones. Each lane works its file top to bottom; the few cross-lane dependencies point at tasks the other lane does early (see section 6).

Hardware work (printers, scanner, cash drawer, scale) belongs to Ariful with Ragib's support. The frontend lane has two tasks per milestone, so it is the likely critical path (D-057).

## 2. Working agreements

- **Contract first.** Before a backend endpoint group is built, BE publishes its OpenAPI schema (drf-spectacular, committed). FE generates its API client from it and works against a mock until the real endpoint lands. A contract change needs a heads-up to the other lane and a schema update in the same pull request.
- **Cross-review.** Ragib and Rashed review each other's migrations and RLS policies. Frontend pull requests are reviewed by Ragib or Rashed. At least one review per pull request.
- **Task status (D-074):** when you start a task, add the `in progress` label to its issue. The task's pull request says `Closes #<issue>` and adds the Log line. Nobody pushes to `main`.
- **Integration:** one short branch per task off `main`, merged by pull request after review and a green CI. CD deploys from `main`: Vercel for the frontend, Render for the backend; they deploy independently (D-022, D-076).
- **Definition of done** for every task: code, **unit tests** for its logic and **integration tests** for its endpoints or pages (D-030), OpenAPI schema updated, docs updated (`ER-DIAGRAM.md`, `DATA-DICTIONARY.md`, `DECISIONS.md` where relevant), and the task's issue closed by its merged pull request.
- **CI gates:** unit and integration tests pass (backend and frontend), every shop-owned table has RLS enabled and forced, no app imports another app's models, schema file is up to date, lint passes.
- **Every new tenant table** ships with its RLS policy, a `shop_id`-first index and a cross-shop isolation test (see `CLAUDE.md`).
- **Demo at the end of each milestone.** The exit criteria below are the demo script.
- **Shop-type check.** Every feature is reviewed against all four presets, never one (D-021).

## 3. Decision gates

These open questions block specific milestones. Answer them before the milestone starts and record the answer in `DECISIONS.md`.

| Gate | Question | Needed before | State |
|---|---|---|---|
| G1 | Next.js rendering mode and UI libraries | M0 (FE) | answered (D-023); UI library: shadcn/ui |
| G2 | Confirm: one shop is one legal entity with one BIN; PIN is per shop; customers are per shop; session lifetime and idle-timeout values | M1 | answered (D-024) |
| G3 | Default negative-stock policy. Are branch operations (stock transfer FR-I-06, branch restriction FR-T-05, cross-shop owner view FR-T-08, FR-B-01 to FR-B-03) part of launch? | M3 | answered (D-025) |
| G4 | VAT rounding rule (per line or per bill). Bill number format and reset rule | M5 | answered (D-026): branch and register bill numbers; VAT rounded once per bill, half up to a whole taka |
| G5 | Delivery format for Windows desktop and Android tablet (browser, installable web app or wrapper) and the receipt-printing approach (browser print, local print agent, or other) | M6 | answered (D-027); real-printer test in final testing, M14 (D-059) |
| G6 | Launch-risk check with real shops: is fiscal device (EFD/SDC) support required? Offline selling is out of scope (D-028) | M14 | answered (D-041): not required for launch |
| G7 | Hosting provider (staging and production, object storage, backups) | M5 | answered (D-056, changed by D-076): Vercel for the frontend, Render for the backend, Neon for PostgreSQL, Cloudflare R2 for files and dumps |
| G8 | Accountant confirms the VAT model: regimes, supplementary duty, rounding, VAT base, Mushak invoices, credit notes and reports, record-keeping period (D-060) | M2 | open |

Mark a gate **answered** in the State column when it is decided, and record the answer in `DECISIONS.md`.

**Known risks**
- Only the M0 foundations are built so far, so most of the design is still untested. Expect small changes to the docs during M1 and M2.
- Staging and the Vercel project come late (D-072). Until then nothing is tested on real hosting, so leave time before M14 to find hosting problems.
- Offline selling is out of scope (D-028). Selling needs an internet connection, so shops with unreliable internet are outside the launch audience.
- Constraints that Django cannot express (RLS, "same shop" references, ledger protection) live in raw SQL migrations and need careful review.
- Task sizes are estimates until M0 gives real velocity.
- The VAT model (D-060) is designed before an accountant has confirmed it. Get gate G8 answered before M2; after M5 a change means rework. If it is not answered when M2 starts, build the D-060 columns as designed and adjust only the logic later.
- One frontend member carries 30 tasks; the frontend lane is the likely critical path (D-057).
- Hosting depends on three managed providers (Vercel, Render, Neon, D-076). Check plan limits before launch: Render pre-deploy commands and sleeping free instances, Neon's restore window and scale to zero, and whether Neon allows the `BYPASSRLS` role of D-031.
- Two backend hand-offs remain on the critical path (D-075): BE1's tenancy tables before BE2's catalog, and BE2's catalog, pricing and stock services before BE1's sales. Deliver those early.
- Real printers are tested only in final testing (D-059); printer commands follow the common ESC/POS set to keep that risk small.

## 4. Dependency map

```mermaid
flowchart LR
    M0[M0 Foundations] --> M1[M1 Identity and tenancy]
    M0 --> M2[M2 Catalog]
    M2 --> M3[M3 Inventory]
    M1 --> M4[M4 Shifts and cash]
    M3 --> M5[M5 Billing and payments]
    M4 --> M5
    M5 --> M6[M6 Receipts and hardware]
    M5 --> M7[M7 Reports v1]
    M6 --> M7
    M7 --> P1{{Phase 1 done: generic preset sells end to end}}
    P1 --> M8[M8 Customers and credit]
    P1 --> M10[M10 Purchasing]
    P1 --> M11[M11 Promotions]
    M8 --> M9[M9 Returns]
    M5 --> M9
    M8 --> M12[M12 Expenses, reports, alerts]
    M10 --> M12
    M11 --> M12
    M9 --> M12
    M12 --> M13[M13 Shop-type presets]
    M13 --> M14[M14 Hardening and launch readiness]
    M14 --> L{{Launch v1.0}}
```

M1 and M2 run in parallel. M8, M10 and M11 run in parallel after Phase 1.

## 5. Milestone overview

| # | Milestone | Main FR / NFR | Size | Gate |
|---|---|---|---|---|
| M0 | Foundations | NFR-13, NFR-14 setup | M | G1 |
| M1 | Identity, tenancy and admin | FR-T, FR-CFG-01 to 04, FR-ST-01, 03, 04, 05, NFR-05, 06, 17 | L | G2 |
| M2 | Catalog and pricing | FR-PR-01 to 07, FR-CFG-03 | L | G8 |
| M3 | Inventory | FR-I-01 to 05, 07, 08, FR-RP-06 | L | G3 |
| M4 | Shifts and cash | FR-SH-01 to 03, 05, FR-T-07 | M | |
| M5 | Billing and payments | FR-S-01 to 06, 12, 13, FR-P-01 to 04, FR-ST-02, NFR-15, 16 | L | G4, G7 |
| M6 | Receipts and hardware | FR-S-08 to 11 (FR-S-10 in English, D-040), FR-PR-03 (printing), NFR-11 | M | G5 |
| M7 | Reports v1 | FR-RP-01, 02, 06 | S | |
| M8 | Customers, credit, loyalty | FR-C-01 to 05, FR-S-07, FR-P-05, 06 | L | |
| M9 | Returns and exchanges | FR-R-01 to 05 | M | |
| M10 | Suppliers and purchasing | FR-PU-01 to 06 | L | |
| M11 | Promotions and coupons | FR-D-01 to 04 | M | |
| M12 | Expenses, reports, alerts | FR-SH-04, FR-RP-03 to 09, FR-N-01, FR-I-03 | L | G8 (VAT report) |
| M13 | Shop-type presets | FR-CFG-05 | M | |
| M14 | Hardening and launch readiness | NFR-01, 02, 07, 08, 09, 10, 12, 13 | L | |

---

## 6. Waves

A task can start as soon as its dependencies are met. Inside a wave, lanes work in parallel.

Backend lanes follow their own order (D-075); the frontend lane follows the milestones.

| Wave | Ragib (BE1) | Rashed (BE2) | Ariful (FE): terminal | Ariful (FE): admin |
|---|---|---|---|---|
| 1 Foundation | B1-00 | B2-00 | F1-00 | F2-00 |
| 2 Platform | B1-01 (tenancy tables first), B2-01, B1-04, B2-04, B2-08 | B2-02, B1-02, B2-03, B1-03, B2-09, B2-06 | F1-01, F1-02, F1-03, F1-04 | F2-01, F2-02, F2-03, F2-04 |
| 3 Sell | B1-05, B2-05, B1-06 | B2-10, B1-10, B1-07, B2-07 | F1-05, F1-06, F1-07 | F2-05, F2-06, F2-07 |
| 4 Back office | B1-08, B1-11, B1-09, B1-12 | B2-11, B2-12 | F1-08, F1-09, F1-10, F1-11, F1-12 | F2-08, F2-09, F2-10, F2-11, F2-12 |
| 5 Presets and launch | B1-13, B1-14 | B2-13, B2-14 | F1-13, F1-14 | F2-13, F2-14 |
| 6 Prove | TM-01 to TM-04 (whole team) | | | |

**Cross-lane dependencies (all others stay inside a lane):**

| Waiting task | Needs | Why it rarely waits |
|---|---|---|
| B2-02 (BE2) | B1-01's first pull request (tenancy tables) | BE1 merges those tables first, days into B1-01 |
| B2-08 (BE1) | B2-02 (`customer_groups` table) | BE2's first task; BE1 has B2-01, B1-04 and B2-04 before it |
| B1-05 (BE1) | B1-02, B1-03 (pricing and stock services) | BE2's second and fourth tasks; BE1 has five tasks before B1-05 |
| B2-10, B1-10 (BE2) | B2-04, B1-04 (number sequences, shifts) | BE1's third and fourth tasks |
| B1-09 (BE1) | B2-09 (return stock service) | BE2 builds it right after B1-03 |
| B1-07, B2-07 (BE2) | B1-05 (sales) | BE2 has seven tasks before them |
| B2-11, B2-12 (BE2) | B1-11, B1-08, B1-09, B1-12 | late in both lanes |
| B1-13 (BE1) | B2-13 (catalog seed steps) | late in both lanes |

**Critical path (do these fast):** B1-00 → B1-01 (tenancy tables) → B2-02 → B1-02 and B2-03 → B1-03 → B1-05. If someone is blocked, others help on the critical path. Waiting on someone? Work on your next task that is not blocked, or build against mocks and fixtures.

## 7. Milestone goals and exit criteria

These are the demo scripts for the end of each milestone. Work per member is in the task files.

### M0: Foundations
**Goal:** a working skeleton on both sides, talking to each other, with the safety rails in place before any feature work.
**Depends on:** G1.
**Exit criteria:** CI is green for both applications, running unit and integration tests. An API call (`health.live`) reaches the backend through the Next.js proxy; the `/me` check through the proxy moves to M1, where `auth.me` is built (D-072). The RLS coverage test fails on a table without RLS and passes otherwise. A cross-shop read test passes (it fails to read).
**Tasks:** [B1-00](tasks/BE1.md), [B2-00](tasks/BE2.md), [F1-00](tasks/FE.md), [F2-00](tasks/FE.md)

### M1: Identity, tenancy and admin
**Goal:** shops, owners, staff and sessions work as designed, and a platform admin can create a shop from a preset.
**Depends on:** M0, G2. **Requirements:** FR-T-01 to 04, 06, 09, 10, FR-CFG-01 to 04, FR-ST-01, 03, 04, 05, NFR-05, 06, 17.
**Exit criteria:** tenant isolation tests pass through the real API. A shop with two owners works and removing the last owner is blocked. A platform admin creates a new shop of each preset and its owner can log in. Revoking a session or removing a membership fails the next request.
**Tasks:** [B1-01](tasks/BE1.md), [B2-01](tasks/BE1.md), [F1-01](tasks/FE.md), [F2-01](tasks/FE.md)

### M2: Catalog and pricing
**Goal:** products for every shop type, with search that is fast on Bangla names.
**Depends on:** M0, G8 (tax rate structure). Can run in parallel with M1. **Requirements:** FR-PR-01 to 07, FR-CFG-03.
**Exit criteria:** a product with variants, barcodes and unit conversions can be created in all four presets with their custom fields and no backend change. Search over 50,000 products returns within 1 second. Import round-trips a product file.
**Tasks:** [B1-02](tasks/BE2.md), [B2-02](tasks/BE2.md), [F1-02](tasks/FE.md), [F2-02](tasks/FE.md)

### M3: Inventory
**Goal:** stock that is always explainable from the ledger.
**Depends on:** M2, G3. **Requirements:** FR-I-01 to 05, 07, 08 (weighted average), FR-RP-06.
**Exit criteria:** rebuilding `stock_levels` from `stock_movements` gives the same numbers. Two simultaneous adjustments never corrupt stock. A batch-tracked item is picked first-expiring-first-out. Updates and deletes on `stock_movements` are rejected by the database.
**Tasks:** [B1-03](tasks/BE2.md), [B2-03](tasks/BE2.md), [F1-03](tasks/FE.md), [F2-03](tasks/FE.md)

### M4: Shifts and cash
**Goal:** cash accountability per register and per cashier.
**Depends on:** M1. **Requirements:** FR-SH-01 to 03, 05, FR-T-07.
**Exit criteria:** a cashier works shifts in two branches and two shops one after the other, each with its own opening cash and Z-report. A second open shift for the same user or register is refused. The cash difference is correct. A closed shift and its Z-report cannot be changed.
**Tasks:** [B1-04](tasks/BE1.md), [B2-04](tasks/BE1.md), [F1-04](tasks/FE.md), [F2-04](tasks/FE.md)

### M5: Billing and payments
**Goal:** the core sale, fast and safe. This is the heart of the product.
**Depends on:** M3, M4, G4. **Requirements:** FR-S-01 to 06, 12, 13, FR-P-01 to 04, FR-ST-02, NFR-15, 16.
**Exit criteria:** a 10-item bill completes within 30 seconds by an average user. Sending the same sale twice creates one bill. Stock, payments and shift totals always agree after concurrent sales. A void works only while the shift is open and writes reversing entries. A refreshed browser keeps the bill in progress.
**Tasks:** [B1-05](tasks/BE1.md), [B2-05](tasks/BE1.md), [F1-05](tasks/FE.md), [F2-05](tasks/FE.md)

### M6: Receipts and hardware
**Goal:** the physical counter works.
**Depends on:** M5, G5. **Requirements:** FR-S-08 to 11, FR-PR-03 (label printing), NFR-11.
**Exit criteria:** the print service's emulator output for a bill (English text, QR, cut, drawer kick) matches the expected receipts on both paper widths (D-040, D-059). A reprint is marked duplicate. Scanned barcodes add the right item. The real-printer test is part of M14.
**Tasks:** [B1-06](tasks/BE1.md), [B2-06](tasks/BE2.md), [F1-06](tasks/FE.md), [F2-06](tasks/FE.md)

### M7: Reports v1
**Goal:** the owner sees the day. Completes Phase 1.
**Depends on:** M5, M6. **Requirements:** FR-RP-01, 02, 06.
**Exit criteria:** at the end of a day the stock report and sales report reconcile 100%. The generic preset runs the whole flow: set up shop, add products, receive opening stock, open shift, sell, close shift, read the reports. A cashier cannot see profit.
**Tasks:** [B1-07](tasks/BE2.md), [B2-07](tasks/BE2.md), [F1-07](tasks/FE.md), [F2-07](tasks/FE.md)

### M8: Customers, credit and loyalty
**Goal:** repeat customers, credit sales and points.
**Depends on:** Phase 1. **Requirements:** FR-C-01 to 05 (list), FR-S-07, FR-P-05, 06.
**Exit criteria:** customer balance equals the sum of its ledger. A credit sale over the limit needs approval. Points earn and redeem correctly. A due payment reduces the balance and appears in the shift's cash.
**Tasks:** [B1-08](tasks/BE1.md), [B2-08](tasks/BE1.md), [F1-08](tasks/FE.md), [F2-08](tasks/FE.md)

### M9: Returns and exchanges
**Goal:** safe returns with correct stock and money.
**Depends on:** M5, M8. **Requirements:** FR-R-01 to 05.
**Exit criteria:** a return after the shift closed works as a return, not a void. Damaged items never re-enter sellable stock. Return outside the window is refused or needs approval.
**Tasks:** [B1-09](tasks/BE1.md), [B2-09](tasks/BE2.md), [F1-09](tasks/FE.md), [F2-09](tasks/FE.md)

### M10: Suppliers and purchasing
**Goal:** stock comes in properly with cost, batch, expiry and purchase VAT.
**Depends on:** Phase 1 (needs M3). **Requirements:** FR-PU-01 to 06.
**Exit criteria:** a partial receipt updates the order status and stock. Supplier balance equals its ledger. Average cost updates correctly. Purchase VAT is recorded for the VAT report.
**Tasks:** [B1-10](tasks/BE2.md), [B2-10](tasks/BE2.md), [F1-10](tasks/FE.md), [F2-10](tasks/FE.md)

### M11: Promotions and coupons
**Goal:** discounts the shop can plan.
**Depends on:** Phase 1. **Requirements:** FR-D-01 to 04.
**Exit criteria:** several offers on one bill apply in the set order. A non-stackable offer stops the chain. Coupon usage limits hold under concurrent use.
**Tasks:** [B1-11](tasks/BE1.md), [B2-11](tasks/BE2.md), [F1-11](tasks/FE.md), [F2-11](tasks/FE.md)

### M12: Expenses, reports and alerts
**Goal:** the remaining reports and the alert system. Completes Phase 2 features.
**Depends on:** M8, M9, M10, M11. **Requirements:** FR-SH-04, FR-RP-03 to 09, FR-N-01, FR-I-03.
**Exit criteria:** an expiring batch raises an alert before the set number of days. The VAT report matches a hand-checked month. Reports export to PDF and Excel. Profit and loss matches sales minus cost minus expenses.
**Tasks:** [B1-12](tasks/BE1.md), [B2-12](tasks/BE2.md), [F1-12](tasks/FE.md), [F2-12](tasks/FE.md)

### M13: Shop-type presets
**Goal:** each of the four presets passes its end-to-end scenario with no shop-type code.
**Depends on:** M2 to M12. **Requirements:** FR-CFG-05.
**Exit criteria:** on the seeded demo shops of every preset (D-058), all four acceptance scenarios pass: generic, grocery (weighed item, carton to piece, combo), pharmacy (batch, expiry, first-expiring-first-out, expiry alert), clothing (variants, return). A fifth, new preset can be added with data only.
**Tasks:** [B1-13](tasks/BE1.md), [B2-13](tasks/BE2.md), [F1-13](tasks/FE.md), [F2-13](tasks/FE.md)

### M14: Hardening and launch readiness
**Goal:** safe to put in front of paying shops.
**Depends on:** M13. **Requirements:** NFR-01, 02, 07, 08, 09, 10, 12, 13.
**Exit criteria:** all MVP and launch acceptance criteria in `REQUIREMENTS.md` section 9 pass. The terms and privacy page is reviewed by a lawyer, and the support line and on-call rota are ready (D-067). Load targets are met. A restore drill and a per-shop export succeed. Final testing passes on the staging demo shops of every preset, including the real-printer, scanner and scale tests (D-058, D-059). Production then takes real shops only, one by one.
**All members:** final testing on the staging demo shops of every preset, the real-printer test, and fixes (D-058, D-059).
**Tasks:** [B1-14](tasks/BE1.md), [B2-14](tasks/BE2.md), [F1-14](tasks/FE.md), [F2-14](tasks/FE.md)

## 8. Team tasks (Wave 6)

- **TM-01** Fresh-clone check: on a different PC, clone the repo and run the setup from `SETUP.md`; the stack must start from zero and the smoke script below must pass · lead **Ragib**
- **TM-02** Evidence: record the isolation, load, restore and failure-matrix results in `docs/results/` (create the folder when the first evidence exists; the failure matrix is in `ARCHITECTURE.md`) · lead **Rashed**
- **TM-03** Acceptance testing on the staging demo shops of every preset (generic, grocery, pharmacy, clothing), seeded by `make seed` (D-058). Real shops join production only after launch readiness, once they agree to use the system · lead **Rashed**
- **TM-04** Demo and training material: rehearse the smoke script and write the 30-minute cashier training guide · lead **Ariful**

### Smoke script (also used for regression testing)

1. A platform admin creates a shop from a preset and assigns its first owner.
2. The owner logs in, adds a branch, a register, a cashier and a manager.
3. The owner adds products (with variants, units and custom fields for the preset) and enters opening stock.
4. The cashier logs in on the register with a PIN and opens a shift with opening cash.
5. The cashier sells: a normal item, a weighed or batch item where the preset has them, a split payment, and a held bill that is recalled.
6. The cashier takes a return after a sale, and a manager approves a discount above the cashier's limit.
7. The cashier closes the shift; the Z-report shows the correct cash difference.
8. The owner reads the dashboard and the sales and stock reports, and they reconcile with the sales made.
9. A second shop's user tries to read the first shop's data and fails.

## 9. Requirement coverage check

Every launch requirement from `REQUIREMENTS.md` has a milestone.

| Requirements | Milestone |
|---|---|
| FR-T-01 to 04, 06, 09, 10 | M1 |
| FR-T-05 | M1 |
| FR-T-07 | M4 |
| FR-B-01, 02 | M1 (branches, registers, member restriction), M2 (branch prices), M3 (branch stock) |
| FR-B-03 (per branch) | M7, M12 (branch filters on reports) |
| FR-CFG-01 to 04 | M1 (presets seeded), M2 (custom fields) |
| FR-CFG-05 | M13 |
| FR-S-01 to 06, 12, 13 | M5 |
| FR-S-07 | M8 |
| FR-S-08 to 11 | M6 |
| FR-P-01 to 04 | M5 |
| FR-P-05, 06 | M8 |
| FR-PR-01, 02, 04, 05, 06, 07 | M2 |
| FR-PR-03 | M2 (generation), M6 (printing) |
| FR-I-01, 02, 04, 05, 07, 08 | M3 |
| FR-I-03 | M3 (queries), M12 (alerts) |
| FR-C-01 to 05 | M8 |
| FR-PU-01 to 06 | M10 |
| FR-R-01 to 05 | M9 |
| FR-D-01 to 04 | M11 |
| FR-SH-01 to 03, 05 | M4 |
| FR-SH-04 | M12 |
| FR-RP-01, 02, 06 | M7 (stock data from M3) |
| FR-RP-03 to 05, 07 to 09 | M12 |
| FR-ST-01, 03, 04, 05 | M1 |
| FR-ST-06 (branch receipt template and prices) | M2 (branch prices), M6 (branch receipt template) |
| FR-ST-02 | M5 |
| FR-N-01 | M12 |
| NFR-05, 06, 14, 17 | M0 and M1, checked again in M14 |
| NFR-04 | M5 (draft bill survives refresh and power cut), M14 (uptime) |
| NFR-15, 16 | M5 |
| NFR-18 | M8 (customer deletion), M12 (session clean-up job), M14 (retention check) |
| NFR-01, 02, 07, 08, 09, 10, 12, 13 | M14, with early checks in M2, M5 and M6. For NFR-12, launch covers the NBR VAT rules; device integration is after launch (section 10). |
| NFR-11 | M6 (delivery format, G5) |

## 10. After launch

| Item | Notes |
|---|---|
| Stock transfers (FR-I-06), the cross-shop owner view (FR-T-08), branch overrides of settings other than the receipt template and prices (FR-ST-06) | Post-launch (D-025). Per-branch stock, prices, member restriction and per-branch reports are in launch. |
| FIFO stock valuation (FR-I-08) | Phase 3 |
| Owner mobile app, e-commerce and accounting integration, advanced analytics | Phase 3 |
| SMS and email sending (FR-N-02) | Deferred (D-015). First candidate to split into its own service. |
| Offline selling and sync (NFR-03) | Out of scope until after launch (D-028). |
| Fiscal device integration (NFR-12, device part) | Not required for launch (D-041). Designed only if a target shop needs it. |
| Bangla receipt printing (FR-S-10, Bangla part) | After launch, printed as images (D-040). |
| Restaurant module | Not defined |

## 11. Keeping this plan current

- Change this file only when scope, order, gates or ownership change. Task progress is tracked in GitHub Issues (D-074).
- When a gate is answered, record the answer in `DECISIONS.md` and mark the gate answered in section 3.
- After M0, re-estimate sizes with real velocity and update section 5 and the sizes in the task files.