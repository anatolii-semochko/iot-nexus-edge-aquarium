# Dissolved oxygen, %

Dissolved oxygen as % of air saturation - read-only sensor.

## Behavior

Single value, `Float32`, %. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Galvanic or optical DO probe; the probe interface reports both saturation (this device) and concentration (`do-concentration`) - one probe, two atomic devices.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
