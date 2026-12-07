# Backend image (D-044: Python 3.14 with uv). Build context: backend/.
#   target dev   Django dev server; infra/docker-compose.yml mounts the source over /app.
#   target prod  Gunicorn; built by the deploy workflow and pushed to GitHub Container Registry
#                (D-056). Runs as a non-root user.
FROM python:3.14-slim AS base

COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /uvx /usr/local/bin/

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

WORKDIR /app

# Dependencies first, so code changes do not reinstall them.
COPY pyproject.toml uv.lock .python-version ./

FROM base AS dev
RUN uv sync --locked --no-install-project
COPY . .
EXPOSE 8000
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]

FROM base AS prod
RUN uv sync --locked --no-install-project --no-dev
COPY . .
RUN useradd --system --uid 10001 --no-create-home app
USER app
EXPOSE 8000
# Two workers fit the 2 vCPU staging VM (D-061); set GUNICORN_WORKERS for production.
CMD ["sh", "-c", "exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers ${GUNICORN_WORKERS:-2} --access-logfile - --graceful-timeout 30"]
