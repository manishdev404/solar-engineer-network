#!/usr/bin/env bash
# Sets up one Ubuntu server that runs the backend and the ai service. It can be run again after an update.
# Use: sudo bash deploy/aws/setup.sh DUCKDNS_NAME UI_URL
set -euo pipefail

# About 14 dollars on a t4g.small of AWS. The server then switches itself off. 0: no limit, for a server with a fixed price.
HOURS_LIMIT=${HOURS_LIMIT:-750}

stop() { echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || stop "Run it with sudo."
[ $# = 2 ] || stop "Use: sudo bash deploy/aws/setup.sh DUCKDNS_NAME UI_URL"
NAME=${1%.duckdns.org}
UI_URL=${2%/}
[[ $NAME =~ ^[a-z0-9-]+$ ]] || stop "The DuckDNS name may have only small letters, digits and -."
[[ $UI_URL =~ ^https://[A-Za-z0-9.-]+$ ]] || stop "UI_URL must look like https://your-app.vercel.app"
[[ $HOURS_LIMIT =~ ^[0-9]+$ ]] || stop "HOURS_LIMIT must be a whole number."

APP=$(cd "$(dirname "$0")/../.." && pwd)
OWNER=$(stat -c %U "$APP")
[ "$OWNER" != root ] || stop "The project folder must belong to a normal user, such as ubuntu."
for file in backend/.env ai/.env; do [ -f "$APP/$file" ] || stop "$file is missing. Copy it from your computer first."; done

echo "== Addresses in the .env files"
put() { # file, name, value
  sed -i -e 's/\r$//' -e "/^$2=/d" "$1"
  [ -z "$(tail -c1 "$1")" ] || echo >> "$1"
  echo "$2=$3" >> "$1"
}
put "$APP/backend/.env" PORT 4000
put "$APP/backend/.env" AI_URL http://localhost:4001
put "$APP/backend/.env" UI_URL "$UI_URL"
put "$APP/ai/.env" PORT 4001
put "$APP/ai/.env" BACKEND_URL http://localhost:4000
# These servers have only 2 to 4 GB of memory.
put "$APP/ai/.env" BROWSERS_AT_ONCE 1
put "$APP/ai/.env" COMPANIES_AT_ONCE 4
put "$APP/ai/.env" MAP_MEMORY_MB 300
chown "$OWNER:" "$APP/backend/.env" "$APP/ai/.env"
chmod 600 "$APP/backend/.env" "$APP/ai/.env"

echo "== Extra memory on the disk"
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi
swapon -a

echo "== Node and Caddy"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq curl ca-certificates caddy
if ! node -v 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -yq nodejs
fi

echo "== Packages of the project"
# tsx, which starts the services, is a dev dependency.
sudo -u "$OWNER" -H bash -c 'cd "$1" && npm ci -w shared -w backend -w ai --include=dev --no-audit --no-fund' _ "$APP"

echo "== Address of the server"
mkdir -p /etc/testabc /var/lib/testabc
if [ ! -f /etc/testabc/duckdns ] || ! grep -q "domains=$NAME&" /etc/testabc/duckdns; then
  read -rsp "DuckDNS token (not shown while you paste it, empty: later): " TOKEN || true; echo
  if [ -n "$TOKEN" ]; then
    [[ $TOKEN =~ ^[A-Za-z0-9-]+$ ]] || stop "That is not a DuckDNS token."
    (umask 077; echo "url = \"https://www.duckdns.org/update?domains=$NAME&token=$TOKEN&ip=\"" > /etc/testabc/duckdns)
  fi
fi
if [ ! -f /etc/testabc/duckdns ]; then
  echo "NOTE: Without the token, the address stops working after the server was stopped and started. Run this again to add it."
elif [ "$(curl -fsS -K /etc/testabc/duckdns)" != OK ]; then
  rm -f /etc/testabc/duckdns
  stop "DuckDNS did not accept the name or the token. Run this again."
fi
printf '%s.duckdns.org {\n  reverse_proxy 127.0.0.1:4000\n}\n' "$NAME" > /etc/caddy/Caddyfile

echo "== Services"
for service in backend ai; do
  cat > "/etc/systemd/system/testabc-$service.service" <<UNIT
[Unit]
Description=Test ABC $service
After=network-online.target
Wants=network-online.target

[Service]
User=$OWNER
WorkingDirectory=$APP
ExecStart=/usr/bin/npm start -w $service
Restart=always
RestartSec=5
# If memory runs out and only the browser is ended, the service goes on.
OOMPolicy=continue

[Install]
WantedBy=multi-user.target
UNIT
done

# The address of the server changes after each stop, so DuckDNS is told the new one.
cat > /etc/systemd/system/testabc-address.service <<'UNIT'
[Unit]
Description=Tell DuckDNS the address of this server
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecCondition=/usr/bin/test -f /etc/testabc/duckdns
ExecStart=/usr/bin/curl -fsS -m 30 -K /etc/testabc/duckdns
UNIT
cat > /etc/systemd/system/testabc-address.timer <<'UNIT'
[Timer]
OnBootSec=15s
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT

# The cost limit: it counts the running time over all starts, and switches the server off at the limit.
echo "$HOURS_LIMIT" > /etc/testabc/hours-limit
cat > /usr/local/bin/testabc-hours <<'SCRIPT'
#!/usr/bin/env bash
# Without "count" it only shows the hours.
set -euo pipefail
file=/var/lib/testabc/minutes
minutes=$(cat "$file" 2>/dev/null || echo 0)
limit=$(cat /etc/testabc/hours-limit)
if [ "${1:-}" = count ]; then
  minutes=$((minutes + 10))
  echo "$minutes" > "$file.new"
  mv "$file.new" "$file"
fi
echo "$((minutes / 60)) hours used, limit $limit (0: none)"
if [ "${1:-}" = count ] && [ "$limit" -gt 0 ] && [ "$minutes" -ge $((limit * 60)) ]; then systemctl poweroff; fi
SCRIPT
chmod 755 /usr/local/bin/testabc-hours
cat > /etc/systemd/system/testabc-hours.service <<'UNIT'
[Unit]
Description=Count the running time and stop at the limit

[Service]
Type=oneshot
ExecStart=/usr/local/bin/testabc-hours count
UNIT
cat > /etc/systemd/system/testabc-hours.timer <<'UNIT'
[Timer]
OnBootSec=10min
OnUnitActiveSec=10min

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable -q --now testabc-address.timer testabc-hours.timer
systemctl enable -q testabc-backend testabc-ai caddy
systemctl restart testabc-ai testabc-backend caddy

echo "== Check"
for port in 4000 4001; do
  curl -fsS --retry 30 --retry-delay 2 --retry-all-errors -o /dev/null "http://localhost:$port/health" 2>/dev/null ||
    stop "Port $port does not answer. See: journalctl -u testabc-backend -u testabc-ai -n 50"
done
echo "Both services run. The address is https://$NAME.duckdns.org/health"
testabc-hours
