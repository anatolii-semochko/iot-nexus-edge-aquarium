# aquarium-light-control firmware

STM32F103C8T6 ("Blue Pill") firmware for the aquarium lighting node - the
perfboard prototype of 2026-12-02. Pins, power and the CAN frames:
`../docs/wiring.md`.

## Status

Builds (`pio run`: flash ~59 %, RAM ~17 %); not yet flashed on the board.

## What it does

- 8 main channels: PT4115 drivers dimmed by the Blue Pill's own timers
  (1 kHz, 16-bit), each measured by an INA219 in its LED- wire; 4 external
  channels - plain PWM.
- The max power of each main channel is kept in flash (NexusEdge reads and
  writes it over CAN) and enforced by the node: the duty is steered by the
  measured power (current x the string's voltage), never above the max.
- Faults switch a channel off (latched): over the max, its INA219 silent,
  an open string; current with the duty at 0 is reported. A warning: full
  duty and still under the target.
- IWDG restarts a hung node; the PW lines' pull-downs keep the drivers
  dark meanwhile.

## Layout

- `src/config.h` - every constant: pins, timers, I2C addresses, CAN IDs,
  limits, timings.
- `src/main.cpp` - the loop: CAN in, settings, the ramp, the control round,
  the string sampling, the reports (the supply's voltage, current, power).
- `src/channels.{h,cpp}` - the ramp, the control loop, the limits and faults.
- `src/pwm_out.{h,cpp}` - the 12 PWM outputs (HardwareTimer).
- `src/sensors.{h,cpp}` - INA219 x8 on I2C1 / I2C2, the cathode sampled in
  the "on" phase, INA226 (the supply's voltage and current) on the
  software bus.
- `src/soft_i2c.{h,cpp}` - the bit-banged bus of the INA226.
- `src/settings.{h,cpp}` - the max powers in flash (one page, written only
  on change).
- `src/can_bus.{h,cpp}` - the frames (STM32_CAN).
- `src/leds.{h,cpp}` - green: NexusEdge's pulse; red: faults and warnings.

## Building

```
pio run                  # build
pio run --target upload  # flash over ST-Link
```
