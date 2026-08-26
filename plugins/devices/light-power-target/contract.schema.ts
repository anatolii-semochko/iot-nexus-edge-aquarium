/**
 * Light power target - atomic writable actuator, independent library
 * Device type (AGENTS.md section 7/30/32), added 2026-08-23 for the
 * "aquarium-light-control" node (`Node Aquarium Light.txt`,
 * AGENTS_TO_DO.md) - one of a main lighting channel's two atomic
 * Devices, the other being `../../sensor/light-power-actual`.
 *
 * Deliberately modeled as TWO separate Devices per channel (target +
 * actual), not one Device with an asymmetric read/write path - see
 * AGENTS_TO_DO.md's own Q&A for the full reasoning: the platform has no
 * concept of "this Device's read comes from a different EdgeX resource
 * than its write" today, and the direct existing precedent
 * (`example-thermal-node`'s `heater`/`cooler`/`temperature` split) is
 * exactly this same "actuator + sensor as separate atomic Devices"
 * shape, not a composite one.
 *
 * Writing this Device sets the CHANNEL'S TARGET power in Watts - the
 * physical output (a PT4115 constant-current LED driver, PWM-controlled)
 * ramps toward this value gradually in firmware, not instantly (see
 * `aquarium-light-control`'s own node docs for the ramp-rate constant).
 * Reading `../../sensor/light-power-actual`'s value instead, not this
 * Device's own `valueAuto`, is how a consumer (the process, or a human
 * in the UI) finds out what the channel is REALLY drawing right now.
 */
export const lightPowerTargetContract = {
  deviceType: 'light-power-target',
  readOnly: false,
  valueType: 'Float32',
  units: 'W',
  min: 0,
  step: 0.1,
  description: 'Target power for one main aquarium lighting channel - ramps toward this value in firmware, does not jump',
}
