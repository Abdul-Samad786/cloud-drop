#!/usr/bin/env bash
# Write CloudDrop's production settings to SSM Parameter Store under /clouddrop/<env>/.
# Run on an admin machine with AWS credentials, AFTER the infra stack exists:
#
#   ./deploy/put-params.sh --region ap-southeast-2 [--env prod]
#
# Secrets never appear on the command line, in the terminal or in shell history:
#   - SECRET_KEY is generated locally and never echoed
#   - the DB password is read with "read -s"
#   - values reach the AWS CLI through a private temp file (mode 600, deleted right away), not as
#     arguments (other users can see arguments in ps). AWS CLI v2 cannot read --cli-input-json
#     from /dev/stdin, so a file is used.
set -euo pipefail
set +x # never trace: a trace would print secrets
umask 077
export AWS_PAGER="" # never open a pager; it would stall the script
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

usage() {
  echo "usage: $0 --region <aws-region> [--env <name>]" >&2
  exit 2
}

REGION=""
ENV_NAME="prod"
while [ $# -gt 0 ]; do
  case "$1" in
    --region) REGION="${2:-}"; shift 2 ;;
    --env) ENV_NAME="${2:-}"; shift 2 ;;
    -h | --help) usage ;;
    *) echo "unknown argument: $1" >&2; usage ;;
  esac
done

# An explicit region is required on purpose: AWS_REGION or a profile default could silently
# write to the wrong region.
[ -n "$REGION" ] || { echo "error: --region is required (no default)" >&2; usage; }
[[ "$REGION" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]$ ]] || { echo "error: '$REGION' does not look like a region" >&2; exit 2; }
[[ "$ENV_NAME" =~ ^[a-z][a-z0-9-]{1,15}$ ]] || { echo "error: invalid --env" >&2; exit 2; }

for cmd in aws python3; do
  command -v "$cmd" >/dev/null || { echo "error: $cmd is required" >&2; exit 1; }
done

PREFIX="/clouddrop/${ENV_NAME}"
echo "Writing parameters under ${PREFIX}/ in ${REGION}."
echo "Values from the infra stack outputs (ElasticIp, DbEndpoint) and the storage stack (BucketName):"

read -r -p "Elastic IP: " ELASTIC_IP
[[ "$ELASTIC_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "error: not an IPv4 address" >&2; exit 1; }

read -r -p "RDS endpoint (DbEndpoint output): " DB_ENDPOINT
[[ "$DB_ENDPOINT" =~ ^[a-z0-9.-]+\.rds\.amazonaws\.com$ ]] || { echo "error: not an RDS endpoint" >&2; exit 1; }

read -r -p "S3 bucket name: " BUCKET
[[ "$BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo "error: invalid bucket name" >&2; exit 1; }

read -r -s -p "RDS master password (input hidden): " DB_PASSWORD
echo
[ "${#DB_PASSWORD}" -ge 20 ] || { echo "error: the password is shorter than 20 characters" >&2; exit 1; }

# SECRET_KEY: generated here, never printed.
if SECRET_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(50))' 2>/dev/null)"; then :; else
  SECRET_KEY="$(openssl rand -base64 48 | tr -d '\n')"
fi

# Percent-encode the password for the URL; it goes to python on stdin, never as an argument.
DB_PASSWORD_URL="$(printf '%s' "$DB_PASSWORD" | python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.stdin.read(), safe=""))')"
DATABASE_URL="postgres://clouddrop_admin:${DB_PASSWORD_URL}@${DB_ENDPOINT}:5432/clouddrop?sslmode=require"
unset DB_PASSWORD DB_PASSWORD_URL

# put NAME TYPE: the value is read from stdin, written as a request file only this user can read,
# sent to the AWS CLI and the file deleted immediately.
put() {
  local name="$1" type="$2" request="${WORKDIR}/request.json"
  python3 -c '
import json, sys
print(json.dumps({"Name": sys.argv[1], "Type": sys.argv[2], "Value": sys.stdin.read(),
                  "Overwrite": True, "Tier": "Standard"}))' "${PREFIX}/${name}" "$type" >"$request"
  aws ssm put-parameter --region "$REGION" --cli-input-json "file://${request}" >/dev/null
  rm -f "$request"
  echo "  wrote ${PREFIX}/${name} (${type})"
}

printf '%s' "$SECRET_KEY" | put SECRET_KEY SecureString
printf '%s' "$DATABASE_URL" | put DATABASE_URL SecureString
unset SECRET_KEY DATABASE_URL
# The container health check calls http://localhost, so localhost must be allowed too.
printf '%s' "${ELASTIC_IP},localhost" | put ALLOWED_HOSTS String
printf '%s' "$BUCKET" | put AWS_STORAGE_BUCKET String
printf '%s' "$REGION" | put AWS_REGION String
printf '%s' "true" | put TRUST_PROXY_HEADERS String
printf '%s' "False" | put DEBUG String
printf '%s' "52428800" | put MAX_FILE_SIZE String
printf '%s' "524288000" | put USER_QUOTA_BYTES String

echo "Done. Parameter names now under ${PREFIX}/ (values not shown):"
aws ssm get-parameters-by-path --region "$REGION" --path "${PREFIX}/" \
  --query 'Parameters[].Name' --output text | tr '\t' '\n' | sed 's/^/  /'
