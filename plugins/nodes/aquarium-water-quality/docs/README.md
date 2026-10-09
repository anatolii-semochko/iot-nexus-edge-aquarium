# Water Quality

Optional module - water chemistry probes: dissolved oxygen, conductivity, nitrate, ammonium.

Attaches to: `aquarium-control` (`nodes.parent_id`; the module needs the base module of its aquarium).

Virtual for now: the `aquarium-simulation` process of the aquarium writes its
sensors and plays the firmware (ramps, windows) while the node is in
simulated mode. Going physical is the node's simulated/physical switch.

## Devices

| Role | Type | What |
|---|---|---|
| `heartbeat` | `heartbeat` | Node liveness counter |
| `do-saturation` | `do-saturation` | Dissolved oxygen, % of saturation (shown to people) |
| `do-concentration` | `do-concentration` | Dissolved oxygen, mg/L (same probe; history/details) |
| `conductivity` | `conductivity` | Conductivity (EC), uS/cm - TDS is derived |
| `nitrate` | `nitrate` | Nitrate NO3, mg/L (ISE, optional) |
| `ammonium` | `ammonium` | Ammonium NH4, mg/L (ISE, optional) |
| `led-ok` | `led` | LED OK (green) |
| `led-warning` | `led` | LED Warning (yellow) |
| `led-alarm` | `led` | LED Alarm (red) |
| `buzzer` | `active-buzzer` | Alarm buzzer |

A process finds each device by its role (`capabilities.role`).

## Fail-safe

Sensors only - nothing to switch off. On loss of the orchestrator the LED Alarm
lights; the buzzer only if enabled for the node.

## Signaling

LEDs and buzzer show WEM states cast to this node by configuration
(the same message casting as the other signaling nodes), and the node's own
fail-safe state when the orchestrator is lost.

## Values and limits

DO is shown to people as % of saturation (100 % = in balance with air;
the agreed zones: red < 50, yellow 50-70, green 70-110, yellow 110-130,
red > 130). mg/L is kept in the history. EC (+ TDS) shows the overall
mineral load, NO3 the main plant nutrient and fish-waste product, and
NH4 is the alarm value (should be ~0). The zone limits are the
aquarium's gauge settings (dashboard). The base process raises their
WEM; this node's LEDs show them.

## Procedures - probe calibration (Tests & calibration -> Calibrate...)

| Probe | Reference | Default reminder |
|---|---|---|
| DO | 100 % in moist air (or air-saturated water) | 90 days |
| EC | 1413 uS/cm standard | 60 days |
| NO3 | 10 and 100 mg/L standards | 14 days |
| NH4 | 1 and 10 mg/L standards | 14 days |

Each step:
1. Rinse the probe and put it into the reference.
2. Wait until it is stable, then Record.
3. Save - the offset (and the slope with two points) is stored.

The value isn't used while calibrating. A fresh manual NO3/NH4 test
far from the probe also asks for calibration (ion-selective probes
drift).
