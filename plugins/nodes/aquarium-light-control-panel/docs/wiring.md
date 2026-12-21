# Aquarium Light Control Panel - wiring (text schematic)

STM32F103C8T6 ("Blue Pill") + WCMCU-230 (VP230 chip, same CAN
transceiver as every other node this platform has built - see
`control-node`'s own wiring doc for part-choice reasoning).
Simplified/text-format, not a real schematic capture
(`Node Aquarium Light Control Panel.txt`, AGENTS_TO_DO.md 2026-08-23).

Firmware source: `../firmware/` (PlatformIO, STM32duino) - pin
`#define`s below match `../firmware/src/config.h` exactly; if either
changes, update both.

Own physical board, own CAN presence/heartbeat - a separate node from
`aquarium-light-control`, even though they share one process (see
AGENTS_TO_DO.md's own Q&A on that split, confirmed with the user: "так,
як в інших: STM32, CAN, heartbeat").

## Blue Pill pinout used

| Blue Pill pin | Function                          | Notes |
|----------------|-----------------------------------|-------|
| PA11           | CAN1 RX                           | fixed hardware pin, not configurable |
| PA12           | CAN1 TX                           | fixed hardware pin, not configurable |
| PB6            | I2C1 SCL (SSD1306 OLED)           | |
| PB7            | I2C1 SDA (SSD1306 OLED)           | |
| PA0            | Button 1 ("Auto"/"Mute")          | internal pull-up enabled in firmware; button to GND |
| PA1            | Button 2 ("Manual"/cycle)         | same |
| PA3            | Passive buzzer - PWM/tone output  | TIM2_CH4-capable pin, same choice as control-node's own passive buzzer |
| 3.3V / GND     | power                              | |

## CAN bus

Wiring to the transceiver module is identical to every other node's own
(`3V3`/`GND`/`TXD`->PA12/`RXD`->PA11/`CANH`+`CANL` to the bus). Own
segment vs. shared bus is a per-installation decision, same open
question `weather-node`/`aquarium-light-control` already flag.

CANopen (CiA 301) since firmware 2.0 (2026-12-21, iot PLAN_SIMULATION.md) -
the node-ID `CANOPEN_NODE_ID` (`../firmware/src/config.h`, 11 by default);
its object dictionary - `../node.yaml` `canopen` (the firmware's
`src/od.cpp`, checked against it by `firmware/test/host/run.sh`):

| COB-ID | Direction | What |
|---|---|---|
| 0x000 | Raspberry -> node | NMT: start, stop, pre-operational, reset (the boot-up again) |
| 0x700 + node-ID | node -> Raspberry | the boot-up at start, then the heartbeat (the NMT state) every 0x1017 ms (1000) |
| 0x600 / 0x580 + node-ID | Raspberry <-> node | SDO: 0x2010 the buzzer on / off; **0x2011 the display's text** - a 32-byte VISIBLE_STRING (two lines of 16, a "\n" between) over segmented SDO, a shorter text padded with zeros; every object read |
| 0x180 + node-ID | node -> Raspberry | TPDO1: button 1 presses, button 2 short presses (UNSIGNED32 counters), every 200 ms |
| 0x280 + node-ID | node -> Raspberry | TPDO2: button 2 long presses, every 200 ms |

The display's text - the old gap "no CAN scheme for a string" - is CANopen's
own: a VISIBLE_STRING object written in 7-byte segments (the core's firmware
library serves segmented SDO). The 1.x frames (0x340 - 0x344) are gone.

## Buttons

```
Blue Pill PA0 ---- Button 1 ---- GND   (no external pull-up needed - INPUT_PULLUP in firmware)
Blue Pill PA1 ---- Button 2 ---- GND   (same)
```

Firmware does ALL debounce and short-vs-long-press classification -
NexusEdge never sees raw held/not-held state, only a counter that
increments once per classified press (see `../firmware/src/buttons.cpp`'s
own state machine). This is deliberate, not just a modeling choice: the
orchestrator ticks once/sec, and a raw Bool mirror read at that rate
could easily miss a press shorter than the tick interval entirely - a
persisting counter (same "latest CAN frame never expires" mechanism
`../heartbeat`'s own contract comment explains) can't be missed that
way, whenever the next tick happens to land.

**Button 2's own two counters (short vs. long)** map onto the state
machine described in `Node Aquarium Light Control Panel.txt` /
AGENTS_TO_DO.md's own Q&A: a short press cycles through the templates
scheduled in today's program (OFF -> T1 -> T2 -> ... -> OFF); a long
press (firmware-timed, `LONG_PRESS_MS`) beeps once and switches the
list Button 2 cycles through to ALL available templates (alphabetical),
not returning to the scheduled list except via Auto -> Manual -> long-
press-again. All of that LIST-SWITCHING policy lives in the shared
process (it's software state, not firmware's job) - firmware's only
responsibility is telling the two press KINDS apart reliably and
counting them separately.

## Buzzer

```
Blue Pill PA3 ---------- Passive buzzer +  -- buzzer - -- GND
```

Passive, not active (matches the spec's own preference, "можемо
використати Active, якщо є різниця, все одно маємо не задіяні
генератори" - passive chosen since it's already the established
pattern for control-node's own buzzer, same reusable
`../../../apps/orchestrator/src/soundOutput.ts` burst-engine). Unlike
control-node's own buzzer (firmware-autonomous, NexusEdge only mirrors
it), THIS buzzer is process-DRIVEN: the shared process writes
true/false via `PUT /devices/:id/auto`, firmware just drives `tone()`/
`noTone()` accordingly - no escalation logic of its own.

## Display

Target hardware: 0.91" OLED Module 128x32, SSD1306 driver, I2C. See
`aquarium-light-control`'s own wiring doc for why the CAN transport for
a String-valued Device isn't designed yet - this board stays
`backend: virtual` until that's resolved, same as every other node this
session built ahead of its own hardware.

## Power

Same continuous/independent-supply consideration as every other node -
not covered in detail here (small, low-current board; sizing not
critical the way control-node's UPS requirement was).
