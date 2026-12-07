# Frontend

Next.js (App Router, TypeScript strict) on Node.js 24 LTS with pnpm, Tailwind CSS and shadcn/ui (D-023, D-044, D-062).

- `src/app/(terminal)` cashier terminal screens, `/pos/**` (F1 tasks)
- `src/app/(admin)` shop back office, `/admin/**` (F2 tasks)
- `src/components`, `src/lib` shared UI and helpers
- `messages/` next-intl text for `bn` and `en`

The browser talks only to this app; it proxies `/api` to Django. API types come from `../contracts/`. See `docs/PAGES.md` and `docs/tasks/FE.md`.

```bash
pnpm install
pnpm dev     # http://localhost:3000
```
