# Aquarium Light Control

STM32 node that drives the aquarium's lighting. Two independent channel
groups on one board:

- **Main lighting** (8 channels) - the tank's own internal light source,
  controlled in Watts.
- **External lighting** (4 channels) - decorative lighting around the
  tank, controlled in percent.

Physically its own CAN node with its own heartbeat, but it shares one
orchestrator process (`aquarium-light-control`) with the companion
[Aquarium Light Control Panel](../../aquarium-light-control-panel/docs/README.md)
node - see that node's docs for the manual-control side of things.

## Hardware

| Group | Channels | Sensing | UI value |
|---|---|---|---|
| Main | 8 | PT4115 constant-current LED driver + INA226 power monitor per channel | Watts, e.g. `0.00W` |
| External | 4 | plain PWM, no sensing | percent, e.g. `0%` |

Both groups share one PCA9685 16-channel I2C PWM expander (see
[`wiring.md`](wiring.md) for the full pin/bus reference). On power-up,
before any command is received, every channel is 0. The node posts a
heartbeat once per second.

## Channel behavior

- **Main channels**: the process sends a *target* power in Watts. The
  node ramps its physical output smoothly from the current value to the
  target (about 2 seconds), so re-targeting mid-ramp redirects smoothly
  instead of restarting. It reports back the *measured* power (INA226),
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
  it drives a specialized grow-light LED string; Plant channels are the
  ones affected by **Siesta** (a midday pause in a channel's own level,
  meant to split the active photosynthesis phase in two and slow algae
  growth - not implemented in the control logic yet, only the flag and
  its visibility rule exist so far).
- **External channels** carry no schedule of their own - they normally
  sit idle and only react to Warning/Error conditions (see below).

## Configuring it (process Settings popup)

The shared process's Settings popup is organized into tabs: **System**
(standard tab/message-casting-group config), **Configuration**,
**Messages**, **Main Channels**, **External Channels**.

- **Configuration** - power-check tuning (tolerance %, error grace
  period in seconds, check interval in seconds - see "Power-error
  detection" below), button idle timeout in minutes (how long the panel
  can sit in Manual before auto-reverting to Auto), and a **Siesta**
  toggle (only shown once at least one main channel is marked Plant).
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
  live power totals (overall, Siesta channels, non-Siesta channels).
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
- No physical board exists yet - this node stays `backend: virtual`
  until hardware is assembled and flashed.
- The `heartbeat` device type's shared library profile hardcodes CAN ID
  `0x301`; that's fine with a single physical instance, but needs a
  per-instance override before more than one physical node of any kind
  is on the bus at once.
