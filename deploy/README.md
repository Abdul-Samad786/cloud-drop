# CloudDrop AWS setup (storage)

[`storage.yml`](storage.yml) is a CloudFormation template that creates everything the
backend's file API needs in S3:

| Resource | What it is |
|---|---|
| `FilesBucket` | Private bucket `clouddrop-<env>-<account>-<region>`: Block Public Access (all four), SSE-S3 encryption, bucket-owner-enforced ownership, CORS for the frontend origins, incomplete multipart uploads aborted after 1 day. `DeletionPolicy: Retain`, so deleting the stack never deletes user files. No versioning, because deleting a file must really delete it. |
| `FilesBucketPolicy` | Denies plain HTTP and TLS older than 1.2. |
| `AppAccessPolicy` | Least-privilege IAM policy: `PutObject`/`GetObject`/`DeleteObject` on `users/*`, plus `ListBucket` so a missing object returns 404 (confirm → 400) rather than 403 (confirm → 502). |
| `DevUser` | Optional (`CreateDevUser=true`): an IAM user with that policy for local development. The template creates **no access keys**; you create one by hand. |
| `AppRoleName` (parameter) | Optional: name of an existing IAM role to attach `AppAccessPolicy` to, such as a dev assume-role profile's role, an ECS task role or an instance role. |

Nothing here is deployed automatically. You run every command below yourself.
Cost for dev usage is a few cents a month.

## 1. Prerequisites

- AWS CLI v2.
- A profile with permission to create S3, IAM and CloudFormation resources. It's
  written `<admin-profile>` below; replace it with yours.

## 2. Deploy the stack

```bash
aws cloudformation deploy \
  --template-file deploy/storage.yml \
  --stack-name clouddrop-storage-dev \
  --parameter-overrides Environment=dev \
  --capabilities CAPABILITY_IAM \
  --region ap-southeast-2 \
  --profile <admin-profile>
```

If your backend profile assumes an existing role (a profile with `role_arn` and
`source_profile`), add `AppRoleName=<that role's name>` to `--parameter-overrides` so
the role gets the policy, and skip step 3's access key.

To allow other frontend origins, add for example
`AllowedOrigins=http://localhost:5173,https://app.example.com` to
`--parameter-overrides`. Wildcards are deliberately not used.

Read the outputs:

```bash
aws cloudformation describe-stacks --stack-name clouddrop-storage-dev \
  --region ap-southeast-2 --profile <admin-profile> \
  --query "Stacks[0].Outputs" --output table
```

You'll get `BucketName`, `BucketRegion`, `AppAccessPolicyArn` and `DevUserName`.

## 3. Create the `clouddrop-dev` profile

(Skip this if you used `AppRoleName` with an assume-role profile.)

1. In the IAM console, open **Users → `<DevUserName>` → Security credentials → Create
   access key** and choose "Local code". The console shows the secret only once.
2. Store it as a profile:

   ```bash
   aws configure --profile clouddrop-dev
   # region: ap-southeast-2, output: json
   ```

3. Check it:

   ```bash
   aws sts get-caller-identity --profile clouddrop-dev
   ```

Never put the key in `.env`, the repo or chat. It lives only in `~/.aws/credentials`.

## 4. Point the backend at the bucket

In the repo-root `.env` (never committed):

```
AWS_STORAGE_BUCKET=<BucketName output>
AWS_REGION=ap-southeast-2
AWS_PROFILE=clouddrop-dev
```

Don't put a space after `=`. Settings now trim it, but other tools reading the same file may not.

`AWS_PROFILE` works for `manage.py runserver` on your machine only. A Docker container
has no `~/.aws`, so remove that line (or mount `~/.aws` read-only) when running the image.
In AWS, attach `AppAccessPolicyArn` to the task or instance role and set no profile.

## 5. Run the smoke test

```bash
cd backend
.venv/bin/python manage.py runserver            # terminal 1
.venv/bin/python scripts/smoke_test.py          # terminal 2
```

