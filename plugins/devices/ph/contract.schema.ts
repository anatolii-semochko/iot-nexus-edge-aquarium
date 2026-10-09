/**
 * pH - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * pH of water - read-only sensor.
 */
export const phContract = {
  deviceType: 'ph',
  readOnly: true,
  valueType: 'Float32',
  units: 'pH',
  description: 'pH of water - read-only sensor',
}
