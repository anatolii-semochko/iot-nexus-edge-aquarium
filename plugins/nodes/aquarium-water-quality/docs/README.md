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
