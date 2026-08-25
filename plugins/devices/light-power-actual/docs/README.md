# Light power actual

Atomic sensor device - single `Float32` measured power reading (Watts).
Added 2026-08-23 for the "aquarium-light-control" node
(`Node Aquarium Light.txt`, AGENTS_TO_DO.md).

## Behavior

- Single value, `Float32`, `W`.
- Pure sensor - **read-only** from the platform's perspective
  (`capabilities.readOnly: true`). No `AUTO`/`MANUAL` mode.
- Its value can be set via `PUT /devices/:id/simulate` (the Dev
  Simulator page) for a `backend: virtual` instance, same convention as
  every other sensor Device type.
- Consumed by the `aquarium-light-control` process kind, which compares
  it against `../../actuator/light-power-target`'s own commanded value
  (with a configurable tolerance and grace period) to decide whether to
  emit an error for that channel.

## Physical mapping (future firmware)

Target hardware: INA226 CJMCU-226 I2C bi-directional current/power
monitor, one per main channel, on the same physical channel as the
PT4115 driver `../../actuator/light-power-target` writes to. See
`aquarium-light-control`'s own docs for the full wiring/CAN frame
layout.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type.