Every step should print `PASS`, ending with `RESULT: PASS`. Last verified against the dev
stack on 2026-12-18: all 9 steps passed. Separately, S3 rejected uploads one byte over
(`EntityTooLarge`) and under (`EntityTooSmall`) the declared size, and with a different
Content-Type (`AccessDenied`). This is the first time the
upload size limit and the 403 on unsigned URLs are proven against real S3.

| Failing step | Likely cause |
|---|---|
| upload bytes directly to S3 (403) | Clock skew on your machine, wrong bucket name, or the profile lacks `s3:PutObject` |
| confirm upload (502) | Profile lacks `s3:ListBucket`, so HeadObject returns 403 |
| request presigned upload (502) | `AWS_PROFILE` not found or no credentials. Check the server log |
| unsigned object URL returns 403 (gets 200) | The bucket is public. Check Block Public Access |

## Teardown

```bash
aws cloudformation delete-stack --stack-name clouddrop-storage-dev \
  --region ap-southeast-2 --profile <admin-profile>
```

Delete the dev user's access key in IAM first, or the user can't be removed. The bucket
is **retained** on purpose; if you really want it gone, empty and delete it yourself in
the S3 console.

## Production

Deploy a separate stack with `Environment=prod`, `CreateDevUser=false` and your real
`AllowedOrigins`, then attach `AppAccessPolicyArn` to the role your backend runs under.
No long-lived keys.

---

# Production containers (Block 6)

Two images and one Compose file run CloudDrop on a single host:

```
                 port 80
 browser ──────► nginx (clouddrop-frontend image)
                  ├─ /            React build (static files)
                  ├─ /admin/      404 (not exposed)
                  └─ /api/  ───►  upstream: backend1:8000, backend2:8000
                                  (clouddrop-backend image, gunicorn, 2 workers each)
                                          │
                                          ├─► PostgreSQL (RDS in production)
 browser ◄────── presigned URLs ─────────►└─► S3 (file bytes never pass through nginx or Django)
```

| File | What it is |
|---|---|
| [`backend/Dockerfile`](../backend/Dockerfile) | `python:3.12-slim`, runtime deps only (`requirements.txt`), non-root `app` user, code owned by root (read-only for the app) |
| [`frontend/Dockerfile`](../frontend/Dockerfile) | stage 1 `node:26-alpine` runs `npm ci` + `npm run build`; stage 2 `nginx:1.31-alpine` serves `dist/` (no Node, no source in the final image) |
| [`nginx/default.conf.template`](../nginx/default.conf.template) | proxy, failover, caching and headers (explained below) |
| [`docker-compose.prod.yml`](docker-compose.prod.yml) | production: `backend1`, `backend2`, `nginx`; CloudWatch logs; env from `/opt/clouddrop/.env` |
| [`docker-compose.local.yml`](docker-compose.local.yml) | override for a laptop: local Postgres, local images, local logs, `deploy/local.env` |

## Build the images

```bash
docker build -t clouddrop-backend:<tag> backend
docker build -f frontend/Dockerfile -t clouddrop-frontend:<tag> .   # context = repo root
```

Measured here: backend image 212 MB (290 MB before test tools were split out), frontend
image 69 MB. `pip list` in the backend image shows no pytest, pytest-django or moto.

## How Nginx is set up, and why

- **Two backends, failover.** `upstream` lists `backend1:8000` and `backend2:8000`
  with `max_fails=2 fail_timeout=10s`: after two failed attempts in 10 s a backend is
  skipped for 10 s. `proxy_next_upstream error timeout http_502 http_503 http_504`
  moves a request to the other backend when the first can't be reached.
- **POST is never sent twice.** `non_idempotent` is deliberately *not* listed, so Nginx
  never re-sends a POST/PATCH once it reached a backend. It only moves a POST when the
  first backend couldn't even be connected to (nothing was sent, so nothing can run twice).
