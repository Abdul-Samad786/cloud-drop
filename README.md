# CloudDrop

Private file locker and sharing platform: React frontend, Django REST backend,
PostgreSQL 16, Amazon S3 (`ap-southeast-2`).

**Core rule:** file bytes never pass through Django. Browsers upload and download
directly with presigned S3 URLs; Django only stores metadata and issues URLs.

> Status: **Block 1 – backend core.** Auth, models, health check. Upload, sharing,
> activity endpoints, S3, frontend, Nginx and CI come in later blocks.

## Layout

```
backend/            Django project
  config/           settings, urls, wsgi, health view
  accounts/         custom User, register / token / me
  files/            File model (metadata only)
  sharing/          ShareLink, ActivityLog
  tests/            pytest suite (runs against PostgreSQL)
  requirements.txt  pinned dependencies
  Dockerfile        production image (gunicorn, non-root)
frontend/ nginx/ deploy/ .github/workflows/   placeholders for later blocks
docker-compose.yml  local PostgreSQL 16
.env.example        configuration template (placeholders only)
```

## Prerequisites

- Python 3.12
- Docker with the Compose plugin

## Local setup

1. **Create your `.env`** from the template and fill in real random values.
   `.env` is gitignored and must never be committed.

   ```bash
   cp .env.example .env
   python3 -c 'import secrets; print(secrets.token_urlsafe(50))'   # SECRET_KEY
   python3 -c 'import secrets; print(secrets.token_hex(24))'       # POSTGRES_PASSWORD
   ```

   `DATABASE_URL` must use the same user, password and database as the
   `POSTGRES_*` values, e.g. `postgres://clouddrop:<password>@127.0.0.1:5432/clouddrop`.
   Set `DEBUG=True` for local development.

2. **Start PostgreSQL** (bound to `127.0.0.1:5432` only, data in the `pgdata` volume):

   ```bash
   docker compose up -d
   docker compose ps        # wait for "(healthy)"
   ```

3. **Create the virtualenv and install dependencies:**

   ```bash
   cd backend
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```

4. **Migrate and run:**

   ```bash
   .venv/bin/python manage.py migrate
   .venv/bin/python manage.py runserver
   ```

   Settings read the repo-root `.env` automatically; real environment variables override it.

5. **Run the tests** (needs the database from step 2; pytest-django creates a
   throwaway `test_clouddrop` database):

   ```bash
   .venv/bin/pytest
   ```

## Configuration

| Variable | Required | Default | Notes |
|---|---|---|---|
| `SECRET_KEY` | yes | — | no default; app refuses to start without it |
| `DATABASE_URL` | yes | — | no default |
| `DEBUG` | no | `False` | |
| `ALLOWED_HOSTS` | no | empty | comma-separated |
| `AWS_STORAGE_BUCKET` | no | empty | used from a later block |
| `AWS_REGION` | no | `ap-southeast-2` | |
| `MAX_FILE_SIZE` | no | `52428800` (50 MB) | bytes |
| `USER_QUOTA_BYTES` | no | `524288000` (500 MB) | bytes |
| `POSTGRES_DB/USER/PASSWORD` | compose | — | used by `docker-compose.yml` |

## API (Block 1)

All endpoints require a JWT (`Authorization: Bearer <access>`) unless marked public.
Access tokens last 15 minutes, refresh tokens 1 day.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register/` | public | `{username, email?, password}`; Django password validators apply; password is never returned |
| POST | `/api/auth/token/` | public | `{username, password}` → `{access, refresh}` |
| POST | `/api/auth/token/refresh/` | public | `{refresh}` → `{access}` |
| GET | `/api/auth/me/` | JWT | `{username, storage_used}` (sum of the user's **ready** file sizes) |
| GET | `/api/health/` | public | `SELECT 1`; `200 {"status":"ok"}` or `503 {"status":"unavailable"}` |

Example:

```bash
curl -s http://127.0.0.1:8000/api/health/
curl -s -H 'Content-Type: application/json' \
  -d '{"username":"demo","password":"<strong password>"}' http://127.0.0.1:8000/api/auth/register/
curl -s -H 'Content-Type: application/json' \
  -d '{"username":"demo","password":"<strong password>"}' http://127.0.0.1:8000/api/auth/token/
curl -s -H 'Authorization: Bearer <access>' http://127.0.0.1:8000/api/auth/me/
```

## Data model

- `accounts.User`: custom `AbstractUser` (set before the first migration).
- `files.File`: UUID pk, owner, original_name, unique s3_key, size, content_type,
  status `pending`/`ready`, created_at.
- `sharing.ShareLink`: UUID pk, file (cascade), unique token, optional password hash,
  expiry, download limit and count, active flag.
- `sharing.ActivityLog`: user, file and share_link are nullable `SET_NULL` with a
  `file_name` snapshot, so history survives file deletion.

## Docker image

```bash
docker build -t clouddrop-backend:dev backend
docker run --rm --network host --env-file .env clouddrop-backend:dev
```

`python:3.12-slim`, runs as the non-root `app` user, serves with
`gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2`.
No secrets are baked in: everything comes from runtime environment variables,
and `.dockerignore` excludes `.env`, the virtualenv and tests.
