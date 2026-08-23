# AGENTS.md

Living technical reference for this repository. Read this file before making
changes; keep it updated whenever an important service, module, node, device,
or architectural decision is added — this file and `README.md` accordingly.

This project is a target project built on
[nexus-edge](https://github.com/anatolii-semochko/iot-nexus-edge) (Core+Base)
— see that repo's own `AGENTS.md` for the platform's architecture, tech
stack, and extension points. This file covers only what is specific to this
project.

---

## 1. Vision

**AI-powered Autonomous Aquatic Systems Platform.**

Global goal: maximum automation of maintenance and monitoring for a
freshwater aquarium of the Dutch-style planted-tank ("Dutch aquascape") kind.

The idea is a digital system for aquarium husbandry and equipment control
that collects and analyzes the state of the system, and on that basis makes
control decisions to reach the desired end state (in this case: a stable
planted tank). Decisions can be made by a human, an automated control
system, or an AI:

```
        Aquarium
           |
 Sensors / Servo Devices
           |
       Edge Net
           |
 Operations Validation
           |
           |- Smart Automated Control
           |- UI <-> Human
           |- AI
```

**Current status (2026-08-05): documentation/planning only.** No AI
integration work has started, and this update does not change the project's
development direction — it records the target physical topology and device
list below so implementation can be scoped against it later. The list will
be refined as hardware design progresses.

## 2. Physical topology (target)

The physical system is split across two nodes (STM32-based, physically
separated):

1. **Aquarium node** — inside the aquarium's cabinet/stand.
2. **Service node** — remote from the aquarium. Connected to it by three
   pipes (water outflow to service, water return to aquarium, drain to
   sewage) plus a CAN bus.

Water is drawn from the aquarium via the outflow line, runs through the
inter-node plumbing to the Service node, where water parameters are
measured, filtration happens, fresh water is topped up (on command), heating
is applied, fertilizer is injected, and CO2 is dosed — then the water
returns to the aquarium via the return line. Excess water displaced by the
fresh-water top-up is drained to sewage automatically.

## 3. Target device list — Aquarium node

Not yet built; this is the target scope for the physical device inventory.

**Sensors:**
- Led Grow 1 — power consumption
- Led Grow 2 — power consumption
- Led White Warm — power consumption
- Led White Cold — power consumption
- Led Red — power consumption
- Led Green — power consumption
- Led Blue — power consumption
- Water Surface Level (water pressure sensor)
- Button "Light On/Off/Auto"
- Button "Service Mode"
- Camera — forms a high-quality panoramic image of the aquarium, for
  AI-based analysis of plant and livestock condition

**Actuators:**
- Led Grow 1 — current control
- Led Grow 2 — current control
- Led White Warm — current control
- Led White Cold — current control
- Led Red — current control
- Led Green — current control
- Led Blue — current control
- Led Design Red — current control
- Led Design Green — current control
- Led Design Blue — current control
- Active Buzzer
- Display Panel

## 4. Target device list — Service node

Not yet built; this is the target scope for the physical device inventory.

**Sensors:**
- Water flow rate in the main circulation line
- Water temperature
- Dissolved oxygen
- pH
- Fresh-water supply pressure (presence of supply)
- Fresh-water supply flow rate
- CO2 pressure (post-regulator — supply control)
- CO2 pressure (pre-regulator — reserve/stock control)
- Button "Service Mode"

**Actuators:**
- Fresh-water supply valve
- CO2 supply valve
- Heater relay
- Liquid fertilizer dosing relay, channel 1
- Liquid fertilizer dosing relay, channel 2
- Liquid fertilizer dosing relay, channel 3
- Liquid fertilizer dosing relay, channel 4
- Liquid fertilizer dosing relay, channel 5
- UV sterilizer relay
- Active Buzzer
- Display Panel

## 5. Implemented so far

Everything in sections 3/4 above is still target-only vision - nothing
built yet. One piece of infrastructure IS real, though, and orthogonal
to the aquarium domain itself:

**Control Node** (2026-08-09, AGENTS_TO_DO.md "НОДА КОНТРОЛЮ") - a
Raspberry Pi watchdog board (STM32F103C8T6 + MCP2551, on this
enclosure's own CAN bus), not an aquarium-domain device from the list
above - it monitors the health of the control system itself (NexusEdge)
and the enclosure's own ambient temperature/humidity, independent of
whatever the Aquarium/Service nodes eventually do. Node + device
*types* live in nexus-edge core's own Library
(`devices/nodes/control-node/`, see that repo's `AGENTS.md` section 47
for the full design); this project owns the real instance:

- `migrations/001_seed_control_node.sql` - the node, its 9 devices
  (`backend: virtual` for now - no physical board/CAN transceiver wired
  yet), and the permanent `control-node` process.
- `plugins/control-node/process.ts` - the process runner (pulse write,
  heartbeat read/touch, temperature/humidity WEM thresholds).
- `extra-res/devices/control-node-devices.yaml` - EdgeX device-list
  entries for the 9 devices.

Verified live (software/backend only - no physical board exists yet,
see nexus-edge's own AGENTS.md section 47 for what's still
build/flash-untested in the firmware).

**Weather Node** (2026-08-23, AGENTS_TO_DO.md "Node Weather Control") -
another STM32F103C8T6 board, same non-aquarium-domain category as
Control Node above: an outdoor weather station (temperature, humidity,
pressure, raw + classified light level), independent of the
Aquarium/Service nodes' own eventual scope. Node + device types live in
nexus-edge core's own Library (`devices/nodes/weather-node/`, see that
repo's `AGENTS.md` section 66 for the full design, including why
`light-level` is the first Device type in the whole platform with no
EdgeX/hardware backend at all); this project owns the real instance:

- `migrations/002_seed_weather_node.sql` - the node, its 6 devices
  (`backend: virtual` for now - components ordered, not yet in hand),
  and the permanent `weather-control` process, seeded with a default
  even 6-way split of zone boundaries (retune once real day/night raw
  readings exist).
- `plugins/weather-control/process.ts` - the process runner (classifies
  the raw light reading against `config.zones` into the `light-level`
  Device via the new `PUT /devices/:id/reading`, touches node
  heartbeat on change). No Pulse/watchdog concept, unlike Control Node -
  this board only transmits, never receives.
- `extra-res/devices/weather-node-devices.yaml` - EdgeX device-list
  entries for the 5 hardware-backed devices (`light-level` has none).

Not yet verified live (seeded this session, not yet exercised against a
running stack) - and, same as Control Node, no physical board exists
yet either.

**Aquarium Light Control** (2026-08-23, AGENTS_TO_DO.md "Node Aquarium
Light"/"Node Aquarium Light Control Panel") - the first genuinely
Aquarium-domain node from sections 3/4's own target list, not
infrastructure. One physical light-control assembly, split across TWO
node instances sharing ONE orchestrator process: `aquarium-light-
control-01` (8 main channels × target+actual Device pair, 4 external
dimmer channels, heartbeat - 21 devices) and `aquarium-light-control-
panel-01` (display, buzzer, 3 button-press counters, heartbeat - 6
devices). Node + device types, firmware, and the process's own full
design (button state machine, tolerance/grace-period WEM checks, the new
`light_templates` CRUD entity, the two real DevSimulator bugs this
surfaced) all live in nexus-edge core's own `AGENTS.md` section 68 - this
project owns the real instance:

- `migrations/003_seed_aquarium_light.sql` - both nodes, all 27 devices
  (`backend: virtual` - components not yet ordered), and the permanent
  `aquarium-light-control` process, seeded with real channel names/colors
  (Plant 1/2, Cold/Warm White, Red/Green/Blue, Spare for main; Red/Green/
  Blue/Spare for external) and the spec's own numeric defaults
  (`powerTolerancePercent: 5`, `powerErrorGraceSeconds: 5`,
  `powerCheckIntervalSeconds: 5`, `buttonIdleTimeoutMinutes: 5`).
- `plugins/aquarium-light-control/process.ts` - the process runner (dual-
  node heartbeat touch, button state machine, template resolution +
  channel writes, tolerance-check WEM, external-channel blink reaction,
  buzzer mute/alarm, display text composition).
- `extra-res/devices/aquarium-light-control-devices.yaml` and
  `aquarium-light-control-panel-devices.yaml` - EdgeX device-list entries
  for both nodes. The panel's buzzer reuses the `NexusEdge-ActiveBuzzer`
  EdgeX profile (not a `NexusEdge-PassiveBuzzer`, which doesn't exist -
  `passive-buzzer`'s own device type deliberately shares active-buzzer's
  identical contract, hardware/firmware is the only distinction).

Live-verified end to end - Docker rebuild across all 4 services, clean
migration, all 27 devices registered in EdgeX with zero errors, process
ticks with zero errors of its own. Browser-verified: Devices list (both
node filters), Dev Simulator (after fixing the two bugs documented in
core's section 68), the Processes page's 3-tab panel, full Templates CRUD
(create/edit/set-default/delete, including the "can't delete the last
template" guard), and the Settings popup's channel-config section
(saved, confirmed via the API). Button-press simulation (`event-counter`
devices, via Dev Simulator) correctly drove the Auto→Manual→template-
cycling state machine, and the idle-timeout auto-revert back to Auto
fired on its own several minutes later - the AGENTS_TO_DO.md thread's own
after-the-fact addition to the spec, confirmed live, not just coded. No
physical hardware exists yet, same as the other two nodes above.
