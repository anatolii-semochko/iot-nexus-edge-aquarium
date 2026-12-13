/**
 * Pump power - atomic actuator, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Pump power 0-100 % (24 V PWM) - writable actuator; the node ramps to
 * the target smoothly.
 */
export const pumpPowerContract = {
  deviceType: 'pump-power',
  readOnly: false,
  valueType: 'Float32',
  units: '%',
  description: 'Pump power 0-100 % (24 V PWM) - writable actuator; the node ramps to the target smoothly',
}