- **Starts even if a backend is down.** A plain `server backend1:8000;` is resolved once
  at start-up and Nginx refuses to start if the name is unknown (a stopped container has
  no DNS name). The servers use `resolve` (open source Nginx ≥ 1.27.3) with a `resolver`
  and a shared-memory `zone`, so names are looked up at runtime and re-checked every 10 s.
  The resolver address isn't hard-coded: the config is a template, and the image's
  entrypoint fills `${NGINX_LOCAL_RESOLVERS}` from `/etc/resolv.conf`
  (`NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1` in the Dockerfile; under Docker it becomes
  `127.0.0.11`). **Verified:** started alone with no backends at all, Nginx came up,
  served the app (200), and answered `/api/health/` with a JSON 502.
- **Client IP headers.** `X-Forwarded-For` is *set* to `$remote_addr`, never appended,
  so anything the client sent is discarded. `X-Forwarded-Proto` and `Host` are forwarded.
  The backend only trusts these with `TRUST_PROXY_HEADERS=true` (see below).
- **Caching.** `/assets/*` (content-hashed by Vite) is cached for a year
  (`immutable`); `index.html` is `no-cache` so a new release is picked up immediately.
  Unknown paths fall back to `index.html` for React Router.
- **Hardening.** `/admin` and `/admin/*` return 404. `client_max_body_size 1m` (uploads go
  to S3; a 2 MB body gets 413). `server_tokens off`. Timeouts: connect 3 s, read/send
  30 s, client header/body 15 s. Security headers (in `nginx/security-headers.conf`, included
  in every location that sets its own headers, because Nginx drops inherited
  `add_header` lines otherwise): CSP (`connect-src` allows S3 for uploads),
  `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy no-referrer` (share links carry their
  token in the URL), `Permissions-Policy`, COOP. HSTS is ready but commented out until
  HTTPS exists.
- **No backend reachable** gives a JSON body, not Nginx's HTML page:
  `{"detail": "The service is temporarily unavailable. Please try again shortly."}`.

## Client IPs: `TRUST_PROXY_HEADERS`

Behind Nginx every request arrives from Nginx's address. With
`TRUST_PROXY_HEADERS=true` the backend uses the (Nginx-set) `X-Forwarded-For` value for
throttling (`NUM_PROXIES=1`) and for `ActivityLog.ip_address`, and honours
`X-Forwarded-Proto` for `request.is_secure()`. Keep it **false** anywhere the backend can be
reached directly (e.g. `runserver`), or clients could forge their IP.

Verified through Nginx (laptop = `172.30.0.1`, Nginx container = `172.30.0.5`):
the laptop sent 60 requests, each with a different forged `X-Forwarded-For`, and was
throttled (first 429 at request 19); a second client (`172.30.0.6`) sent requests right
after and got normal responses. A wrong share password sent by `172.30.0.6` with a forged
`X-Forwarded-For: 9.9.9.9` was logged with `ip_address = 172.30.0.6`.

## Production (one host)

On the host, `/opt/clouddrop/.env` holds the real settings (RDS `DATABASE_URL`, bucket,
`ALLOWED_HOSTS` including `localhost` for the container health check,
`TRUST_PROXY_HEADERS=true`, `DEBUG=False`). AWS credentials come from the instance role,
never from the file. The CloudWatch log group `/clouddrop/prod` must exist first
(`awslogs-create-group` is false); each service writes to its own stream (`backend1`,
`backend2`, `nginx`).

```bash
export ECR_REGISTRY=<account>.dkr.ecr.ap-southeast-2.amazonaws.com IMAGE_TAG=<version>
docker compose -f deploy/docker-compose.prod.yml pull
docker compose -f deploy/docker-compose.prod.yml run --rm backend1 python manage.py migrate
docker compose -f deploy/docker-compose.prod.yml up -d
```

Nothing has been deployed to AWS yet; this block was tested locally only.

## Test the production stack on a laptop

`deploy/local.env` (gitignored) holds random dummy values (no AWS keys,
`TRUST_PROXY_HEADERS=true`, `DEBUG=False`). If it's missing, copy the variable names from
`.env.example`, point `DATABASE_URL` at host `db`, and use random values.

