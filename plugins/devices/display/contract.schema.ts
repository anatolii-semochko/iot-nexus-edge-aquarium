/**
 * Display - atomic writable actuator, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-08-23 for the
 * "aquarium-light-control-panel" node (`Node Aquarium Light Control
 * Panel.txt`, AGENTS_TO_DO.md) - the first "display"-shaped Device type
 * in this library.
 *
 * Modeled the same way `control-node`'s own Pulse device already is:
 * the process computes a full value every tick/on-change and writes it
 * via the ordinary AUTO path (`PUT /devices/:id/auto`) - firmware has no
 * formatting/layout logic of its own, it just renders whatever string
 * arrives verbatim onto the physical panel (SSD1306 128x32 OLED). The
 * value is the two display lines joined by `\n` - line-wrapping/
 * truncation to the panel's actual character width is a firmware
 * concern (a fixed small font), not something this contract encodes.
 */
export const displayContract = {
  deviceType: 'display',
  readOnly: false,
  valueType: 'String',
  description: 'Full display text (lines joined by \\n) - firmware renders verbatim, no formatting logic of its own',
}
