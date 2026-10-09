# Aquarium Control

Base module of an aquarium - heating, circulation pump with flow loop, aeration, daily water change, UV, water level, room temperature.

Base module - other aquarium modules attach to it. Its name is the aquarium's name.

Virtual for now: the `aquarium-simulation` process of the aquarium writes its
sensors and plays the firmware (ramps, windows) while the node is in
simulated mode. Going physical is the node's simulated/physical switch.

## Devices

| Role | Type | What |
|---|---|---|
| `heartbeat` | `heartbeat` | Node liveness counter |
| `water-temperature` | `temperature` | Water temperature, TMP117 (I2C) in a sealed sleeve |
| `room-temperature` | `temperature` | Room (ambient) temperature |
| `circulation-flow` | `water-flow` | Flow of the service loop, ultrasonic RS-485 meter |
| `circulation-pump` | `pump-power` | Service-loop pump power 0-100 % (24 V PWM, stepless, ramped) |
| `heater` | `relay` | Heater relay |
| `aeration` | `relay` | Air compressor relay (aeration) |
| `uv` | `relay` | UV sterilizer relay |
| `level-high` | `level-switch` | Upper level detector - overflow (drain blocked) |
| `level-low` | `level-switch` | Lower level detector - low level (leak) |
| `fresh-water-counter` | `volume-counter` | Fresh-water meter, cumulative liters |
| `fresh-water-pressure` | `gauge-pressure` | Fresh-water supply pressure |
| `fresh-water-valve` | `timed-output` | Fresh-water valve - open window, the node closes it itself |
| `buzzer` | `active-buzzer` | Alarm buzzer |

A process finds each device by its role (`capabilities.role`).

## Fail-safe

On loss of the orchestrator (no command/heartbeat from it for the node's
configured timeout - seconds, per node) the node goes fail-safe on its own:

| Device | Fail-safe state |
|---|---|
| `heater` | off |
| `fresh-water-valve` | closed (its window also ends on its own) |
| `uv` | off |
| `aeration` | ON - oxygen is the first thing fish need |
| `circulation-pump` | keeps its last power |

LED Alarm lights; the buzzer sounds only if enabled for the node (off by default).
Back to normal automatically when the orchestrator is heard again.
