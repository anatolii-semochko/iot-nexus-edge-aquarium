# Light dimmer

Atomic actuator device - single `Float32` PWM output level (0-100%) for
one external aquarium lighting channel. Added 2026-08-23 for the
"aquarium-light-control" node (`Node Aquarium Light.txt`,
AGENTS_TO_DO.md).

## Behavior

- Single value, `Float32`, `%`, `min: 0` / `max: 100`.
- Ordinary actuator - AUTO/MANUAL (Dual Devices Model), driven AUTO by
  the `aquarium-light-control` process kind.
- Changes IMMEDIATELY when written - no firmware-side ramp, unlike the
  main channels' `../light-power-target`. If a smooth transition is ever
  wanted for external channels, that's a process-level concern (writing
  a sequence of intermediate values over several ticks), not this
  device type's or the firmware's.
- No current-sensing counterpart - the spec never asked for one on the
  external (design) channels, only the main channels have a
  `../../sensor/light-power-actual` pair.

## Physical mapping (future firmware)

Target hardware: plain PWM output, 4 channels, no LED driver module
(direct PWM, unlike the main channels' PT4115). See
`aquarium-light-control`'s own docs for the full wiring/CAN frame layout.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type.