```bash
docker build -t clouddrop-backend:local backend
docker build -f frontend/Dockerfile -t clouddrop-frontend:local .
export IMAGE_TAG=local ECR_REGISTRY=local
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml up -d
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml exec backend1 python manage.py migrate
# app: http://127.0.0.1:8088
docker compose -f deploy/docker-compose.prod.yml -f deploy/docker-compose.local.yml down   # add -v to delete the test database
```

The project is named `clouddrop-localprod` on purpose: the dev database
(`docker-compose.yml` in the repo root) is project `clouddrop` with a service also called
`db`, and sharing the name would make Compose take it over.

## Measured behaviour (local, 10 requests/s to `/api/health/`)

| Situation | Result |
|---|---|
| Stop `backend1` for 16 s, then start it | **317/317 requests OK.** 6 POSTs during the outage got 401 (normal), none 502. The Nginx log shows 3 requests moved from the stopping backend to the other one. |
| Stop both backends | Frontend still served (200). API: the first requests took **6 s** and returned **504** (Nginx still had the old addresses cached and waited 3 s per backend), after that **502 instantly**. Both with the JSON body. |
| **`docker compose up -d` with a new `IMAGE_TAG`** | **Downtime: ~7.9 s, 78 of 174 requests failed** (connection refused/reset, a few 502). Compose stops both backends and Nginx together and starts Nginx only after the new backends are healthy. |
| Rolling: `up -d --no-deps backend1`, wait healthy, same for `backend2`, then `nginx` | Backends: **0 failures** (225 requests, run twice with the same result). Nginx swap: **~0.4 s of failures, 5 of 49 requests**, both runs. |

So: a plain `docker compose up -d` is **not** zero-downtime. Updating backends one at a
time showed no failed requests in these tests, but replacing the Nginx container still
drops connections for about half a second. **This setup is not zero-downtime.**

### Recommended update procedure

```bash
export IMAGE_TAG=<new>
docker compose -f deploy/docker-compose.prod.yml pull
docker compose -f deploy/docker-compose.prod.yml run --rm backend1 python manage.py migrate   # migrations must work with the old code too
for s in backend1 backend2; do
  docker compose -f deploy/docker-compose.prod.yml up -d --no-deps "$s"
  until [ "$(docker inspect -f '{{.State.Health.Status}}' clouddrop-prod-$s-1)" = healthy ]; do sleep 2; done
done
docker compose -f deploy/docker-compose.prod.yml up -d --no-deps nginx   # ~0.5 s blip
```

For real zero-downtime: put a load balancer (ALB) in front of two hosts and replace one
host at a time, or reload Nginx in place instead of recreating its container when only
the config changes.

## Known limitations

- **One host is a single point of failure.** Two backends protect against a crashed
  process, not against the machine, its disk or the Docker daemon going down.
- **Not zero-downtime** (see the measurements). Nginx replacement drops ~0.5 s.
- **Throttling is per process.** Counters live in each gunicorn worker's memory:
  2 backends × 2 workers = 4 separate counters, so the effective limit is up to about
  40/min per IP instead of 10, and requests land on different counters (the laptop's first
  429 came at request 19). A shared Redis cache would fix it.
- **Behind an AWS load balancer** Nginx's `$remote_addr` would be the load balancer.
  The real-IP module (`set_real_ip_from <VPC CIDR>; real_ip_header X-Forwarded-For;`) would
  be needed first; until then don't put an ALB in front without changing the config.
- **No HTTPS yet.** Port 80 only; HSTS is prepared but disabled. TLS would terminate at a
  load balancer or in Nginx with a certificate.
- **Migrations are a manual step** before `up -d`, and must stay compatible with the
  previous version during a rolling update.
- **`cleanup_pending` is not scheduled** in this setup (needs cron or a scheduled task).
- **Health check needs `localhost` in `ALLOWED_HOSTS`.**
- The first API requests after both backends die wait up to 6 s before failing (two 3 s
  connect timeouts); lowering `proxy_connect_timeout` trades this against false failures.
- The Nginx master process runs as root inside its container (workers don't); an
  unprivileged Nginx image would remove that.
