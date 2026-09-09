#!/usr/bin/env bash
# Boot-time wrapper around attach-can-bus.sh (AGENTS_TO_DO.md, 2026-08-28
# "При старті Raspberry не підключається CAN adapter автоматично") - on
# a real reboot, Docker's own `restart: unless-stopped` containers come
# back up asynchronously and take a while (postgres/EdgeX stack
# especially) - attach-can-bus.sh itself just fails fast if
# device-service isn't running yet ("start it first"), so this script
# is the retry loop around it, meant to be invoked once from systemd at
# boot (see ../systemd/nexus-edge-can-attach.service), not by hand -
# `make attach-can-bus` still exists for that (or if this unit somehow
# still lost the race - re-running is always safe, both scripts are
# idempotent, attach-can-bus-root.sh's own first check is exactly
# "already attached? nothing to do").
set -euo pipefail

cd "$(dirname "$0")/.."

CAN_IFACE="${1:-can0}"
CAN_BITRATE="${2:-500000}"
MAX_ATTEMPTS=60
SLEEP_SECONDS=5

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  if ./scripts/attach-can-bus.sh "$CAN_IFACE" "$CAN_BITRATE"; then
    exit 0
  fi
  echo "wait-and-attach-can-bus: attempt $attempt/$MAX_ATTEMPTS failed, retrying in ${SLEEP_SECONDS}s..." >&2
  sleep "$SLEEP_SECONDS"
done

echo "wait-and-attach-can-bus: gave up after $MAX_ATTEMPTS attempts ($((MAX_ATTEMPTS * SLEEP_SECONDS))s) - device-service never came up, or $CAN_IFACE never appeared." >&2
exit 1
