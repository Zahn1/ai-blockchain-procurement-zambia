#!/usr/bin/env bash
# Starts the whole prototype in Docker: the Fabric network (test-network containers), then PostgreSQL, IPFS, the AI
# service, Mailpit, the back end and the front end from infra/docker-compose.yml (profile "app").
# The same system as scripts/start.sh (authenticator code on, presentation mode off), without Node or Python on the host.
#   scripts/start-docker.sh           build if needed and start
#   scripts/start-docker.sh --build   rebuild the images first (after a code change)
#   scripts/start-docker.sh --no-code for a demonstration: the password alone signs in (no authenticator code)
#   scripts/start-docker.sh stop      stop the application containers (data is kept)
# Flags can be combined, e.g. --build --no-code. Without --no-code the authenticator code is always asked for.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
COMPOSE=(docker compose -f "$ROOT/infra/docker-compose.yml" --profile app)

if [ "${1:-}" = stop ]; then "${COMPOSE[@]}" stop ai mailpit backend web; exit 0; fi

printf '\n== Docker (Colima)\n'
if colima status >/dev/null 2>&1; then echo "Colima already running"; else colima start --dns 1.1.1.1 --dns 8.8.8.8; fi
docker context use colima >/dev/null 2>&1

printf '\n== Fabric network: certificate authorities, orderer and the ZPPA and OAG peers\n'
docker start ca_zppa ca_oag ca_orderer orderer.example.com peer0.zppa.example.com peer0.oag.example.com >/dev/null && echo "started"

printf '\n== Stopping the services started on this Mac by start.sh or start-demo.sh (they use the same ports)\n'
"$ROOT/scripts/stop-demo.sh"
for port in 3000 8026 8088; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | grep -qv -e com.docke -e limactl -e ssh -e COMMAND; then
    echo "Port $port is still used by another program:"; lsof -nP -iTCP:"$port" -sTCP:LISTEN | tail -n +2; exit 1
  fi
done

printf '\n== Containers\n'
build=(); export TWO_FACTOR=on
for arg in "$@"; do
  case "$arg" in
    --build) build=(--build) ;;
    --no-code) TWO_FACTOR=off ;;
  esac
done
if [ "$TWO_FACTOR" = off ]; then
  printf '!! Demonstration setting: the password alone signs in (no authenticator code).\n!! Do not share this version through the tunnel. Restart without --no-code to switch the code back on.\n'
fi
"${COMPOSE[@]}" up -d ${build[@]+"${build[@]}"} 2>&1 | grep -vE '^\s*$' | tail -8

printf '\n== Checking\n'
wait_for() { for _ in $(seq 1 90); do curl -fs -m 5 -o /dev/null "$2" && { echo "  ok   $1"; return 0; }; sleep 2; done; echo "  FAIL $1 ($2)"; return 1; }
ok=0
wait_for "Back end and ledger" http://localhost:3000/api/tenders || ok=1
wait_for "Front end" http://localhost:8088/ || ok=1
wait_for "Front end to back end" http://localhost:8088/api/public/summary || ok=1
wait_for "Mailpit inbox" http://127.0.0.1:8026/ || ok=1
if [ $ok -eq 0 ]; then
  printf '\nReady.\n  Prototype:      http://localhost:8088\n  Public portal:  http://localhost:8088/public\n  E-mail inbox:   http://127.0.0.1:8026\n  Logs:           docker compose -f infra/docker-compose.yml --profile app logs -f backend\n'
  [ "$TWO_FACTOR" = on ] && printf '  Share it:       scripts/share.sh docker\n'
else
  printf '\nSomething did not start. See: docker compose -f infra/docker-compose.yml --profile app logs\n'; exit 1
fi
