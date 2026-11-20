#!/usr/bin/env bash
# Starts the whole prototype with the secure settings (audit S8): the authenticator code is asked for at every sign-in
# and presentation mode is off. Otherwise the same as scripts/start-demo.sh, which it runs. Final Chapter 4 evidence
# is captured this way. Note that a back end already running keeps its settings: stop it first (scripts/stop-demo.sh).
BACKEND_SETTINGS="DEMO_MODE=off TWO_FACTOR=on TRUST_PROXY=loopback" exec "$(cd "$(dirname "$0")" && pwd)/start-demo.sh" "$@"
