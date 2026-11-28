#!/usr/bin/env bash
# Root-only half of attach-can-bus.sh (AGENTS_TO_DO.md, 2026-08-14) -
# split out so a sudoers NOPASSWD rule can grant exactly this one script
# path, instead of wildcarding raw `ip`/`nsenter` invocations (a much
# coarser, harder-to-audit grant - this file is the entire privileged
# surface, nothing else needs elevated rights). Not meant to be run by
# hand - attach-can-bus.sh calls it via `sudo`.
set -euo pipefail

CAN_IFACE="$1"
PID="$2"
CAN_BITRATE="$3"

IP=/usr/sbin/ip
NSENTER=/usr/bin/nsenter

if "$NSENTER" -t "$PID" -n "$IP" link show "$CAN_IFACE" >/dev/null 2>&1; then
  echo "attach-can-bus: $CAN_IFACE is already inside the target namespace - nothing to do."
  exit 0
fi

"$IP" link set "$CAN_IFACE" netns "$PID"
# restart-ms: leave bus-off by itself after 100 ms (the default 0 keeps the
# interface dead until it is set down / up by hand)
"$NSENTER" -t "$PID" -n "$IP" link set "$CAN_IFACE" type can bitrate "$CAN_BITRATE" restart-ms 100
"$NSENTER" -t "$PID" -n "$IP" link set "$CAN_IFACE" up

echo "attach-can-bus: done - $CAN_IFACE is up at ${CAN_BITRATE}bit/s inside the target namespace."
