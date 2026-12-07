# Documentation Index

`CLAUDE.md` in the repository root holds the short rules loaded in every Claude Code session. These files hold the detail and are read only when needed.

**New here? Start with [SETUP.md](SETUP.md).**

| File | What it is |
|---|---|
| `SETUP.md` | Install, clone, the task loop, common fixes |
| `DEPLOY.md` | Staging setup and the backend deploy pipeline (VM, Cloudflare, GitHub secrets, rules for `main`) |
| `PLAN.md` | Milestones M0 to M14, team lanes, waves, decision gates and their state, exit criteria |
| `tasks/BE1.md` (Ragib), `BE2.md` (Rashed), `FE.md` (Ariful) | One file per member: task IDs, dependencies, done-when, status boxes (`[ ]`, `[~]`, `[x]`) and Log |
| `REQUIREMENTS.md` | What must be built (FR/NFR codes), roles, phases, acceptance criteria, open questions |
| `ARCHITECTURE.md` | How the parts fit, which app owns which table, the failure matrix |
| `CONTRACTS.md` | API conventions and the error format (the OpenAPI schema is the source of truth) |
| `API.md` | Every planned API operation: headers, path, query and body in, response out, permission, errors |
| `PAGES.md` | Every frontend page: inputs, outputs, and which part calls which API operation and when |
| `DECISIONS.md` | Design decisions and their reasons |
| `ER-DIAGRAM.md` | Keys and relationships per domain, with constraints and rules |
| `DATA-DICTIONARY.md` | Every table, why it exists, every column |

Evidence for launch (isolation, load, restore, UAT) goes in `docs/results/`, created when the first result exists.

## Rules for the docs

- **Codes are stable.** FR/NFR codes and task IDs (`B1-05`) are referenced from code, tests and commits. Do not renumber.
- **Docs and code change together.** A change to a table, rule or decision updates the matching doc in the same pull request.
- **Decisions are recorded.** Replace a decision with a new entry and mark the old one superseded. Never delete entries.
- **Task status lives in the task files** as status boxes (D-029). Starting a task is a status-only commit pushed to `main`; finishing is part of the task's pull request.
- **Tests ship with the code.** Every task adds unit and integration tests (D-030).
- **One table list.** `ER-DIAGRAM.md`, `DATA-DICTIONARY.md` and the module map in `ARCHITECTURE.md` must always name the same tables. Columns live only in `DATA-DICTIONARY.md`.
- **English only.** Bangla appears only as example data or interface text.