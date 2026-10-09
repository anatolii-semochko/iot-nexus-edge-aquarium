# Pump power

Pump power 0-100 % (24 V PWM) - writable actuator; the node ramps to the target smoothly.

## Behavior

Single value, `Float32` percent of full power, 0-100 (stepless). The node ramps the PWM duty toward a new target over a few seconds (pump wear and noise), like the light channels do.

## Physical mapping (future firmware)

24 V DC pump speed controlled by a PWM MOSFET stage on its node.

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type. No `canId` yet - every instance is virtual
for now (see nexus-edge AGENTS.md section 87, CAN addressing per
instance).
