# Event counter

Atomic sensor device - single `Uint32` free-running counter, same
"only the change matters" idiom as `../heartbeat`, kept as its own
device type (not a reuse of `heartbeat`) because it means something
different: a discrete UI event (e.g. a button press), not node
liveness. Added 2026-08-23 for `aquarium-light-control-panel`'s own
buttons (`Node Aquarium Light Control Panel.txt`, AGENTS_TO_DO.md).

## Behavior

- Single value, `Uint32`, `count`. Value itself is meaningless - only
  whether it changed since a reader's own last check.
- Pure sensor - **read-only**. No `AUTO`/`MANUAL` mode.
- `aquarium-light-control-panel` uses three instances: Button 1's
  presses (single function), and Button 2's short-press/long-press
  counts (counted separately, since they mean different things in that
  node's own button state machine - see its own docs).

## Physical mapping (future firmware)

Firmware increments the relevant counter and transmits it once per
classified event (debounce + short/long-press timing all done in
firmware, not the process) - see `aquarium-light-control-panel`'s own
docs for the full state machine and CAN frame layout.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type.
