#!/usr/bin/env bash
# Puts the running prototype on the internet through a Cloudflare quick tunnel: builds the front end, serves it on
# 127.0.0.1:4173 (vite preview, which passes /api to the back end on port 3000), and opens a tunnel to it. Prints a
# public https://….trycloudflare.com address, which changes every time this is run. Online only while this Mac is on,
# awake and connected. Nothing on the router is opened.
#   scripts/share.sh          start (the rest of the stack must already be running: scripts/start.sh)
#   scripts/share.sh docker   share the Docker version instead (scripts/start-docker.sh), served by nginx on port 8088
#   scripts/share.sh stop     stop the tunnel and the preview server
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOGS="$ROOT/logs"
mkdir -p "$LOGS"
export PATH="${NVM_DIR:-$HOME/.nvm}/versions/node/v20.20.2/bin:$PATH"

stop() {
  for name in tunnel preview; do
    pidfile="$LOGS/$name.pid"
    if [ -f "$pidfile" ] && kill "$(cat "$pidfile")" 2>/dev/null; then echo "stopped $name"; fi
    rm -f "$pidfile"
  done
}
if [ "${1:-}" = stop ]; then stop; exit 0; fi

command -v cloudflared >/dev/null || { echo "cloudflared is not installed: brew install cloudflared"; exit 1; }
curl -fs -m 10 -o /dev/null -w "%{content_type}" http://localhost:3000/api/tenders 2>/dev/null | grep -q json || { echo "The procurement back end is not answering on port 3000 (another program may be using the port). Start the system first: scripts/start.sh"; exit 1; }

# The back end's settings cannot be read from here reliably, so remind instead of checking
printf 'Reminder: for a public address, start the system with scripts/start.sh (authenticator code on, presentation\nmode off, TRUST_PROXY=loopback so each visitor has their own sign-in limit), not scripts/start-demo.sh.\n\n'

stop >/dev/null
TARGET=http://127.0.0.1:4173
if [ "${1:-}" = docker ]; then
  TARGET=http://127.0.0.1:8088
  curl -fs -m 10 -o /dev/null "$TARGET/" || { echo "The Docker front end is not answering on port 8088. Start it first: scripts/start-docker.sh"; exit 1; }
else
echo "== Building the front end"
(cd "$ROOT/frontend" && npm run build --silent) >"$LOGS/preview-build.log" 2>&1 || { echo "Build failed: see logs/preview-build.log"; exit 1; }

echo "== Serving it on 127.0.0.1:4173"
(cd "$ROOT/frontend" && nohup node node_modules/vite/bin/vite.js preview >"$LOGS/preview.log" 2>&1 & echo $! >"$LOGS/preview.pid")
for _ in $(seq 1 30); do curl -fs -m 5 -o /dev/null http://127.0.0.1:4173/ && break; sleep 1; done
curl -fs -m 5 -o /dev/null http://127.0.0.1:4173/ || { echo "The preview server did not start: see logs/preview.log"; stop; exit 1; }

fi

echo "== Opening the tunnel"
: >"$LOGS/tunnel.log"
nohup cloudflared tunnel --no-autoupdate --protocol http2 --url "$TARGET" >"$LOGS/tunnel.log" 2>&1 & echo $! >"$LOGS/tunnel.pid"
url=""
for _ in $(seq 1 45); do
  url=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOGS/tunnel.log" | head -1)
  [ -n "$url" ] && break; sleep 1
done
[ -n "$url" ] || { echo "No tunnel address after 45 seconds: see logs/tunnel.log"; stop; exit 1; }
for _ in $(seq 1 30); do curl -fs -m 10 -o /dev/null "$url/api/tenders" && break; sleep 2; done

printf '\nOnline.\n  Prototype:      %s\n  Public portal:  %s/public\nStop with: scripts/share.sh stop\n' "$url" "$url"
