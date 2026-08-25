/**
 * Light dimmer - atomic writable actuator, independent library Device
 * type (AGENTS.md section 7/30/32), added 2026-08-23 for the
 * "aquarium-light-control" node's external (design) lighting channels
 * (`Node Aquarium Light.txt`, AGENTS_TO_DO.md) - a plain PWM percentage
 * output, no current sensing (unlike the main channels' `light-power-
 * target`/`light-power-actual` pair - the spec never asked for one on
 * the external channels).
 *
 * Not the same as `../light-regulator` (a read-only virtual dial
 * *sensor* - a human turning a physical potentiometer, never
 * commanded). This device type is the opposite: a writable actuator,
 * commanded by the process, no read-only sensing role at all.
 *
 * Writing this Device changes the channel's output level immediately -
 * "змінює рівень відразу (плавні зміни будуть реалізовуватися виключно
 * на рівні процесу)" (the spec's own words: unlike the main channels,
 * ramping for external channels - if any - is a process-level concern,
 * not firmware's).
 */
export const lightDimmerContract = {
  deviceType: 'light-dimmer',
  readOnly: false,
  valueType: 'Float32',
  units: '%',
  min: 0,
  max: 100,
  step: 1,
  description: 'PWM output level for one external (design) aquarium lighting channel, 0-100%',
}
