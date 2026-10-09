# Bottle level (raw)

Raw reading of a liquid-level sensor in a bottle (0-4095) - converted to milliliters by a calibration.

## Behavior

Single value, `Uint16`, the raw ADC count of a resistive level sensor. Not linear and not in milliliters - the dosing process turns it into milliliters with the bottle's own calibration table (0, +portion, +portion, ... full).

## Physical mapping (future firmware)

Resistive (float/reed chain) level sensor in the bottle, in a divider on an ADC input.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
