# aquarium-light-control firmware

STM32F103C8T6 ("Blue Pill") firmware for the aquarium lighting node
(`Node Aquarium Light.txt`, AGENTS_TO_DO.md 2026-08-23) - see
`../docs/wiring.md` for the full pin/schematic reference.

## Status

**Not yet built or flashed** - components not yet ordered as of writing.
Written by analogy with `../../control-node/firmware/` and
`../../weather-node/firmware/` (same STM32duino + PlatformIO toolchain,
same STM32_CAN library, same "UNTESTED" caveat those projects' own
READMEs carried before their first real build).

**Known, deliberately unresolved gap**: `FIRMWARE_MAX_CHANNEL_POWER_W`
(`src/main.cpp`) is a generic placeholder for the Watts-to-PWM-duty
scale, not calibrated against real LED hardware (not chosen yet) or real
INA226 readings. Retune once hardware is in hand - the real per-channel
power LIMIT (as opposed to this scale) is enforced by the process, not
firmware, so this doesn't need to be exact, just a reasonable ceiling.

## Layout

- `src/config.h` - every tunable constant (pins, CAN IDs, channel
  counts, I2C addresses, ramp timing). Change values here, not inline
  elsewhere.
- `src/main.cpp` - `setup()`/`loop()`, wires every module together -
  the main-channel ramp state machine and Watts<->PWM-duty scaling live
  here.
- `src/can_bus.{h,cpp}` - thin wrapper around the STM32_CAN library,
  both directions (unlike weather-node's TX-only shape): receives main
  channel targets + external channel levels, transmits heartbeat + main
  channel actuals.
- `src/pca9685_driver.{h,cpp}` - thin wrapper around
  Adafruit_PWMServoDriver, 12 of the chip's 16 channels used.
- `src/power_sensors.{h,cpp}` - 8x INA226 (Adafruit_INA226), one per
  main channel, all sharing I2C1 at their own addresses.

## Building

```
pio run                 # build
pio run --target upload # flash via ST-Link (see platformio.ini)
pio device monitor       # serial monitor, if anything is ever added to it
```

## Why Arduino framework, not raw HAL

Same reasoning as `../../control-node/firmware/README.md`'s own section -
reused verbatim here rather than re-litigated.
