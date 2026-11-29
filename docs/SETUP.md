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
make up                       # starts PostgreSQL and the apps (first run is slow)
make migrate                  # applies database migrations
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

**Mark the task as started.** Task status lives in the task files (`docs/tasks/<LANE>.md`), D-029: `[ ]` todo, `[~]` in progress, `[x]` done.

```
git switch main && git pull              # 1. get teammates' latest work
# 2. in your task file (BE1.md, BE2.md or FE.md) change "### B1-05 ... `[ ]`" to "`[~]`", then:
git commit -am "B1-05: start"             #    commit only that status change
git push                                  #    straight to main (the only direct push allowed)
git switch -c b1-05-sale-transaction      # 3. branch named after the task ID
claude                                    # 4. open Claude Code, then type:  I am Ragib. Do B1-05.
                                          #    Claude codes, writes unit and integration tests, commits.
make test                                 # 5. unit and integration tests must pass
git push -u origin HEAD                   # 6. push and open a pull request
```

If the push in step 2 is rejected, someone pushed first: `git pull`, check the task is still yours to take (not already `[~]`), and push again.

7. The pull request changes the task's box from `[~]` to `[x]` and adds a line to the task file's Log (date, task, what changed, notes for the next task).
8. Another member reviews. Merge when CI is green. Once merged, the task is done.
9. Tell the group: "B1-05 merged". For the next task, type `/clear` in Claude Code (fresh context, fewer tokens), then go back to step 1.

A blocked task stays `[~]` with a Log line explaining the block.

**Reviews:** Ragib and Rashed review each other's migrations and RLS policies. Frontend pull requests (Ariful) are reviewed by Ragib or Rashed. At least one review per pull request (D-057).

**Before you start a task**, check that its `Depends` milestones are done (all four tasks of each are `[x]` in `docs/tasks/` on `main`) and that any gate it lists is answered (`PLAN.md`, section 3). Frontend tasks can start from the OpenAPI schema and a mock before the backend endpoints exist.

## D. What every pull request must pass

- Unit and integration tests pass, backend and frontend (D-030). Run `make test`, or `make test-unit` and `make test-integration` on their own.
- New logic has unit tests; new endpoints and pages have integration tests (endpoints as the app role, including a cross-shop case).
- The task's status box is `[x]` and its Log line is added.
- Every shop-owned table has row-level security enabled and forced.
- No app imports another app's models directly.
- The committed OpenAPI schema is up to date (`make schema`).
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
| CI says "schema out of date" | run `make schema` and commit the result |
| Claude says a task is blocked | its `Depends` milestone is not done yet. Pick your next unblocked task, or build against the mock |
| Want an older version back | backend: `make deploy VERSION=<tag>` (added in M14); frontend: promote the earlier deployment in Vercel |

## F. Tracking tasks

- Status lives in the task files `docs/tasks/BE1.md` (Ragib), `BE2.md` (Rashed), `FE.md` (Ariful), on each task heading (D-029):

| Box | Meaning | Set by |
|---|---|---|
| `[ ]` | todo | the plan |
| `[~]` | in progress | a status-only commit pushed straight to `main` when you start |
| `[x]` | done | the task's pull request, so it is true once merged |

- A direct push to `main` may change only status boxes. Everything else goes through a pull request.
- A milestone is done when its four tasks are `[x]`.
- GitHub Issues and the GitHub Project are not used for tasks.

## G. Tests

- Backend: Django's test runner. Unit tests in `backend/apps/<app>/tests/unit/` (services and pure functions), integration tests in `backend/apps/<app>/tests/integration/` (API calls against PostgreSQL as the limited app role, so RLS applies). Tag them `unit` or `integration`.
- Frontend: Vitest and React Testing Library for unit tests; Playwright for integration tests against the mock API built from `contracts/schema.yml`.
- Commands: `make test` (everything), `make test-unit`, `make test-integration`.
