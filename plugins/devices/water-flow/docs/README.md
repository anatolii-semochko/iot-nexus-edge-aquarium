# Water flow

Water flow rate in a pipe, L/h - read-only sensor.

## Behavior

Single value, `Float32`, L/h. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Ultrasonic flow meter with an RS-485 (Modbus RTU) output, polled by its node and reported over CAN.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
