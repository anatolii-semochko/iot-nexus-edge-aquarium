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
