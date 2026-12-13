# Setup and Git guide

For everyone on the team, including people new to Git or Docker. Read this first, then `README.md` in this folder.

> **Planned commands.** The `make` commands below are created by task **B1-00** (BE1) in milestone M0. Until then they do not exist. This page describes the target setup so everyone works the same way from day one.

## A. One-time install (each PC)

Install these, then close and reopen the terminal.

| Tool | What it is | Install |
|---|---|---|
| Git | saves and shares code | Linux: `sudo apt install git` (or your distro's package) · Windows: git-scm.com |
| Docker | runs PostgreSQL 17 (and later Redis) in containers | Linux: install Docker and Docker Compose, then add yourself to the `docker` group and log out and in · Windows: Docker Desktop with WSL2 enabled |
| uv | Python version and package manager (installs Python 3.14, D-044) | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Node 24 LTS and pnpm | frontend tools | nodejs.org (24 LTS), then `npm i -g pnpm` |
| Claude Code | AI helper in the terminal | `npm i -g @anthropic-ai/claude-code` |
| k6 (BE1 only, later) | load testing for M14 (D-055) | k6.io |

Check: `git --version && docker --version && uv --version && pnpm --version` should print four versions. Windows users: run everything inside the **WSL Ubuntu** terminal, not PowerShell.

## B. Get the project (once)

```
git clone <repository-url>
cd <repository-folder>
git config pull.rebase true   # avoids "divergent branches" errors
make env                      # creates .env with random secrets (never commit it)
make up                       # starts PostgreSQL and Redis in Docker (D-078, D-095)
make migrate                  # applies database migrations
make run                      # Django dev server on your machine (uv), http://localhost:8000
make worker                   # Celery worker and its schedule, for alerts and jobs (optional)
make seed                     # loads shop-type presets and demo shops for every preset (from M1; never in production, D-058)
```

Planned services:

| Service | URL |
|---|---|
| Web app (Next.js) | http://localhost:3000 |
| API (Django) | http://localhost:8000/api/v1/ |
| API docs (OpenAPI) | http://localhost:8000/api/docs/ |
| PostgreSQL | localhost:5432 |

Secrets are generated for you in `.env`. Never commit `.env`; `.env.example` lists the variables and is committed.

## C. Every task: the loop

Work on a **short branch per task** and merge through a pull request (a change from the hackathon setup, where everyone worked on `main`; see `DECISIONS.md`, D-022).

**Mark the task as started.** Task status lives in GitHub Issues (D-074): one issue per task ID, with a lane label and its milestone. The task files hold only the specs.

```
git switch main && git pull              # 1. get teammates' latest work
gh issue list --label task --search "B1-05 in:title"     # 2. find the task's issue number
gh issue edit <number> --add-label "in progress"         #    mark it started
git switch -c b1-05-sale-transaction      # 3. branch named after the task ID
claude                                    # 4. open Claude Code, then type:  I am Ragib. Do B1-05.
                                          #    Claude codes, writes unit and integration tests, commits.
make test                                 # 5. unit and integration tests must pass
git push -u origin HEAD                   # 6. push and open a pull request
```

If the issue already has the `in progress` label and someone else is assigned, the task is taken: ask before working on it.

7. The pull request body says `Closes #<number>` and the pull request adds a line to the task file's Log (date, task, what changed, notes for the next task).
8. Another member reviews. Merge when CI is green. Once merged, the issue closes and the task is done.
9. Tell the group: "B1-05 merged". For the next task, type `/clear` in Claude Code (fresh context, fewer tokens), then go back to step 1.

A blocked task keeps its `in progress` label, with a comment on the issue explaining the block.

**Reviews:** Ragib and Rashed review each other's migrations and RLS policies. Frontend pull requests (Ariful) are reviewed by Ragib or Rashed. At least one review per pull request (D-057).

**Before you start a task**, check that its `Depends` are done: a backend task names task IDs, whose issues must be closed (D-075); a frontend task names milestones, which must have no open issues (`gh issue list --label task --milestone "M0: Foundations" --state open` is empty) and that any gate it lists is answered (`PLAN.md`, section 3). Frontend tasks can start from the OpenAPI schema and a mock before the backend endpoints exist.

## D. What every pull request must pass

- Unit and integration tests pass, backend and frontend (D-030). Run `make test`, or `make test-unit` and `make test-integration` on their own.
- New logic has unit tests; new endpoints and pages have integration tests (endpoints as the app role, including a cross-shop case).
- The pull request body says `Closes #<issue>`, and the task's Log line is added.
- Every shop-owned table has row-level security enabled and forced.
- No app imports another app's models directly.
- The committed OpenAPI schema and its TypeScript types (`contracts/schema.yml`, `contracts/schema.d.ts`) are up to date (`make schema`; it needs `pnpm install` in `frontend/` once).
- `make lint` passes (ruff, mypy, ESLint, Prettier, TypeScript; D-062), and the docs touched by the change are updated.

## E. Common fixes

| Problem | Fix |
|---|---|
| `permission denied ... docker.sock` | add yourself to the `docker` group, then log out and in |
| `port is already allocated` | `make down`, or stop whatever is using that port |
| push `rejected` / pull says `divergent branches` | someone pushed first: `git pull --rebase`, then push (run `git config pull.rebase true` once) |
| merge conflict | open Claude Code and say: `I have a merge conflict, help me fix it` |
| two migrations for one app conflict | tell Claude Code; it will merge them with a new migration. Never edit a migration that is already merged |
| CI says "table has no RLS" | the new table's migration is missing its policy: add it (see `ER-DIAGRAM.md` and `CLAUDE.md`) |
| CI says "schema out of date", or the Frontend job says `contracts/schema.d.ts` is stale | run `make schema` and commit both files (run `pnpm install` in `frontend/` once first) |
| Claude says a task is blocked | something in its `Depends` is not done yet. Pick your next unblocked task, or build against the mock |
| Want an older version back | backend: `make deploy VERSION=<tag>` (added in M14); frontend: promote the earlier deployment in Vercel |

## F. Tracking tasks

- Status lives in GitHub Issues (D-074): [open tasks](https://github.com/Ragib100/pos/issues?q=is%3Aissue+is%3Aopen+label%3Atask). One issue per task ID, titled `<TASK-ID> · <title>`, with the label `BE1`, `BE2` or `FE`, the assignee, and its milestone (M0 to M14).

| State | Meaning | Set by |
|---|---|---|
| open | todo | created from the task files |
| open, label `in progress` | in progress | you, when you start (`gh issue edit <number> --add-label "in progress"`) |
| closed | done | the task's pull request (`Closes #<number>`), once merged |

- A milestone is done when it has no open issues. Nobody pushes to `main`; every change goes through a pull request.
- The task files (`docs/tasks/BE1.md`, `BE2.md`, `FE.md`) hold the specs and the Log; they have no status.

## G. Tests

- Backend: Django's test runner. Unit tests in `backend/apps/<app>/tests/unit/` (services and pure functions), integration tests in `backend/apps/<app>/tests/integration/` (API calls against PostgreSQL as the limited app role, so RLS applies). Tag them `unit` or `integration`.
- Frontend: Vitest and React Testing Library for unit tests; Playwright for integration tests against the mock API built from `contracts/schema.yml`.
- Commands: `make test` (everything), `make test-unit`, `make test-integration`.
