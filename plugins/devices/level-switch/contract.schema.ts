/**
 * Level switch - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Discrete water-level detector - true when water is present at the
 * sensor.
 */
export const levelSwitchContract = {
  deviceType: 'level-switch',
  readOnly: true,
  valueType: 'Bool',
  description: 'Discrete water-level detector - true when water is present at the sensor',
}
