#!/usr/bin/env bash
# Moves the host's real CAN interface (default can0) into the
# device-service container's own network namespace (AGENTS_TO_DO.md,
# 2026-08-13 "НОДА КОНТРОЛЮ") - the container stays on its normal
# compose bridge network for everything else (postgres/keeper/metadata/
# core-data/core-command/message bus all keep resolving by DNS name as
# usual), only this one interface is added to its namespace.
#
# Chosen over network_mode: host, which would have broken
# device-service's own config-provider bootstrap
# (-cp=keeper.http://edgex-core-keeper:59890 --registry - a container-DNS
# name, unresolvable under host networking) and cascaded into
# republishing/rewiring at least 4 other EdgeX compose services just to
# get comms working again - see nexus-edge's AGENTS.md control-node
# section for the full comparison that led to this choice.
#
# NOT wired into `make up-all`/`edgex-up` automatically - CAN hardware
# is optional and dev-machine-specific (most target projects, and most
# developers working on this one, won't have a physical bus attached).
# Run by hand (`make attach-can-bus`) after the stack is up, and again
# after ANY device-service container restart, not just a full recreate
# - live-verified 2026-08-13 that even a plain `docker restart` tears
# down the existing network namespace and returns can0 to the host, it
# does not persist across restart like a typical bind-mount would.
#
# If can0 was moved out of/back into the container's namespace for
# diagnostics WHILE device-service was already running (rather than
# before its first CAN read/write), device-service's own cached raw CAN
# socket goes stale silently (writes start failing with "no such device
# or address") - restart device-service itself afterward too
# (`docker restart nexus-edge-aquarium-device-service`) so it opens a
# fresh socket against the now-stable interface.
#
# Needs sudo (ip link/nsenter against another process's namespace) -
# run this yourself, Claude cannot supply a sudo password.
set -euo pipefail

cd "$(dirname "$0")/.."

CAN_IFACE="${1:-can0}"
CAN_BITRATE="${2:-500000}"

CONTAINER_ID=$(docker compose -f docker-compose.edgex.yml ps -q device-service)
if [ -z "$CONTAINER_ID" ]; then
  echo "attach-can-bus: device-service container not running - start it first (make edgex-up / make up-all)." >&2
  exit 1
fi

PID=$(docker inspect -f '{{.State.Pid}}' "$CONTAINER_ID")

if ! ip link show "$CAN_IFACE" >/dev/null 2>&1; then
  if sudo nsenter -t "$PID" -n ip link show "$CAN_IFACE" >/dev/null 2>&1; then
    echo "attach-can-bus: $CAN_IFACE is already inside the device-service container's namespace - nothing to do."
    exit 0
  fi
  echo "attach-can-bus: $CAN_IFACE not found on the host OR inside the container - is the USB-CAN adapter plugged in?" >&2
  exit 1
fi

echo "attach-can-bus: moving $CAN_IFACE into device-service's network namespace (pid $PID)..."
sudo ip link set "$CAN_IFACE" netns "$PID"
sudo nsenter -t "$PID" -n ip link set "$CAN_IFACE" type can bitrate "$CAN_BITRATE"
sudo nsenter -t "$PID" -n ip link set "$CAN_IFACE" up

echo "attach-can-bus: done - $CAN_IFACE is up at ${CAN_BITRATE}bit/s inside the device-service container."
