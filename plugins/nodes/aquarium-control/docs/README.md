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
| `leak` | `level-switch` | Leak sensor on the floor under the cabinet - wet = true |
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

## Control (process `aquarium-control`)

- **Heater** - thermostat between "on below" / "off above". Always off
  on a failed water-temperature sensor. Optionally also off with no flow
  or a low water level.
- **Circulation pump** - stepless PWM. The target is a FLOW in L/h; the
  process finds the power (feed-forward from the calibration curve, then
  a slow correction). Warns when even 100 % can't reach the target.
- **Aeration** - by schedule, or by dissolved O2 % (needs a Water
  Quality module; a failed O2 sensor falls back to the schedule).
  Below the emergency O2 level it always runs.
- **Daily water change** - N % of the volume a day, in equal doses at
  the configured times (1-24). Each dose = one valve window, sized 2x
  the expected time. The fresh-water meter measures it, and the valve
  closes when it is complete. The dose is refused or stopped on low
  supply pressure, a meter that doesn't move, timeout, overflow, or low
  level (optional). The meter moving with the valve closed = the valve
  leaks.
- **UV** - by schedule; lamp hours are counted, with a reminder at 5 %
  life left.
- **Water level** - two discrete detectors: overflow (drain blocked)
  stops fresh water; low (leak) stops what the settings select (pump,
  heater, dosing, water change, UV).
- **Water on the floor** - the leak sensor (optional) wet: the fresh
  water stops at once (always), the circulation pump too if chosen in
  Service -> System. An error calls the person.

## Procedures

**Flow calibration** - after cleaning the biofilter:
1. Panel: "Filter cleaned - calibrate".
2. The pump stops until the flow reads ~0, then sweeps 0 -> 100 % over
   1-5 min (default 3).
3. The flow at every 1 % is stored: the 100 % reference that clogging
   is measured against.

**Optional filter** (e.g. a sand filter in series, normally bypassed):
1. Turn the valve so the filter is in line.
2. Panel: "<filter>: put in line".
3. Calibrate again: a second curve, for this path.
4. Turn it back and mark "back to bypass".
Clogging always uses the curve of the current path.

**Treatment** (biological bloom):
1. Panel: "Start treatment" - the UV runs on the treatment schedule for
   N days.
2. Put the optional filter in line.
3. When the treatment ends, a message reminds you to go back to bypass.

**Fresh-water filter cartridges** - three, each with its own name,
capacity (settings, Water change tab), liters and days left. Replace
one, then press "Replaced" on its row in the panel - only that one's
liters restart from its capacity. A warning / an error when its share
left drops to the set percents.

**UV lamp** - replace it, then "Lamp replaced".

**Fresh-water meter calibration** (pulses per liter) - firmware side,
not built yet: fill a known volume and compare it with the meter.
