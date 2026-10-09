# Conductivity

Electrical conductivity of water (EC), uS/cm - read-only sensor.

## Behavior

Single value, `Float32`, uS/cm. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Two-electrode graphite conductivity probe (K=1) with its interface board; temperature-compensated to 25 C.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
