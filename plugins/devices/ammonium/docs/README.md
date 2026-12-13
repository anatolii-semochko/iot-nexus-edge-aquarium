# Ammonium

Ammonium/ammonia (NH4/NH3) concentration, mg/L - read-only sensor.

## Behavior

Single value, `Float32`, mg/L. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Ammonium ion-selective electrode (ISE); an alarm indicator rather than a precise measurement.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
