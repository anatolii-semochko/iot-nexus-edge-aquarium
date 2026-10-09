# Level switch

Discrete water-level detector - true when water is present at the sensor.

## Behavior

Single value, `Bool`. Pure sensor - **read-only**, no `AUTO`/`MANUAL` mode. A simulation process writes it while its node is virtual.

## Physical mapping (future firmware)

Non-contact capacitive sensor mounted on the outside of the glass (XKC-Y25 class) - detects water through the wall. Two per aquarium: upper (overflow) and lower (low level).

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
