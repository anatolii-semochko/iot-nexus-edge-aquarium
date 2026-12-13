#!/usr/bin/env bash
# Keeps the host's CAN interface inside device-service's network namespace
# (run by ../systemd/nexus-edge-can-attach.service, not by hand - `make
# attach-can-bus` is the manual one-shot).
#
# At boot the containers come up asynchronously, so the first attach is
# retried until device-service runs. After that the script stays running:
# when device-service is recreated or restarts, its namespace dies and the
# interface falls back to the host (2026-11-28, Raspberry Control Board
# prototype: device-service restarted 5 s after the attach and the bus stayed
# dead until a manual attach) - seen here as the interface back in the host
# namespace, and attached again. Both scripts are idempotent.
set -euo pipefail

cd "$(dirname "$0")/.."

CAN_IFACE="${1:-can0}"
CAN_BITRATE="${2:-500000}"
POLL_SECONDS="${CAN_ATTACH_POLL_SECONDS:-5}"

attached=false
while true; do
  # In the host namespace = not attached (yet, or again after a restart).
  if ip link show "$CAN_IFACE" >/dev/null 2>&1; then
    if ./scripts/attach-can-bus.sh "$CAN_IFACE" "$CAN_BITRATE"; then
      attached=true
    elif [ "$attached" = true ]; then
      echo "wait-and-attach-can-bus: re-attach failed, retrying in ${POLL_SECONDS}s..." >&2
    fi
  fi
  sleep "$POLL_SECONDS"
done
