#!/usr/bin/env bash
# Low-funds watch for the Tirai relay (run from cron until the judging ends; pattern from Mentari's funds.sh).
# Reads the relay address from config/chain.json and the warning line from config/limits.json (relayWarnQor), and the
# balance from the public REST endpoint. Needs no key. One warning through NOTIFY_CMD when the balance drops below the
# line, one info line when it is back above it; nothing while the state does not change; a REST failure changes nothing.
# Overrides (tests): FUNDS_REST, FUNDS_STATE, FUNDS_NOTIFY, FUNDS_LINE.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck disable=SC1091
[ -r "$ROOT/deploy/hos.env" ] && . "$ROOT/deploy/hos.env"
STATE=${FUNDS_STATE:-$ROOT/deploy/.funds-state}
NOTIFY=${FUNDS_NOTIFY:-${NOTIFY_CMD:-}}
send() { [ -n "$NOTIFY" ] && "$NOTIFY" "$1" "$2" >/dev/null 2>&1; return 0; }
out=$(python3 - "$ROOT" <<'PY'
import json, sys, os, urllib.request
root = sys.argv[1]
chain = json.load(open(f"{root}/config/chain.json"))
line = float(os.environ.get("FUNDS_LINE") or json.load(open(f"{root}/config/limits.json"))["relayWarnQor"])
rest = os.environ.get("FUNDS_REST") or chain["rest"]
req = urllib.request.Request(f"{rest}/cosmos/bank/v1beta1/balances/{chain['relay']}/by_denom?denom=uqor",
                             headers={"user-agent": "tirai-funds-watch/1", "accept": "application/json"})
try:
    with urllib.request.urlopen(req, timeout=25) as r:
        qor = int(json.load(r)["balance"]["amount"]) / 1e6
except Exception:
    sys.exit(1)
print(f"{'low' if qor < line else 'ok'} {qor:.2f} {line} {chain['relay']}")
PY
) 2>/dev/null || exit 0
read -r state qor line addr <<<"$out"
prev=$(cat "$STATE" 2>/dev/null || echo ok)
[ "$state" = "$prev" ] && exit 0
echo "$state" > "$STATE"
if [ "$state" = low ]; then
  send "Tirai relay $addr has $qor QOR, below the $line QOR line. The demo pauses itself at the floor in config/limits.json. Fund it from the faucet (dashboard.qorechain.io/faucet) so judges can keep pressing the buttons." warn
else
  send "Tirai relay is back above $line QOR ($qor QOR)." info
fi
