#!/bin/bash
# Runs on the server as root (sent by deploy/deploy.sh). Argument: download link for frontend.tgz.
# Installs into a new folder, then swaps it in, so the site is only down for the restart.
# The previous version is kept in frontend.prev for a quick manual rollback.
set -euo pipefail
URL="$1"
BASE=/home/ubuntu/fairlight
APP=$BASE/frontend
NEW=$BASE/frontend.new
NODE=/opt/node24

if [ ! -x $NODE/bin/node ]; then
  F=$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | grep -o 'node-v[0-9.]*-linux-arm64.tar.xz' | head -1)
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/$F" -o /tmp/node.tar.xz
  mkdir -p $NODE && tar -xJf /tmp/node.tar.xz -C $NODE --strip-components=1 && rm /tmp/node.tar.xz
fi

rm -rf "$NEW" && sudo -u ubuntu mkdir -p "$NEW"
curl -fsSL "$URL" -o /tmp/frontend.tgz
sudo -u ubuntu tar -xzf /tmp/frontend.tgz -C "$NEW"
rm -f /tmp/frontend.tgz
echo "Deploying frontend $(cat "$NEW/VERSION")"
cd "$NEW" && sudo -u ubuntu -H env PATH=$NODE/bin:$PATH npm ci --no-audit --no-fund 2>&1 | grep -vi "npm notice" | tail -2

cat >/etc/systemd/system/fairlight-web.service <<EOF
[Unit]
Description=Fairlight Value website (Next.js)
After=network-online.target fairlight-api.service

[Service]
User=ubuntu
WorkingDirectory=$APP
Environment=PATH=$NODE/bin:/usr/bin:/bin
Environment=NODE_ENV=production
Environment=API_URL=http://127.0.0.1:8010
ExecStart=$NODE/bin/node $APP/node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3010
Restart=always
RestartSec=5
MemoryHigh=400M
MemoryMax=600M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable fairlight-web >/dev/null 2>&1

rm -rf "$BASE/frontend.prev"
[ -d "$APP" ] && mv "$APP" "$BASE/frontend.prev"
mv "$NEW" "$APP"
systemctl restart fairlight-web

for i in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3010/)" = 200 ] && { echo "Website is up"; exit 0; }
  sleep 2
done
echo "Website did not come up. Last log lines:"
journalctl -u fairlight-web -n 30 --no-pager
echo "To roll back: mv $APP $APP.bad && mv $BASE/frontend.prev $APP && systemctl restart fairlight-web"
exit 1
