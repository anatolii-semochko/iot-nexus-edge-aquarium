# aquarium-light-control-panel firmware

STM32F103C8T6 ("Blue Pill") firmware for the aquarium lighting manual
control panel (`Node Aquarium Light Control Panel.txt`, AGENTS_TO_DO.md
2026-08-23) - see `../docs/wiring.md` for the full pin/schematic
reference.

## Status

**Not yet built or flashed** - components not yet ordered as of writing.
Written by analogy with every other node's own firmware in this repo.

**Firmware 2.0 (2026-12-21)** - a CANopen node (CiA 301; iot
PLAN_SIMULATION.md) on the core's compact node library (nexus-edge
`devices/firmware-lib/canopen-node`, `lib_extra_dirs` from the sibling
checkout): builds (flash 57 %), its dictionary `src/od.cpp` = `../node.yaml`
`canopen` (`test/host/run.sh`). The display's text is the VISIBLE_STRING
0x2011 over segmented SDO - the gap of 1.x (no CAN scheme for a string) is
closed; `main.cpp` renders each text written. The node stays `backend:
virtual` on the Pi until the board exists.

## Layout

- `src/config.h` - every tunable constant (pins, the CANopen node-ID /
  heartbeat / identity, the display text's size, debounce / long-press
  timing).
- `src/od.{h,cpp}` - the CANopen object dictionary (node.yaml `canopen`).
- `src/main.cpp` - `setup()`/`loop()`, wires every module together.
- `src/can_bus.{h,cpp}` - raw frames for the CANopen node (a thin
  wrapper around the STM32_CAN library).
- `src/buttons.{h,cpp}` - debounce + short/long-press classification
  for both buttons, the one genuinely new piece of logic this firmware
  has that no other node's own firmware needed (see the module's own
  header comment for why this lives in firmware, not the process).
- `src/buzzer.{h,cpp}` - plain process-driven on/off, no escalation
  stages (unlike control-node's own buzzer.cpp).
- `src/oled_display.{h,cpp}` - SSD1306 128x32 renderer of the text
  written to 0x2011.
- `test/host/run.sh` - the host check: the dictionary against node.yaml.

## Building

```
pio run                 # build
pio run --target upload # flash via ST-Link (see platformio.ini)
pio device monitor       # serial monitor, if anything is ever added to it
```

## Why Arduino framework, not raw HAL

Same reasoning as `../../control-node/firmware/README.md`'s own section -
reused verbatim here rather than re-litigated.
