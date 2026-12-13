# Volume counter

Cumulative liquid volume, liters - a free-running meter reading.

## Behavior

Single value, `Float32`, L. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Hall-effect pulse flow meter; the node counts pulses and reports the total in liters (pulses per liter is a calibration of the node).

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
