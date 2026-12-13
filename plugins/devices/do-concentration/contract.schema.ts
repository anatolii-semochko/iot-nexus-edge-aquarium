/**
 * Dissolved oxygen, mg/L - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Dissolved oxygen concentration, mg/L - read-only sensor.
 */
export const doConcentrationContract = {
  deviceType: 'do-concentration',
  readOnly: true,
  valueType: 'Float32',
  units: 'mg/L',
  description: 'Dissolved oxygen concentration, mg/L - read-only sensor',
}
