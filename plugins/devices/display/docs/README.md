# Display

Atomic actuator device - single `String` value, the full display text.
Added 2026-08-23 for the "aquarium-light-control-panel" node
(`Node Aquarium Light Control Panel.txt`, AGENTS_TO_DO.md) - the first
"display"-shaped Device type in this library.

## Behavior

- Single value, `String`. Lines joined by `\n` - two logical lines for
  the target hardware (see below), but the contract itself doesn't
  enforce a line count or character width; that's a firmware rendering
  detail.
- Ordinary actuator - AUTO/MANUAL (Dual Devices Model), driven AUTO by
  the `aquarium-light-control` process kind (the shared process for
  both `aquarium-light-control` and `aquarium-light-control-panel`,
  per AGENTS_TO_DO.md's own Q&A on that split).
- The process composes the ENTIRE display text every tick/on-change
  ("AUTO" + template name + power totals, or a scrolling Warnings/
  Errors line) and writes it as one value - firmware has no formatting/
  layout logic of its own, it just renders whatever string arrives.
  Same "process computes, firmware just outputs" pattern already
  established for `control-node`'s own Pulse device.

## Physical mapping (future firmware)

Target hardware: 0.91" OLED Module 128x32, SSD1306 driver, I2C
(GND/VCC/SCL/SDA). See `aquarium-light-control-panel`'s own docs for the
full wiring/CAN frame layout and how a String value is chunked across
CAN frames (a single frame is 8 bytes, well under a two-line display
string).

## Provisioning

Manually wired: a static EdgeX device-list entry (target-project
`extra-res/devices/`) plus a Postgres seed migration, same pattern as
every other device type.
