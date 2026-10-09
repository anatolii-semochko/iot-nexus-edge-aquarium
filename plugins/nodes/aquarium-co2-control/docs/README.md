# CO2 Control

Optional module - pH-driven CO2 injection: pH probe, CO2 storage pressure, bubble counter, CO2 valve.

Attaches to: `aquarium-control` (`nodes.parent_id`; the module needs the base module of its aquarium).

Virtual for now: the `aquarium-simulation` process of the aquarium writes its
sensors and plays the firmware (ramps, windows) while the node is in
simulated mode. Going physical is the node's simulated/physical switch.

## Devices

| Role | Type | What |
|---|---|---|
| `heartbeat` | `heartbeat` | Node liveness counter |
| `ph` | `ph` | pH probe |
| `ph-temperature` | `temperature` | pH probe's own temperature sensor (optional; else the aquarium's water temperature) |
| `cylinder-pressure` | `gauge-pressure` | CO2 storage pressure (cylinders, gas phase, 0-30 bar) |
| `bubble-counter` | `event-counter` | Optical bubble counter - cumulative bubbles |
| `co2-valve` | `timed-output` | CO2 solenoid - held open by a lease the process renews |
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
| `co2-valve` | closed (the lease ends on its own) |

LED Alarm lights; the buzzer sounds only if enabled for the node (off by default).
Back to normal automatically when the orchestrator is heard again.

## Signaling

LEDs and buzzer show WEM states cast to this node by configuration
(the same message casting as the other signaling nodes), and the node's own
fail-safe state when the orchestrator is lost.
