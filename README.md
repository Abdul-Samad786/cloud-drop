# CloudDrop

Private file locker and sharing platform: React frontend, Django REST backend,
PostgreSQL 16, Amazon S3 (`ap-southeast-2`).

**Core rule:** file bytes never pass through Django. Browsers upload and download
directly with presigned S3 URLs; Django only stores metadata and issues URLs.

> Status: **Block 6 – production containers.** Backend, React frontend, CI, and
> production images: two backends behind Nginx, tested locally. Not deployed to AWS yet.

## Layout

```
backend/            Django project
  config/           settings, urls, wsgi, health view
  accounts/         custom User, register / token / me
  files/            File model, S3 client (files/s3.py), file API,
                    cleanup_pending management command
  sharing/          ShareLink, ActivityLog, share + public + activity API
  tests/            pytest suite (PostgreSQL + moto-mocked S3)
  scripts/          smoke_test.py: end-to-end check against real S3
  requirements.txt  pinned runtime dependencies (what the image installs)
  requirements-dev.txt  runtime + test tools (pytest, pytest-django, moto)
  Dockerfile        production image (gunicorn, non-root)
frontend/          React + Vite + Tailwind app (see "Frontend" below)
.github/workflows/ ci-cd.yml: backend tests + frontend lint/test/build on push/PR to main
deploy/            storage.yml (S3 + IAM, CloudFormation) and setup guide
nginx/             Nginx config for the frontend image (proxy, failover, headers)
deploy/docker-compose.prod.yml   production stack; docker-compose.local.yml = laptop override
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
   .venv/bin/pip install -r requirements-dev.txt
   ```

4. **Migrate and run:**

   ```bash
   .venv/bin/python manage.py migrate
   .venv/bin/python manage.py runserver
   ```

   Settings read the repo-root `.env` automatically; real environment variables override it.

5. **Run the tests** (needs the database from step 2; pytest-django creates a
   throwaway `test_clouddrop` database). S3 is mocked with moto and fake
   credentials, so tests never need AWS access, a bucket or a profile:

   ```bash
   .venv/bin/pytest
   ```

## Frontend

React 19 + Vite + Tailwind CSS v4 + Axios + React Router, written in **JavaScript**
(JSX), not TypeScript, to keep it easy to read and teach. Linted with ESLint, tested
with Vitest + Testing Library.

### Run it

Start the backend first (see "Local setup"; it must be on port 8000), then:

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

Vite proxies `/api` to `http://localhost:8000`, so the browser only ever talks to one
origin and no CORS setup is needed in development. Uploads and downloads go straight
to S3, so the bucket's CORS rule must allow `http://localhost:5173` (the CloudFormation
template's default does).

