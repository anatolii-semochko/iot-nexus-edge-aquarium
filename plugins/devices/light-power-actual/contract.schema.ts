/**
 * Light power actual - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-08-23 for the
 * "aquarium-light-control" node (`Node Aquarium Light.txt`,
 * AGENTS_TO_DO.md) - the other of a main lighting channel's two atomic
 * Devices, paired with `../../actuator/light-power-target`.
 *
 * A single measured-power reading (INA226 current/power monitor on the
 * same channel as the PT4115 driver `../../actuator/light-power-target`
 * writes to) - reports the ACTUAL physical output, which the
 * `aquarium-light-control` process compares against the target (with a
 * configurable tolerance and grace period, since the output ramps
 * gradually and never lands exactly on the commanded value) to decide
 * whether to emit an error. See `light-power-target`'s own contract
 * comment for why this is two Devices, not one composite/asymmetric one.
 */
export const lightPowerActualContract = {
  deviceType: 'light-power-actual',
  readOnly: true,
  valueType: 'Float32',
  units: 'W',
  description: 'Measured power (INA226) for one main aquarium lighting channel',
}
