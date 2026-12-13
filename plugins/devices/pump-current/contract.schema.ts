/**
 * Pump current - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Supply current of a small pump, mA - shows that the pump really runs.
 */
export const pumpCurrentContract = {
  deviceType: 'pump-current',
  readOnly: true,
  valueType: 'Float32',
  units: 'mA',
  description: 'Supply current of a small pump, mA - shows that the pump really runs',
}
