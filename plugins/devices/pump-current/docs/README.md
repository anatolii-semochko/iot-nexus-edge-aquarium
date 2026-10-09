# Pump current

Supply current of a small pump, mA - shows that the pump really runs.

## Behavior

Single value, `Float32`, mA. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Current-sense resistor + amplifier (or INA219-class monitor) in the pump's supply.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
