# Developer commands (SETUP.md). Run from the repository root.
# Backend commands run in backend/ with uv; the database runs in Docker (infra/docker-compose.yml).

COMPOSE := docker compose --env-file backend/.env -f infra/docker-compose.yml
BACKEND := cd backend && uv run
FRONTEND := cd frontend && pnpm

.PHONY: help env up run worker up-backend down down-volumes logs migrate test test-unit test-integration \
        test-backend test-frontend lint lint-backend lint-frontend format schema seed

help:
	@grep -E '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk -F':.*?## ' '{printf "  %-18s %s\n", $$1, $$2}'

env: ## Create backend/.env with random secrets (never commit it)
	@if [ -f backend/.env ]; then echo "backend/.env already exists; not touching it."; exit 0; fi; \
	secret() { python3 -c 'import secrets; print(secrets.token_urlsafe(32))'; }; \
	sed -e "s|^DJANGO_SECRET_KEY=.*|DJANGO_SECRET_KEY=$$(secret)|" \
	    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$$(secret)|" \
	    -e "s|^DB_MIGRATION_PASSWORD=.*|DB_MIGRATION_PASSWORD=$$(secret)|" \
	    -e "s|^DB_APP_PASSWORD=.*|DB_APP_PASSWORD=$$(secret)|" \
	    -e "s|^PROXY_SECRET=.*|PROXY_SECRET=$$(secret)|" \
	    backend/.env.example > backend/.env; \
	echo "Created backend/.env. Copy its PROXY_SECRET into frontend/.env.local."

up: ## Start PostgreSQL and Redis in Docker (Django runs locally: make run)
	$(COMPOSE) up -d --wait db redis

run: ## Django dev server on :8000, on your machine (needs make up)
	$(BACKEND) python manage.py runserver

worker: ## Celery worker with its schedule (beat), on your machine (needs make up)
	$(BACKEND) celery -A config worker --beat --loglevel=info

up-backend: ## Optional: also run Django in a container instead of make run
	$(COMPOSE) --profile backend up -d --build

down: ## Stop the containers (keeps the database)
	$(COMPOSE) --profile backend down

down-volumes: ## Stop the containers and DELETE the local database
	$(COMPOSE) --profile backend down --volumes

logs: ## Follow the database (and optional backend container) logs
	$(COMPOSE) --profile backend logs -f

migrate: ## Apply migrations as the migration role
	$(BACKEND) python manage.py migrate --database=migrator

test: test-backend test-frontend ## All unit and integration tests

test-backend:
	$(BACKEND) python manage.py test --noinput

test-frontend:
	$(FRONTEND) run --if-present test:unit
	$(FRONTEND) run --if-present test:integration

test-unit: ## Unit tests only
	$(BACKEND) python manage.py test --tag=unit --noinput
	$(FRONTEND) run --if-present test:unit

test-integration: ## Integration tests only
	$(BACKEND) python manage.py test --tag=integration --noinput
	$(FRONTEND) run --if-present test:integration

lint: lint-backend lint-frontend ## ruff, mypy, ESLint, TypeScript (D-062)

lint-backend:
	$(BACKEND) ruff check .
	$(BACKEND) ruff format --check .
	$(BACKEND) mypy

lint-frontend:
	$(FRONTEND) lint
	$(FRONTEND) exec next typegen
	$(FRONTEND) exec tsc --noEmit

format: ## Format backend code with ruff
	$(BACKEND) ruff format .
	$(BACKEND) ruff check --fix .

schema: ## Regenerate the committed contract: OpenAPI schema, then its TypeScript types (D-045)
	$(BACKEND) python manage.py spectacular --file ../contracts/schema.yml
	$(FRONTEND) run --if-present gen:api

seed: ## Demo shops for every preset (refuses production, D-058)
	$(BACKEND) python manage.py seed
