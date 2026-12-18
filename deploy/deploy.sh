#!/usr/bin/env bash
# Deploy CloudDrop on the EC2 host. Run as root (e.g. "sudo" in an SSM session):
#
#   sudo /opt/clouddrop/deploy.sh <image-tag>     # or: IMAGE_TAG=<tag> sudo -E /opt/clouddrop/deploy.sh
#   sudo /opt/clouddrop/deploy.sh rollback        # redeploy the last tag that passed the health check
#
# Steps: settings from Parameter Store -> /opt/clouddrop/.env (mode 600, never printed) ->
# ECR login -> pull both images -> one-off migration (a failure aborts before anything changes) ->
# docker compose up -d -> poll /api/health/ for up to 60 s -> record the tag as last good.
#
# Not zero-downtime: "compose up -d" recreates the containers, so the site is briefly unavailable
# (about 8 s in local measurements; see deploy/README.md).
set -euo pipefail
umask 077
export AWS_PAGER="" # never open a pager; it would stall the script

APP_DIR=/opt/clouddrop
COMPOSE_FILE="${APP_DIR}/docker-compose.prod.yml"
ENV_FILE="${APP_DIR}/.env"
LAST_GOOD="${APP_DIR}/last_good_tag"
ENV_NAME="${CLOUDDROP_ENV:-prod}"
HEALTH_URL="http://localhost/api/health/"
HEALTH_TIMEOUT=60

log() { echo "[deploy $(date +%H:%M:%S)] $*"; }
die() { echo "[deploy] ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root (sudo)"
[ -f "$COMPOSE_FILE" ] || die "missing $COMPOSE_FILE (copy it from the repo first)"
for cmd in aws docker jq curl; do command -v "$cmd" >/dev/null || die "$cmd is not installed"; done

# One deploy at a time.
exec 9>"${APP_DIR}/.deploy.lock"
flock -n 9 || die "another deploy is running"

# --- what to deploy ---------------------------------------------------------------------
MODE="deploy"
if [ "${1:-}" = "rollback" ]; then
  MODE="rollback"
  [ -s "$LAST_GOOD" ] || die "no $LAST_GOOD yet: nothing to roll back to"
  IMAGE_TAG="$(cat "$LAST_GOOD")"
elif [ -n "${1:-}" ]; then
  IMAGE_TAG="$1"
fi
[ -n "${IMAGE_TAG:-}" ] || die "usage: $0 <image-tag> | rollback   (or set IMAGE_TAG)"
[[ "$IMAGE_TAG" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "invalid image tag"

# --- region and registry from instance metadata (IMDSv2) ---------------------------------
IMDS_TOKEN="$(curl -fsS -X PUT http://169.254.169.254/latest/api/token \
  -H 'X-aws-ec2-metadata-token-ttl-seconds: 120')"
IDENTITY="$(curl -fsS -H "X-aws-ec2-metadata-token: ${IMDS_TOKEN}" \
  http://169.254.169.254/latest/dynamic/instance-identity/document)"
REGION="$(jq -r .region <<<"$IDENTITY")"
ACCOUNT_ID="$(jq -r .accountId <<<"$IDENTITY")"
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"
export ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"
export IMAGE_TAG
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

log "${MODE}: tag ${IMAGE_TAG} from ${ECR_REGISTRY} (${REGION})"

# --- settings: Parameter Store -> .env (never printed) --------------------------------------
TMP_ENV="$(mktemp "${APP_DIR}/.env.XXXXXX")"
trap 'rm -f "$TMP_ENV"' EXIT
aws ssm get-parameters-by-path --path "/clouddrop/${ENV_NAME}/" --with-decryption \
  --query 'Parameters[].[Name,Value]' --output json |
  jq -r '.[] | "\(.[0] | split("/") | last)=\(.[1])"' >"$TMP_ENV"
for key in SECRET_KEY DATABASE_URL ALLOWED_HOSTS AWS_STORAGE_BUCKET AWS_REGION TRUST_PROXY_HEADERS DEBUG; do
  grep -q "^${key}=" "$TMP_ENV" || die "Parameter Store is missing /clouddrop/${ENV_NAME}/${key} (run put-params.sh)"
done
chmod 600 "$TMP_ENV"
mv -f "$TMP_ENV" "$ENV_FILE"
log "wrote ${ENV_FILE} ($(wc -l <"$ENV_FILE") settings, values not shown)"

# --- images -------------------------------------------------------------------------------
aws ecr get-login-password | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
log "logged in to ECR"
compose pull --quiet
log "pulled clouddrop-backend:${IMAGE_TAG} and clouddrop-frontend:${IMAGE_TAG}"

# --- migrations (one-off container; running containers are untouched if this fails) ---------------
if [ "$MODE" = "deploy" ]; then
  log "running migrations"
  compose run --rm --no-deps backend1 python manage.py migrate --noinput ||
    die "migration failed: deploy aborted, running containers were not changed"
else
  log "rollback: skipping migrations (schema changes are not reversed; the old code must work with the current schema)"
fi

# --- start the new version ---------------------------------------------------------------------
compose up -d --remove-orphans
log "containers started; waiting up to ${HEALTH_TIMEOUT}s for ${HEALTH_URL}"

deadline=$((SECONDS + HEALTH_TIMEOUT))
until curl -fsS -m 3 -o /dev/null "$HEALTH_URL"; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "[deploy] health check FAILED after ${HEALTH_TIMEOUT}s; container status and recent logs:" >&2
    compose ps >&2 || true
    compose logs --no-color --tail=60 >&2 || true
    echo "[deploy] ${LAST_GOOD} left unchanged ($(cat "$LAST_GOOD" 2>/dev/null || echo none))." >&2
    echo "[deploy] To go back: sudo $0 rollback" >&2
    exit 1
  fi
  sleep 2
done

printf '%s\n' "$IMAGE_TAG" >"${LAST_GOOD}.tmp"
mv -f "${LAST_GOOD}.tmp" "$LAST_GOOD"
log "healthy. ${IMAGE_TAG} recorded in ${LAST_GOOD}"
