# Frontend

Next.js (App Router, TypeScript strict) on Node.js 24 LTS with pnpm, Tailwind CSS and shadcn/ui-style components (D-023, D-044, D-062, D-070).

- `src/app/(terminal)` cashier terminal, `/pos/**` (F1 tasks); `src/app/(admin)` back office, `/admin/**`; `src/app/(platform)` platform admin; `src/app/(auth)` sign-in pages (F2 tasks)
- `src/components/ui` base components; `src/components/shared` building blocks (DataTable, Field and FormField, MoneyInput and QuantityInput, AttributeFields, PinKeypad); `src/components/shell` header, toolbar, navigation
- `src/lib/api` typed client (`api`, `call`), `ApiError`, field errors, app-wide error routing; the types are `contracts/schema.d.ts` (import `@contracts/schema`), generated from `contracts/schema.yml` with `pnpm gen:api`
- `src/lib/session` `useMe()`, `can()`, redirect rules; `src/components/session` the guard used by every signed-in layout
- `src/lib/terminal`, `src/components/terminal` terminal sign-in: the device code lives in an httpOnly cookie set by `src/app/terminal-device` and is added as `X-Device-Id` by the proxy; screen lock and idle timer
- `src/components/auth` web sign-in, account and terms pages; `src/components/platform` platform admin (shops, presets, unlock and reset); `src/components/admin` shop administration (shop details, settings and modules, branches and registers, roles, members, audit log). Secrets the server shows once (temporary passwords, device codes) go through `SecretOnceDialog` and are never stored
- `src/components/catalog/product-lookup.tsx` search and scan box (PG-40) and product picker: scan or search by name or SKU, variant picker, keyboard first (F1-02); logic in `src/lib/catalog/lookup.ts`
- `src/components/catalog/*-page.tsx` catalog back office (F2-02): categories (tree), brands, units, tax rates, custom fields, products list, product form (built from the shop's custom fields, variant editor, barcodes, pack sizes, combo items) and the import wizard; pure logic in `product-form.ts`, `category-tree.ts` and `import-logic.ts`
- `src/components/inventory/` stock screens (F2-03): levels with low-stock and expiring tabs, one item's batches and movements, opening stock, adjustments with reasons, counts with a count sheet; logic in `inventory-api.ts`, `opening-logic.ts` and `adjustment-logic.ts`
- `src/components/approvals/approval-dialog.tsx` manager approval (PG-39): `useApproval(action).run(request)` retries a request once with `approval_id` after `APPROVAL_REQUIRED`
- `src/components/terminal/stock-hint.tsx` stock and batch hint on the sales screen (F1-03): stock here, first-expiring batch by default, warnings; `stock-check-dialog.tsx` quick stock check on F4; logic in `src/lib/terminal/stock-hint.ts`
- `src/components/shift/` terminal shift screens (F1-04) and the back-office shift history and detail (F2-04): open shift, cash in and out dialog (F8), close shift with a note-and-coin count, and the printable Z-report (`.print-area` in `globals.css`); logic in `src/lib/terminal/shift.ts`
- `src/lib/shortcuts` keyboard shortcuts (`useShortcut("F2", ...)`, Ctrl + / lists them); `src/lib/draft` IndexedDB drafts (`useDraft`) and `newClientRequestId()`
- `src/lib` decimal parsing, number formatting, URL filters, proxy headers
- `src/i18n`, `messages/` next-intl, `bn` (default) and `en`; the choice is kept in a cookie
- `/design-system` shows every shared component

The browser talks only to this app; `src/proxy.ts` forwards `/api/*` to Django with `X-Proxy-Secret` and the client IP. API types come from `../contracts/`. See `docs/PAGES.md` and `docs/tasks/FE.md`.

**Isolated toolchain (optional).** To keep Node.js, pnpm, the pnpm store, caches and Playwright's browser out of your user profile, put them all in `frontend/.venv` (git-ignored; needs Python 3, about 1.5 GB):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-venv.ps1   # once (Windows); bash scripts/setup-venv.sh elsewhere
. .\scripts\venv.ps1                                              # each new terminal; source scripts/venv.sh elsewhere
```

Delete `frontend/.venv` to remove everything. Without it, install Node.js 24 and pnpm yourself and run:

```bash
pnpm install
cp .env.example .env.local    # set BACKEND_URL and PROXY_SECRET
pnpm dev                      # http://localhost:3000
pnpm mock:api                 # Prism mock of contracts/schema.yml on :4010 (set BACKEND_URL=http://127.0.0.1:4010)
pnpm gen:api                  # after contracts/schema.yml changes: regenerate contracts/schema.d.ts
pnpm lint                     # ESLint and Prettier check; `pnpm format` fixes formatting
pnpm typecheck
pnpm test:unit                # Vitest
pnpm test:integration         # Playwright against the Prism mock (builds the app first)
```
