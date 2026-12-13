#!/usr/bin/env bash
# Build on this machine and deploy to the shared-ue1 server through S3 + SSM (no SSH needed).
#
#   deploy/deploy.sh backend     # Python API
#   deploy/deploy.sh frontend    # Next.js website
#   deploy/deploy.sh all         # both (backend first)
#
# Needs: AWS CLI logged in to account 204648514809, Node 20+, tar, python3.
# Override any of these with environment variables:
set -euo pipefail

REGION="${REGION:-us-east-1}"
INSTANCE_ID="${INSTANCE_ID:-i-07a1741a92acd84c8}"   # shared-ue1
BUCKET="${BUCKET:-fairlightvalue-deploy-204648514809}"
SITE_URL="${SITE_URL:-https://fairlight.msn72.com}" # checked after deploy

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

version() {
  local sha
  sha="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
  git -C "$ROOT" diff --quiet HEAD 2>/dev/null || sha="$sha-dirty"
  echo "$sha $(date -u +%Y-%m-%dT%H:%M:%SZ)"
}

# Upload a file to S3 and return a 15-minute download link for the server.
upload() {
  aws s3 cp "$1" "s3://$BUCKET/$2" --quiet --region "$REGION"
  aws s3 presign "s3://$BUCKET/$2" --expires-in 900 --region "$REGION"
}

# Run deploy/remote/<script> on the server with the given arguments, print its output, fail if it failed.
run_remote() {
  local script="$1"; shift
  local params="$WORK/params.json"
  python3 - "$ROOT/deploy/remote/$script" "$@" > "$params" <<'EOF'
import base64, json, shlex, sys
b64 = base64.b64encode(open(sys.argv[1], "rb").read()).decode()
args = sys.argv[2:]
print(json.dumps({
    "commands": [f"echo {b64} | base64 -d > /tmp/fl-deploy.sh",
                 "bash /tmp/fl-deploy.sh " + " ".join(shlex.quote(a) for a in args) + " 2>&1",
                 "rm -f /tmp/fl-deploy.sh"],
    "executionTimeout": ["900"],
}))
EOF
  local cid status
  cid="$(aws ssm send-command --region "$REGION" --instance-ids "$INSTANCE_ID" \
          --document-name AWS-RunShellScript --comment "fairlight $script" \
          --parameters "file://$params" --query Command.CommandId --output text)"
  log "Running $script on the server (SSM $cid) ..."
  for _ in $(seq 1 180); do
    status="$(aws ssm get-command-invocation --region "$REGION" --command-id "$cid" \
              --instance-id "$INSTANCE_ID" --query Status --output text 2>/dev/null || echo Pending)"
    [[ "$status" == Pending || "$status" == InProgress || "$status" == Delayed ]] || break
    sleep 5
  done
  aws ssm get-command-invocation --region "$REGION" --command-id "$cid" --instance-id "$INSTANCE_ID" \
    --query StandardOutputContent --output text | sed 's/^/    /'
  [[ "$status" == Success ]] || die "$script finished with status $status (server log: journalctl -u fairlight-*)"
}

deploy_backend() {
  log "Packaging backend ($(version))"
  version > "$WORK/VERSION"
  # Never ship .env or data/: the server keeps its own settings and database.
  tar -czf "$WORK/backend.tgz" -C "$ROOT" \
      --exclude=.venv --exclude=data --exclude=.env --exclude=__pycache__ --exclude=.pytest_cache \
      backend -C "$WORK" VERSION
  local url; url="$(upload "$WORK/backend.tgz" backend.tgz)"
  run_remote backend.sh "$url"
}

deploy_frontend() {
  log "Building frontend ($(version))"
  ( cd "$ROOT/frontend"
    [[ -d node_modules ]] || npm ci --no-audit --no-fund
    rm -rf .next
    # On the server the website talks to the API on the same machine.
    API_URL=http://127.0.0.1:8010 npm run build )
  version > "$WORK/VERSION"
  tar -czf "$WORK/frontend.tgz" -C "$ROOT/frontend" --exclude=.next/cache \
      .next public package.json package-lock.json next.config.ts -C "$WORK" VERSION
  local url; url="$(upload "$WORK/frontend.tgz" frontend.tgz)"
  run_remote frontend.sh "$url"
}

check_site() {
  log "Checking $SITE_URL"
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$SITE_URL/" || true)"
  [[ "$code" == 200 ]] && log "Site is up ($code)" || die "Site returned $code"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$SITE_URL/api/market?group=kse30" || true)"
  [[ "$code" == 200 ]] && log "API through the site is up ($code)" || die "API returned $code"
}

command -v aws >/dev/null || die "AWS CLI not found"
aws sts get-caller-identity --query Account --output text >/dev/null 2>&1 || die "AWS CLI is not logged in"

case "${1:-}" in
  backend)  deploy_backend ;;
  frontend) deploy_frontend ;;
  all)      deploy_backend; deploy_frontend ;;
  *) echo "Usage: $0 backend|frontend|all"; exit 1 ;;
esac
check_site
log "Done."
