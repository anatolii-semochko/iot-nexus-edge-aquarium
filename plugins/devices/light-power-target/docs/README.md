# Light power target

Atomic actuator device - single `Float32` target power (Watts) for one
main aquarium lighting channel. Added 2026-08-23 for the
"aquarium-light-control" node (`Node Aquarium Light.txt`, AGENTS_TO_DO.md).

## Behavior

- Single value, `Float32`, `W`, `min: 0`.
- Ordinary actuator - has an AUTO/MANUAL concept (Dual Devices Model),
  driven AUTO by the `aquarium-light-control` process kind, matching
  every other controllable Device type.
- Writing this Device sets the CHANNEL'S TARGET - the physical output
  (PT4115 constant-current LED driver, PWM-controlled) ramps toward it
  gradually in firmware (1-3s, see `aquarium-light-control`'s own node
  docs), not instantly.
- Reading this Device's own `value` reflects whatever was last
  commanded (the target), NOT the physical output - for the real
  measured value, read `../../sensor/light-power-actual`'s own Device
  instead. The two are deliberately separate atomic Devices, not one
  composite - see this device type's own `contract.schema.ts` comment
  for the full reasoning (AGENTS_TO_DO.md's Q&A on the topic).

## Physical mapping (future firmware)

Target hardware: PT4115 8-Channel Constant Current LED Driver Module,
PWM-controlled from the STM32. See `aquarium-light-control`'s own docs
for the full wiring/CAN frame layout.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No automated provisioning flow exists yet (a
known, pre-existing gap, same as every other device type).
