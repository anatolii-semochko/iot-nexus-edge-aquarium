/**
 * Bottle level (raw) - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Raw reading of a liquid-level sensor in a bottle (0-4095) - converted
 * to milliliters by a calibration.
 */
export const bottleLevelContract = {
  deviceType: 'bottle-level',
  readOnly: true,
  valueType: 'Uint16',
  units: 'count',
  description: 'Raw reading of a liquid-level sensor in a bottle (0-4095) - converted to milliliters by a calibration',
}
