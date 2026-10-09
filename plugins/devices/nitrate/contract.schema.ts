/**
 * Nitrate - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Nitrate (NO3) concentration, mg/L - read-only sensor.
 */
export const nitrateContract = {
  deviceType: 'nitrate',
  readOnly: true,
  valueType: 'Float32',
  units: 'mg/L',
  description: 'Nitrate (NO3) concentration, mg/L - read-only sensor',
}