| Command | What it does |
|---|---|
| `npm run dev` | dev server on port 5173 with hot reload |
| `npm run lint` | ESLint (also blocks `console.log`, so tokens and signed URLs can't be logged by accident) |
| `npm run test` | Vitest: token refresh logic, upload ordering, public share page |
| `npm run build` | production build into `frontend/dist/` |

Optional settings live in `frontend/.env` (copy `frontend/.env.example`). `VITE_*`
values are compiled into the JavaScript bundle and visible to everyone, so never
put secrets there.

### Pages

| Route | Login | What it does |
|---|---|---|
| `/register`, `/login` | no | create an account (then logs in) / log in |
| `/` | yes | username, storage bar, upload with progress, file list with Download / Share / Delete (asks first) |
| share dialog | yes | modal on `/`: optional expiry, password, max downloads; lists links with status (active, revoked, expired, limit reached) and downloads used; copy link; revoke |
| `/s/:token` | no | public download page; sends no Authorization header, even for a logged-in visitor |
| `/activity` | yes | the activity feed, newest first, "Load more" pages through it |

### How the code is organised

```
src/api/tokens.js     the ONLY place tokens are read or written (localStorage)
src/api/client.js     Axios instances + the 401 → refresh → retry interceptor
src/api/files.js      file endpoints and uploadFile(): ticket → S3 → confirm
src/api/shares.js     share links and the public page's calls
src/api/activity.js   activity feed + human-readable event labels
src/pages/…           one component per route; src/components/… shared pieces
```

### Design tokens and look

All visual decisions live in one place, [`frontend/src/index.css`](frontend/src/index.css),
as Tailwind v4 `@theme` tokens, so components only use the utility classes they generate:

| Token | Utilities | Purpose |
|---|---|---|
| `--color-brand-*`, `--color-accent-*` | `bg-brand-600`, `text-brand-700` | one indigo accent plus a violet partner |
| `bg-brand-gradient`, `bg-brand-soft` | custom utilities | gradient for primary buttons, progress bars and the auth panel; soft page backdrop |
| `--color-canvas/surface/surface-muted/line/ink/ink-muted/ink-soft` | `bg-surface`, `border-line`, `text-ink-muted` | semantic colours; **redefined for dark mode** under `prefers-color-scheme: dark`, so most components need no `dark:` classes |
| `--radius-ui`, `--radius-card` | `rounded-ui`, `rounded-card` | consistent corners for controls and cards |
| `--shadow-soft`, `--shadow-lift`, `--shadow-glow` | `shadow-soft`, ... | layered shadows |
| `--animate-fade-in/scale-in/shimmer` | `animate-scale-in`, ... | modal fade and scale, skeletons; disabled by `prefers-reduced-motion` |

- **Font:** Inter (variable), self-hosted from the `@fontsource-variable/inter` npm package:
  Vite bundles the `.woff2` files into `/assets`, so the production CSP
  (`font-src 'self'`) allows it. No Google Fonts or CDNs.
- **Icons:** `lucide-react` renders inline SVG; illustrations are inline SVG too.
- **CSP-safe:** no `<style>` tags or `style=""` attributes; the only inline styles are React
  `style` props for progress-bar widths (set through the DOM, which CSP permits).
- **Shared components** are in `src/components/ui.jsx` (`Button`, `IconButton` with tooltip,
  `Field`, `Card`, `Badge`, `Alert`, `Skeleton`, `IconBadge`).
- **Screenshots** of every screen (desktop 1280 px and mobile 375 px, plus dark-mode
  samples) are in [`docs/screenshots/`](docs/screenshots/). They were taken with headless
  Chrome against the production Nginx image, with its CSP enforced.

### Login tokens and refresh

`api` (our backend) adds `Authorization: Bearer <access>` to every request. When a
request gets `401`, the client calls `POST /api/auth/token/refresh/` **once**, stores the
new access token and retries the original request **once**. If several requests fail at
the same moment they all wait for the **same** refresh call (one shared promise), so
the backend sees one refresh, not five. If the refresh fails, both tokens are cleared
and the user is sent to `/login`. Login, register and the public page use a separate
`publicApi` instance that never sends a token; S3 uploads use `s3Client`, which never
sends our `Authorization` header.

**Why localStorage, and what's wrong with it:** tokens are kept in `localStorage` so a
reload doesn't log you out. Any JavaScript running on the page can read
`localStorage`, so one cross-site scripting (XSS) bug would let an attacker steal the
tokens; the refresh token is valid for a day. React escapes text, the app never uses
`dangerouslySetInnerHTML`, and access tokens only last 15 minutes. That reduces the
risk but doesn't remove it. **The production fix** is for the backend to put the
refresh token in an `httpOnly`, `Secure`, `SameSite` cookie, which JavaScript cannot
read at all, keep the short-lived access token only in memory, and add CSRF protection
for the cookie-authenticated endpoints.

### Upload flow in the browser

1. `POST /api/files/upload-url/` with name, size and type. A too-large file, a full
   quota or a bad request is reported clearly and stops here.
2. `POST` a `FormData` to the presigned S3 URL: every signed field first, **the file
   last** (S3 ignores fields after the file). No `Authorization` header. Axios'
   `onUploadProgress` drives the progress bar.
3. `POST /api/files/<id>/confirm/`. This runs **only if step 2 succeeded**. If S3
   fails, the user is told nothing was saved, and the pending record is removed later by
   `cleanup_pending`.

Downloads ask for a `download-url` and then navigate to the returned signed URL.

### Known limitations

- **Storage quota is a build-time setting.** `/api/auth/me/` returns `storage_used` but
  not the quota, so the bar reads `VITE_USER_QUOTA_BYTES` (default 500 MB) and must
  match `USER_QUOTA_BYTES` on the backend. Returning the quota from `/me` would fix this.
- The public page can't tell a visitor whether a link expired, was revoked or never
  existed: the API deliberately answers the same `404` for all three, and the page says
  so.
- Tokens in `localStorage` (see above).
- Local development needs Node 20.19+ or 22.12+ (Vite 8). CI uses the current LTS.

## Configuration

| Variable | Required | Default | Notes |
|---|---|---|---|
| `SECRET_KEY` | yes | — | no default; app refuses to start without it |
| `DATABASE_URL` | yes | — | no default |
| `DEBUG` | no | `False` | |
| `ALLOWED_HOSTS` | no | empty | comma-separated |
| `AWS_STORAGE_BUCKET` | for file API | empty | private bucket name |
| `AWS_REGION` | no | `ap-southeast-2` | client uses `https://s3.<region>.amazonaws.com`, SigV4, virtual-host addressing |
| `AWS_PROFILE` | no | — | optional; any source in boto3's default credential chain works |
| `MAX_FILE_SIZE` | no | `52428800` (50 MB) | bytes |
| `USER_QUOTA_BYTES` | no | `524288000` (500 MB) | bytes |
| `TRUST_PROXY_HEADERS` | no | `False` | `True` only behind the CloudDrop Nginx: then throttling and the activity log use the Nginx-set `X-Forwarded-For` (see [deploy/README.md](deploy/README.md)) |
| `POSTGRES_DB/USER/PASSWORD` | compose | — | used by `docker-compose.yml` |

## API

All endpoints require a JWT (`Authorization: Bearer <access>`) unless marked public.
Access tokens last 15 minutes, refresh tokens 1 day.

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register/` | public | `{username, email?, password}`; Django password validators apply; password is never returned |
| POST | `/api/auth/token/` | public | `{username, password}` → `{access, refresh}` |
| POST | `/api/auth/token/refresh/` | public | `{refresh}` → `{access}` |
| GET | `/api/auth/me/` | JWT | `{username, storage_used}` (sum of the user's **ready** file sizes) |
| GET | `/api/health/` | public | `SELECT 1`; `200 {"status":"ok"}` or `503 {"status":"unavailable"}` |
| POST | `/api/files/upload-url/` | JWT | `{name, size, content_type}` → `201 {file, upload: {url, fields}, expires_in: 600}` |
| POST | `/api/files/<id>/confirm/` | JWT | checks the object in S3 and marks the file ready; safe to repeat |
| GET | `/api/files/` | JWT | the caller's **ready** files |
| GET | `/api/files/<id>/download-url/` | JWT | ready files only → `{url, expires_in: 120}` |
| DELETE | `/api/files/<id>/` | JWT | deletes the S3 object, then the record → `204` |
| POST | `/api/files/<id>/shares/` | JWT | `{expires_at?, password?, max_downloads?}` → `201` with the link's `token` and `path` (`/s/<token>`); ready files only |
| GET | `/api/files/<id>/shares/` | JWT | the file's links, with `has_password`, never the hash |
| POST | `/api/shares/<id>/revoke/` | JWT | `is_active=false`; repeating it is safe |
| GET | `/api/activity/` | JWT | the caller's activity, newest first, paginated (`?page=`, `?page_size=` up to 100) |
| GET | `/api/public/<token>/` | public, throttled | `{name, size, password_required, expires_at}` |
| POST | `/api/public/<token>/download/` | public, throttled | `{password?}` → `{url, expires_in: 120}` |

A file or share link belonging to another user always returns `404`, exactly like a
missing one.

Example:

```bash
curl -s http://127.0.0.1:8000/api/health/
curl -s -H 'Content-Type: application/json' \
  -d '{"username":"demo","password":"<strong password>"}' http://127.0.0.1:8000/api/auth/register/
curl -s -H 'Content-Type: application/json' \
  -d '{"username":"demo","password":"<strong password>"}' http://127.0.0.1:8000/api/auth/token/
curl -s -H 'Authorization: Bearer <access>' http://127.0.0.1:8000/api/auth/me/
```

## File upload flow

File bytes go browser ↔ S3 directly; Django never sees them.

1. `POST /api/files/upload-url/`. Validates `size` (1 … `MAX_FILE_SIZE`) and
   `content_type` (`type/subtype`). In one transaction it locks the user's row
   (`select_for_update`), sums **ready + pending** sizes, enforces
   `USER_QUOTA_BYTES` and creates a `pending` File. The object key is
   `users/<user_id>/<file_id>` and never contains the filename. The response holds a
   presigned POST valid for 600 s whose policy pins the bucket, the key, a fixed
   `Content-Type`, and `content-length-range` equal to the declared size.
2. The browser POSTs the form `fields` plus the file (last field) to `upload.url`.
3. `POST /api/files/<id>/confirm/`. `head_object`: missing object → `400` (file stays
   pending); size differs from the declared size → object and record deleted, `400`;
   otherwise marked `ready` and an `upload` activity is logged. Confirming an
   already-ready file returns `200` without logging again.
4. `GET /api/files/<id>/download-url/` returns a presigned GET valid for 120 s with
   `Content-Disposition: attachment; filename="<ascii fallback>"; filename*=UTF-8''<RFC 5987>`
   and logs `download`.
5. `DELETE /api/files/<id>/` deletes the S3 object first. If S3 fails, the record is
   kept and the API returns `502` so the user can retry. On success it logs `delete`
   and removes the record (the activity log keeps the file name).

S3 errors return `502 {"detail": "Storage service error. Please try again."}`; the
details go to the server log only.

### Cleaning up abandoned uploads

Pending files whose upload never got confirmed still count toward the quota. Remove
the ones older than one hour (record and object) with:

```bash
.venv/bin/python manage.py cleanup_pending            # --dry-run to preview
```

Schedule it (cron, systemd timer or ECS scheduled task) every 15–60 minutes. It
exits non-zero if any object could not be deleted; those records are kept and
retried on the next run.

### S3 bucket requirements

The CloudFormation template in [`deploy/storage.yml`](deploy/storage.yml) creates all of
this; see [`deploy/README.md`](deploy/README.md) for the step-by-step setup.


- Block Public Access on; no public bucket policy. All access goes through
  presigned URLs.
- The server's credentials need `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject`
  on `arn:aws:s3:::<bucket>/users/*`. `HeadObject` is authorised by
  `s3:GetObject`; add `s3:ListBucket` on the bucket so a missing object returns
  404 instead of 403.
- When the frontend uploads from a browser, the bucket needs a CORS rule allowing
  `POST` and `GET` from the frontend origin.

### Smoke test against real S3

With the server running locally against a real bucket (for example
`AWS_PROFILE=clouddrop-dev`):

```bash
.venv/bin/python scripts/smoke_test.py --base-url http://127.0.0.1:8000
```

It registers a random user, uploads a small file through the presigned POST,
confirms it, downloads it and compares the bytes, checks that the unsigned object URL
returns `403`, deletes it, and prints `PASS`/`FAIL` per step. It never prints tokens,
passwords or signed URLs. The script needs no AWS credentials itself. It leaves the
random test user in the database.

## Sharing

An owner creates a link for a **ready** file; anyone holding the link can download it
until it expires, is revoked, or runs out of downloads.

- **Token:** `secrets.token_urlsafe(32)` (256 bits). The frontend page is `/s/<token>`; the
  API returns the `path`, the frontend will serve it.
- **Password (optional):** stored with Django's `make_password`; never returned, never
  logged. A blank password is rejected (`400`) so an "open" link cannot be created by
  accident. Failed attempts return `403` and log `share_password_failed`.
- **Limits:** `expires_at` must be in the future; `max_downloads` must be at least 1.
- **Public lookups never reveal why a link is unusable.** Unknown, revoked, expired and
  not-ready links all return the same `404 {"detail": "Not found."}`. Responses never
  include the owner's name or email, ids or counters.
- **Download counting is one atomic SQL `UPDATE`:**
  `... SET download_count = download_count + 1 WHERE id = ? AND is_active AND (expires_at
  IS NULL OR expires_at > now) AND (max_downloads IS NULL OR download_count <
  max_downloads)`. If it changes no row the answer is `410 Gone`. There is no
  read-then-write step, so concurrent visitors cannot exceed the limit; a threaded test
  against PostgreSQL proves 20 simultaneous requests on a limit of 5 produce exactly 5
  downloads.
- **Order of checks on download:** link usable → password (`403`) → limit (`410`) → sign
  a 120 s URL → log `share_download`. The password is checked first so a visitor without
  it cannot learn whether the limit is used up. Wrong passwords never count as downloads.
  If signing fails the whole step rolls back, so an S3 error never burns a download.
- **Activity:** `GET /api/activity/` returns the caller's own actions plus anonymous
  visitor events (`share_download`, `share_password_failed`) on the caller's files.
  Event types: `upload`, `download`, `delete`, `share_created`, `share_revoked`,
  `share_download`, `share_password_failed`. Rows keep a `file_name` snapshot, so they
  survive deleting the file. One limit: visitor events on a file lose their link to the
  owner once the file is deleted (they stay in the table but leave the owner's feed).
  `ip_address` is `REMOTE_ADDR` only for now.

## Rate limiting

DRF `ScopedRateThrottle`, **10 requests per minute per client IP** for each scope:

| Scope | Endpoints |
|---|---|
| `public` | `GET /api/public/<token>/` and `POST /api/public/<token>/download/` (one shared allowance) |
| `auth` | `POST /api/auth/register/` and `POST /api/auth/token/` (one shared allowance) |

Over the limit returns `429` with a `Retry-After` header. Notes:

- **The counters live in Django's default cache, `LocMemCache`, which is per process.**
  Each gunicorn worker (the image runs 2) and each container counts separately, so the
  real limit is roughly 10 × the number of processes. A shared cache (Redis) is future
  work and fixes this.
- `NUM_PROXIES = 0`: clients are identified by `REMOTE_ADDR` only. `X-Forwarded-For` is
  ignored because any client can forge it to dodge the limit. When Nginx is added, every
  request will come from the proxy's address, so set `NUM_PROXIES` to the real proxy
  count (and make Nginx overwrite the header) at the same time.
- Tests clear the cache before each test; the concurrency test lifts the limit for itself.

## Data model

- `accounts.User`: custom `AbstractUser` (set before the first migration).
- `files.File`: UUID pk, owner, original_name, unique s3_key, size, content_type,
  status `pending`/`ready`, created_at.
- `sharing.ShareLink`: UUID pk, file (cascade), unique token, optional password hash,
  expiry, download limit and count, active flag.
- `sharing.ActivityLog`: user, file and share_link are nullable `SET_NULL` with a
  `file_name` snapshot, so history survives file deletion. `user` is empty for anonymous
  visitors of a public link.

## Docker images and production

Production runs two backend containers behind an Nginx container that also serves the
React build. Images, Nginx config, the Compose files, local testing, failover and update
measurements, and known limitations are documented in
[deploy/README.md](deploy/README.md#production-containers-block-6).

```bash
docker build -t clouddrop-backend:dev backend
docker build -f frontend/Dockerfile -t clouddrop-frontend:dev .
```

`python:3.12-slim`, runs as the non-root `app` user, serves with
`gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2`.
No secrets are baked in: everything comes from runtime environment variables,
and `.dockerignore` excludes `.env`, the virtualenv, tests and scripts. The image installs
only `requirements.txt`, so pytest and moto are not in it. In AWS,
give the container an IAM role (task or instance role) instead of keys.
