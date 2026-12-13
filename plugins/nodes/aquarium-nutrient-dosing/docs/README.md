# Nutrient Dosing

Optional module - 5 fertilizer channels: bottle level sensor, peristaltic pump, pump current per channel.

Attaches to: `aquarium-control` (`nodes.parent_id`; the module needs the base module of its aquarium).

Virtual for now: the `aquarium-simulation` process of the aquarium writes its
sensors and plays the firmware (ramps, windows) while the node is in
simulated mode. Going physical is the node's simulated/physical switch.

## Devices

| Role | Type | What |
|---|---|---|
| `heartbeat` | `heartbeat` | Node liveness counter |
| `bottle-1-level` | `bottle-level` | Channel 1 bottle level, raw (calibrated to ml by the process) |
| `bottle-2-level` | `bottle-level` | Channel 2 bottle level, raw (calibrated to ml by the process) |
| `bottle-3-level` | `bottle-level` | Channel 3 bottle level, raw (calibrated to ml by the process) |
| `bottle-4-level` | `bottle-level` | Channel 4 bottle level, raw (calibrated to ml by the process) |
| `bottle-5-level` | `bottle-level` | Channel 5 bottle level, raw (calibrated to ml by the process) |
| `pump-1` | `timed-output` | Channel 1 peristaltic pump - one dose = one window in ms |
| `pump-2` | `timed-output` | Channel 2 peristaltic pump - one dose = one window in ms |
| `pump-3` | `timed-output` | Channel 3 peristaltic pump - one dose = one window in ms |
| `pump-4` | `timed-output` | Channel 4 peristaltic pump - one dose = one window in ms |
| `pump-5` | `timed-output` | Channel 5 peristaltic pump - one dose = one window in ms |
| `pump-1-current` | `pump-current` | Channel 1 pump current, mA |
| `pump-2-current` | `pump-current` | Channel 2 pump current, mA |
| `pump-3-current` | `pump-current` | Channel 3 pump current, mA |
| `pump-4-current` | `pump-current` | Channel 4 pump current, mA |
| `pump-5-current` | `pump-current` | Channel 5 pump current, mA |
| `led-ok` | `led` | LED OK (green) |
| `led-warning` | `led` | LED Warning (yellow) |
| `led-alarm` | `led` | LED Alarm (red) |
| `buzzer` | `active-buzzer` | Alarm buzzer |

A process finds each device by its role (`capabilities.role`).

## Fail-safe

On loss of the orchestrator (no command/heartbeat from it for the node's
configured timeout - seconds, per node) the node goes fail-safe on its own:

| Device | Fail-safe state |
|---|---|
| `pump-1..5` | stopped (a running dose still ends on its own window) |

LED Alarm lights; the buzzer sounds only if enabled for the node (off by default).
Back to normal automatically when the orchestrator is heard again.

## Signaling

LEDs and buzzer show WEM states cast to this node by configuration
(the same message casting as the other signaling nodes), and the node's own
fail-safe state when the orchestrator is lost.

## Dosing (process `aquarium-nutrient-dosing`)

One dose per channel a day, before photosynthesis: at a set time, or
automatically N min before the attached light comes on. Channels are
dosed one after another, with a pause (e.g. Fe and P never together).
A dose is one pump window: the node ends it even without the
orchestrator. While a pump runs, its current must stay in the
configured band - below = dry run / no pump, above = jammed / blocked
hose.

**Daily check** - once a day, before the dose, the bottle's level drop
since the last refill is compared with what was dispensed (after at
least 100 ml - the level sensor's noise is a few ml):
- more than 5 % off = a warning (once);
- more than 10 % off = an error, active until the next check or a
  refill.
Either one means: recalibrate the pump or check the hose.

## Procedures (both batch: any set of channels at once)

**Bottle level sensors** (resistive, not linear) - with water:
1. Choose the channels and the portion (e.g. 50 ml).
2. Empty the bottles -> Start (point 0).
3. Pour one portion into each bottle -> Next. Repeat until full.
4. Finish - a raw -> ml table per bottle.

**Dosing pumps** - pulses, so start/stop transients are included:
1. Calibrate the level sensors first (recommended; the process doesn't
   check).
2. Fill the bottles to 100 % with water (it goes into the aquarium).
3. Start - pulses of 30 s with 10 s pauses (both configurable) until
   the level sensor shows each bottle empty.
4. Rate = bottle volume / pumping time.

Refill the bottles with fertilizer afterwards.
