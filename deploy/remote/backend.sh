#!/bin/bash
# Runs on the server as root (sent by deploy/deploy.sh). Argument: download link for backend.tgz.
# Keeps backend/.env and backend/data/ (settings and the SQLite database) untouched.
set -euo pipefail
URL="$1"
APP=/home/ubuntu/fairlight
UV=/home/ubuntu/.local/bin/uv
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT

curl -fsSL "$URL" -o "$STAGE/backend.tgz"
tar -xzf "$STAGE/backend.tgz" -C "$STAGE"
echo "Deploying backend $(cat "$STAGE/VERSION")"

if [ ! -x "$UV" ]; then
  sudo -u ubuntu -H bash -c 'curl -LsSf https://astral.sh/uv/install.sh | sh' >/dev/null
fi

sudo -u ubuntu mkdir -p "$APP/backend"
rsync -a --delete --exclude=.env --exclude=data/ --exclude=.venv/ "$STAGE/backend/" "$APP/backend/"
cp "$STAGE/VERSION" "$APP/backend/VERSION"
chown -R ubuntu:ubuntu "$APP/backend"
if [ ! -f "$APP/backend/.env" ]; then
  printf 'ANTHROPIC_API_KEY=\nPSX_SMTP_USER=\nPSX_SMTP_PASSWORD=\nPSX_SITE_URL=https://fairlightvalue.com\n' > "$APP/backend/.env"
  chown ubuntu:ubuntu "$APP/backend/.env"; chmod 600 "$APP/backend/.env"
fi

cd "$APP/backend" && sudo -u ubuntu -H "$UV" sync --no-dev --frozen 2>&1 | tail -2

cat >/etc/systemd/system/fairlight-api.service <<'EOF'
[Unit]
Description=Fairlight Value API
After=network-online.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/fairlight/backend
ExecStart=/home/ubuntu/.local/bin/uv run --no-dev --frozen uvicorn app.main:app --host 127.0.0.1 --port 8010
Restart=always
RestartSec=5
MemoryHigh=800M
MemoryMax=1G

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable fairlight-api >/dev/null 2>&1
systemctl restart fairlight-api

for i in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8010/docs)" = 200 ] && { echo "API is up"; exit 0; }
  sleep 2
done
echo "API did not come up. Last log lines:"
journalctl -u fairlight-api -n 30 --no-pager
exit 1
