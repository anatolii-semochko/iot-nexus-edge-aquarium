/**
 * Gauge pressure - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-10-09 (AGENTS_TO_DO.md 2026-10-09, virtual aquarium modules).
 *
 * Gauge pressure of a liquid or gas line, bar - read-only sensor.
 */
export const gaugePressureContract = {
  deviceType: 'gauge-pressure',
  readOnly: true,
  valueType: 'Float32',
  units: 'bar',
  description: 'Gauge pressure of a liquid or gas line, bar - read-only sensor',
}
