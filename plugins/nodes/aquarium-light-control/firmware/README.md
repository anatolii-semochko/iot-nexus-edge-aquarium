# aquarium-light-control firmware

STM32F103C8T6 ("Blue Pill") firmware for the aquarium lighting node - the
perfboard prototype of 2026-12-02. Pins, power and the bus (CANopen since
2.0): `../docs/wiring.md`.

## Status

2.0 (2026-12-21) - a CANopen node (CiA 301; iot PLAN_SIMULATION.md): builds
(`pio run`: flash ~64 %, RAM ~24 %), the host checks pass
(`test/host/run.sh`); not yet flashed on the board - the first flash and the
bus check with the board are open. 1.x - the node's own frames (0x320 -
0x33A), gone.

## What it does

- 8 main channels: PT4115 drivers dimmed by the Blue Pill's own timers
  (1 kHz, 16-bit), each measured by an INA219 in its LED- wire; 4 external
  channels - plain PWM.
- A CANopen node: NMT, its heartbeat (0x1017), an SDO server, four TPDOs -
  the measured powers, the channels' states, the supply (`../node.yaml`
  `canopen` - the same dictionary the device emulator builds the node from).
- The max power of each main channel is kept in flash (NexusEdge reads and
  writes it over SDO) and enforced by the node: the duty is steered by the
  measured power (current x the string's voltage), never above the max.
- Faults switch a channel off (latched): over the max, its INA219 silent,
  an open string; current with the duty at 0 is reported. A warning: full
  duty and still under the target.
- IWDG restarts a hung node; the PW lines' pull-downs keep the drivers
  dark meanwhile.

## Layout

- `src/config.h` - every constant: pins, timers, I2C addresses, the CANopen
  node-ID / heartbeat / identity, limits, timings.
- `src/main.cpp` - the loop: CAN in, the ramp, the control round, the string
  sampling, the objects refreshed, the heartbeat and the TPDOs.
- the compact CANopen node (`canopen.h`) - the core's firmware library
  (nexus-edge `devices/firmware-lib/canopen-node`, from the sibling checkout).
- `src/od.{h,cpp}` - the object dictionary: the channels bound to their
  objects, the writes applied (a max saved to flash).
- `src/channels.{h,cpp}` - the ramp, the control loop, the limits and faults.
- `src/pwm_out.{h,cpp}` - the 12 PWM outputs (HardwareTimer).
- `src/sensors.{h,cpp}` - INA219 x8 on I2C1 / I2C2, the cathode sampled in
  the "on" phase, INA226 (the supply's voltage and current) on the
  software bus.
- `src/soft_i2c.{h,cpp}` - the bit-banged bus of the INA226.
- `src/settings.{h,cpp}` - the max powers in flash (one page, written only
  on change).
- `src/can_bus.{h,cpp}` - raw frames (STM32_CAN).
- `src/leds.{h,cpp}` - green: blinks on each CANopen frame for the node;
  red: faults and warnings.
- `test/host/` - the host check: the object dictionary against `../node.yaml`.

## Building

```
pio run                  # build
pio run --target upload  # flash over ST-Link
test/host/run.sh         # the host checks (g++, python3)
```
