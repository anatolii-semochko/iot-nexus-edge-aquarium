/**
 * Dissolved oxygen, % - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Dissolved oxygen as % of air saturation - read-only sensor.
 */
export const doSaturationContract = {
  deviceType: 'do-saturation',
  readOnly: true,
  valueType: 'Float32',
  units: '%',
  description: 'Dissolved oxygen as % of air saturation - read-only sensor',
}
