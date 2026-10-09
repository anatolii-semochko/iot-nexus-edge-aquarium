/**
 * Conductivity - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Electrical conductivity of water (EC), uS/cm - read-only sensor.
 */
export const conductivityContract = {
  deviceType: 'conductivity',
  readOnly: true,
  valueType: 'Float32',
  units: 'uS/cm',
  description: 'Electrical conductivity of water (EC), uS/cm - read-only sensor',
}
