/**
 * Water flow - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Water flow rate in a pipe, L/h - read-only sensor.
 */
export const waterFlowContract = {
  deviceType: 'water-flow',
  readOnly: true,
  valueType: 'Float32',
  units: 'L/h',
  description: 'Water flow rate in a pipe, L/h - read-only sensor',
}
