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

## Control (process `aquarium-co2-control`)

Never any CO2 in the dark. The CO2 window is the attached light's
period (start N min before the light comes on, stop N min before it
goes off), or a schedule without a light. Modes:
- **pH drop** (default, the professional method) - every morning, just
  before the window, the process takes the degassed water's pH as the
  baseline. Target = baseline - 1.0 (~30 mg/L CO2), +/- hysteresis. It
  doesn't depend on test-kit errors.
- **pH target** - two fields (open above / close below).
- **CO2 mg/L** - pH target from the latest KH manual test:
  CO2 = 3 KH 10^(7-pH).
- **Schedule** - open for the whole window. This is also the fallback
  for a failed pH sensor.

Fish safety: pH below the minimum or O2 below the minimum closes the
valve, in any mode. The base module also aerates below its emergency O2
level.

## Procedures

**Bubble rate** - set the regulator's needle valve until the bubble
counter shows a rate inside the warning band (default 40-80/min). The
process checks it after the valve settles (2 min - bubbles follow the
valve slowly); out of band = "adjust the CO2 regulator". Bubbles with
the valve closed = the valve leaks or sticks.

**CO2 storage** - 0 % = the minimum pressure that still pushes bubbles,
100 % = full (30 bar), both configured on the aquarium. Gas phase:
the amount is ~linear with pressure. Days left come from the daily
pressure trend. Swap or refill when the warning comes.

**pH probe calibration** - Tests & calibration -> pH -> Calibrate...:
1. Rinse the probe.
2. Buffer 7.00: wait until the reading is stable, then Record.
3. Rinse, then buffer 4.01: stable, then Record.
4. Save - offset and slope are stored.
During it CO2 stays closed. A reminder comes after the interval
(default 30 days), or when a fresh manual pH test differs from the
probe by more than 0.2.
