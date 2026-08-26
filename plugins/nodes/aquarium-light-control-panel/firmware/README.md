# aquarium-light-control-panel firmware

STM32F103C8T6 ("Blue Pill") firmware for the aquarium lighting manual
control panel (`Node Aquarium Light Control Panel.txt`, AGENTS_TO_DO.md
2026-08-23) - see `../docs/wiring.md` for the full pin/schematic
reference.

## Status

**Not yet built or flashed** - components not yet ordered as of writing.
Written by analogy with every other node's own firmware in this repo.

**Known, deliberately unresolved gap**: the `display` Device's own
String value has no CAN transport scheme designed yet (see
`../../aquarium-light-control/docs/wiring.md`'s own note) -
`src/oled_display.cpp` exists and works standalone, but `main.cpp`
never calls it. Not a blocker - this node stays `backend: virtual`
until real hardware exists anyway.

## Layout

- `src/config.h` - every tunable constant (pins, CAN IDs, debounce/
  long-press timing).
- `src/main.cpp` - `setup()`/`loop()`, wires every module together.
- `src/can_bus.{h,cpp}` - thin wrapper around the STM32_CAN library:
  receives buzzer on/off, transmits heartbeat + 3 button counters.
- `src/buttons.{h,cpp}` - debounce + short/long-press classification
  for both buttons, the one genuinely new piece of logic this firmware
  has that no other node's own firmware needed (see the module's own
  header comment for why this lives in firmware, not the process).
- `src/buzzer.{h,cpp}` - plain process-driven on/off, no escalation
  stages (unlike control-node's own buzzer.cpp).
- `src/oled_display.{h,cpp}` - SSD1306 128x32 renderer, not yet wired
  to anything (see Status above).

## Building

```
pio run                 # build
pio run --target upload # flash via ST-Link (see platformio.ini)
pio device monitor       # serial monitor, if anything is ever added to it
```

## Why Arduino framework, not raw HAL

Same reasoning as `../../control-node/firmware/README.md`'s own section -
reused verbatim here rather than re-litigated.
