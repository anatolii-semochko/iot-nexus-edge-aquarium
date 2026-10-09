/**
 * Volume counter - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Cumulative liquid volume, liters - a free-running meter reading.
 */
export const volumeCounterContract = {
  deviceType: 'volume-counter',
  readOnly: true,
  valueType: 'Float32',
  units: 'L',
  description: 'Cumulative liquid volume, liters - a free-running meter reading',
}
