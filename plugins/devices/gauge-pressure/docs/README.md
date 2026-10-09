# Gauge pressure

Gauge pressure of a liquid or gas line, bar - read-only sensor.

## Behavior

Single value, `Float32`, bar. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Ratiometric pressure transducer (0.5-4.5 V) on an ADC input of its node; range chosen per use (water supply 0-10 bar, CO2 storage 0-60 bar).

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
