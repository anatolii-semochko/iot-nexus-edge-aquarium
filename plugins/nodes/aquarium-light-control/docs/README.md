# Aquarium Light Control

STM32 node that drives the aquarium's lighting. Two independent channel
groups on one board:

- **Main Light** (8 channels) - the tank's own internal light source,
  controlled in Watts.
- **External Light** (4 channels) - lighting around the tank, controlled
  in percent.

Physically its own CAN node with its own heartbeat, but it shares one
orchestrator process (`aquarium-light-control`) with the companion
[Aquarium Light Control Panel](../../aquarium-light-control-panel/docs/README.md)
node - see that node's docs for the manual-control side of things.

## Hardware

| Group | Channels | Sensing | UI value |
|---|---|---|---|
| Main | 8 | PT4115 constant-current LED driver + INA219 in the LED- wire per channel | Watts, e.g. `0.00W` |
| External | 4 | plain PWM, no sensing | percent, e.g. `0%` |

Both groups are dimmed by the Blue Pill's own timers (1 kHz, 16-bit; see
[`wiring.md`](wiring.md) for the pins, the power and the CAN frames). A
main channel's pulse is never shorter than the driver takes (low levels
skip periods instead - pulse density) and the period varies at random by
+-12 % (no beat against the INA219's sampling); channel 1 is DC-dimmed
through an RC filter on DIM ([`schematics/channel_dc.svg`](schematics/channel_dc.svg)). On
power-up, before any command is received, every channel is 0. The node
posts a heartbeat once per second.

Each main channel's **max power is kept in the node** (flash) and
enforced there: the node steers the duty by the measured power and never
goes above the max, whatever target arrives; a fault (over the max, a
silent sensor, an open string) switches the channel off. NexusEdge writes
and reads the max over CAN (`wiring.md`, 0x335 / 0x336 / 0x339) - the
process side of that is still to come: until then the max shown in
NexusEdge is the process's own copy.

## Channel behavior

- **Main channels**: the process sends a *target* power in Watts. The
  node ramps its physical output smoothly from the current value to the
  target (about 2 seconds), so re-targeting mid-ramp redirects smoothly
  instead of restarting. It reports back the *measured* power (INA219 current x the string's voltage),
  not the target.
- **External channels**: the process sends a *target* percent, and the
  node applies it immediately - any smoothing (e.g. for a blink
  reaction) happens in the process, not the firmware.

## Devices (21, all read/write except heartbeat)

8x main-channel target (Watts) + 8x main-channel actual (Watts) + 4x
external-channel dimmer (%) + 1x heartbeat.

## Channel roles

- **Main channels** are the aquarium's real lighting - what a Template
  (see below) actually sets. A channel can be flagged **Plant**, meaning
  it drives a specialized grow-light LED string over the planted
  substrate; the process tracks Plant-channel power separately from the
  rest (`plantPowerW`/`nonPlantPowerW`, see "Process detail" below), so
  the grower can see how much light the aquascape itself is getting.
- **External channels** carry no schedule of their own - they normally
  sit idle and only react to Warning/Error conditions (see below).

## Configuring it (process Settings popup)

The shared process's Settings popup is organized into tabs: **System**
(standard tab/message-casting-group config), **Configuration**,
**Messages**, **Main Channels**, **External Channels**.

- **Configuration** - power-check tuning (tolerance %, error grace
  period in seconds, check interval in seconds - see "Power-error
  detection" below), button idle timeout in minutes (how long the panel
  can sit in Manual before auto-reverting to Auto).
- **Messages** - which message group(s) this process reacts to. Their
  combined Warning/Error state drives both the external-channel blink
  reaction and the panel's buzzer.
- **Main Channels** - one row per channel: Name, Color, **Plant**
  toggle, **Max power** (a hard Watt ceiling the process will never
  command above, even if a Template's spectrum asks for more), and an
  **Enabled** switch. A disabled channel is fully hidden from the rest
  of the UI and never written to.
- **External Channels** - one row per channel: Name, Color, **Warning
  React** / **Error React** checkboxes (does this channel flash when the
  configured message group has an active Warning / Error), and an
  **Enabled** switch (same hide-when-off behavior as main channels).

## Power-error detection

Every tick, for each enabled main channel with a target above 0: if the
measured output stays below target by more than the configured
tolerance, *and* it's been longer than the configured grace period since
the target last changed (so a channel still ramping toward a fresh
target isn't flagged early), the process raises an Error for that
channel and marks itself critical. This is what actually catches a dead
LED driver, a blown fuse, or a miswired channel.

## Process detail (Processes page, expandable row)

- **Control** - current mode (AUTO/MANUAL), current template name, and
  live power totals (overall, Plant channels, non-Plant channels).
- **Programs** - placeholder. The daily light-schedule engine (the
  minute-by-channel "ADLT" table simulating a natural day) is a
  separate, not-yet-built task. Until it exists, AUTO mode simply holds
  every main channel at 0W; use Manual mode (the panel's Button 2, or a
  direct device override) to get any light out of the fixture.
- **Templates** - CRUD for lighting templates: a name, a base power in
  Watts, and one 0-100% spectrum slider per main channel (channel
  name/color come from this process's own Main Channels config, not
  from the template). Exactly one template is always the default; the
  last remaining template can't be deleted.

## Known limitations

- The daily program/ADLT engine isn't implemented (tracked separately).
- The perfboard prototype runs on the Raspberry Pi's CAN bus (the demo's
  instance stays simulated). Its PT4115 drivers (~1 A shunts) limit the
  low end: under ~0.5 % duty the pulse-density pattern flickers visibly,
  and the DC-dimmed channel 1 starts at 16 % of its driver's current.
  The next board's custom driver and the measurements behind it -
  [`next-board.md`](next-board.md).
- The `heartbeat` device type's shared library profile hardcodes CAN ID
  `0x301`; that's fine with a single physical instance, but needs a
  per-instance override before more than one physical node of any kind
  is on the bus at once.
