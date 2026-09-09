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
devices).

**Fully privately owned as of 2026-08-24** - originally built directly
in nexus-edge core (2026-08-23), then relocated here in its entirety
(node/device Library packages, firmware, the process, the
`light_templates` CRUD entity, all UI) once core gained the two missing
extension points (private node-type Library packages, private
process-kind UI panels - core's own `AGENTS.md` section 71) that made
the relocation possible. Nothing aquarium-domain-specific remains in
core, including in its git history - this is deliberate: unlike Control
Node/Weather Node above (generic infrastructure, tested via this
project but not aquarium-specific), this domain may become a separate
commercial product later and must not carry any coupling to core's own
repo/history.

**Device modeling**: each main lighting channel is 2 separate Devices
(target + actual), not 1 composite - the same "actuator + sensor,
different physical sources" shape `example-thermal-node`'s own
`heater`/`cooler`/`temperature` split already established, reused
directly rather than adding a new EdgeX-resource-per-direction
capability field.

**Library packages** (private, `plugins/`, kind `node`/`device` per
core's `libraryCatalog.ts` private walk - core's `AGENTS.md` section 71):
`plugins/nodes/aquarium-light-control/` (`supports: light-power-target,
light-power-actual, light-dimmer, heartbeat` - 21 devices on a real
instance) and `plugins/nodes/aquarium-light-control-panel/` (`supports:
display, event-counter, passive-buzzer, heartbeat` - 6 devices).
`plugins/devices/{light-power-target,light-power-actual,light-dimmer,
display,event-counter}/` - the 5 device types these nodes need:
`light-power-target` (writable Float32 Watts), `light-power-actual`
(readOnly Float32 Watts), `light-dimmer` (writable Float32 % for the 4
external channels), `display` (writable String, value = lines joined by
`\n` - the first String-valued Device type the platform has ever had),
`event-counter` (readOnly Uint32 button-press counter, deliberately
separate from `heartbeat` so `heartbeat` keeps its own narrow "node
liveness" meaning). EdgeX profiles baked into
`extra-res/profiles/NexusEdge-{Display,EventCounter,LightDimmer,
LightPowerActual,LightPowerTarget}.yaml` (this project's own
`EXTRA_RES_DIR` merge, not core's `apps/device-service/res/profiles/`
anymore).

**Known, deliberately-not-fixed gap, documented in `event-counter`'s own
profile header**: `heartbeat`'s shared library profile hardcodes
`canId: "0x301"` directly in the profile YAML - fine while only one
physical instance exists per fleet, but every node type sharing the
unmodified profile (including both nodes here) would collide the moment
more than one goes `backend: physical` simultaneously. Real fix
(per-instance canId override) is its own separate pass, out of scope
here since both nodes stay `backend: virtual` this whole pass anyway.

**Firmware highlights** (both scaffolds untested - components not yet
ordered, same "build simulated first" order as Control Node/Weather
Node above): PCA9685 16-channel I2C PWM driver for the 12 PWM channels
(8 main + 4 external) that don't fit a Blue Pill's own timer/GPIO budget
alongside CAN+I2C, sharing I2C1 with 8× INA226 power sensors at
different addresses. Firmware-side button classification (debounce +
short/long-press timing done in firmware, reported via `event-counter`),
not raw state polling - the orchestrator's 1Hz tick could otherwise miss
a sub-second press. Fixed-step-size ramp (main channels ramp
target→actual over `RAMP_DURATION_MS` 2000ms in `RAMP_STEPS` 40 fixed
`RAMP_STEP_MS` 50ms ticks, so re-targeting mid-ramp smoothly redirects
instead of restarting); external channels apply instantly, per spec.
Display text has no CAN transport scheme yet (`oledDisplayShowText()`
exists standalone but `main.cpp` never calls it - deferred, both nodes
stay virtual this pass). `FIRMWARE_MAX_CHANNEL_POWER_W` (`main.cpp`,
20.0f) is a generic Watts→PWM-duty scale placeholder, NOT the real
per-channel limit - that's the process's own `maxPowerWatts` config
field, which the process should never command above in the first place.

- `migrations/003_seed_aquarium_light.sql` - both nodes, all 27 devices
  (`backend: virtual` - components not yet ordered), and the permanent
  `aquarium-light-control` process, seeded with real channel names/colors
  (Plant 1/2, Cold/Warm White, Red/Green/Blue, Spare for main; Red/Green/
  Blue/Spare for external) and the spec's own numeric defaults
  (`powerTolerancePercent: 5`, `powerErrorGraceSeconds: 5`,
  `powerCheckIntervalSeconds: 5`, `buttonIdleTimeoutMinutes: 5`).
- `migrations/004_create_light_templates.sql` - the `light_templates`
  table (`id, name UNIQUE, is_default` partial-unique-index,
  `base_power_watts, channel_spectrum` jsonb array, timestamps) - a real
  table, not `process.config`, since a template is user-authored content,
  not process wiring. Plain idempotent SQL (`CREATE TABLE IF NOT
  EXISTS`/`WHERE NOT EXISTS`), not a node-pg-migrate migration - this
  project's own `migrate-extra` convention (section headers above), run
  on every container start. The `WHERE NOT EXISTS (SELECT 1 FROM
  light_templates)` seed guard (not `ON CONFLICT (name)`) matters: a
  live DB whose one seeded row has since been renamed/deleted by real
  usage has no row literally named 'Default' left for a name-keyed guard
  to match, which would let the INSERT through to collide with the
  separate `is_default` partial-unique index instead - confirmed live
  against an already-customized DB, not just reasoned about.
- `plugins/aquarium-light-control/api.ts` - the `light_templates` CRUD
  routes (`GET/POST/PATCH /light-templates`, `POST .../set-default`,
  `DELETE` - blocks deleting the default and blocks deleting the last
  remaining row), no `requireAuth` (matches the sibling group-CRUD
  routes' own documented gap). Receives core's shared `pool` as its own
  Fastify `opts` (core's `apiPlugins.ts`, section 71) rather than
  importing `pg` itself - a private plugin file has no `pg` of its own to
  resolve at runtime.
- `plugins/aquarium-light-control/process.ts` - the process runner (dual-
  node heartbeat touch, button state machine, template resolution +
  channel writes, tolerance-check WEM, external-channel blink reaction,
  buzzer mute/alarm, display text composition). Reads templates via
  `apiClient.request<T>('/light-templates')` (core's generic escape
  hatch, section 71), not a dedicated typed method - this route is
  private to this project, core's `apiClient` has no reason to know its
  shape.
- `extra-res/devices/aquarium-light-control-devices.yaml` and
  `aquarium-light-control-panel-devices.yaml` - EdgeX device-list entries
  for both nodes. The panel's buzzer reuses the `NexusEdge-ActiveBuzzer`
  EdgeX profile (not a `NexusEdge-PassiveBuzzer`, which doesn't exist -
  `passive-buzzer`'s own device type deliberately shares active-buzzer's
  identical contract, hardware/firmware is the only distinction).

**Process-internal "Auto"/"Manual" lighting mode is NOT the platform's
Dual Devices Model AUTO/MANUAL** - every Device this process writes
always stays in platform AUTO; "Manual" here is a separate in-memory
state machine (`lightingMode` Map, `process.ts`) that changes what the
process itself computes and writes. Button 1 = "Auto+Mute" (switches
mode to Auto and mutes the buzzer for the current WEM signature, one
press, both together). Button 2 short-press: first press from Auto
enters Manual at index 0 ("lights off"), subsequent presses cycle
templates (alphabetical). Button 2 long-press: also enters Manual but
switches the cycling list to "full" (spec's own "не повертаємо" - no
going back to the previous list) and fires a fire-and-forget confirmation
beep, an accepted race against an active WEM alarm burst on the same
buzzer, not arbitrated. Idle-timeout auto-revert to Auto
(`buttonIdleTimeoutMinutes`, default 5) - a requirement the user
initially forgot to spec and added later in the same AGENTS_TO_DO.md
thread.

**UI** (`plugins/aquarium-light-control/ui/`, wired into core's
`processTypeRegistry` via this directory's own `register.js` - core's
`AGENTS.md` section 71): `AquariumLightControlPanel.jsx` (3 tabs -
Control/Programs/Templates, tabs conditionally rendered rather than
`CTabContent`/`CTabPanel` so an inactive tab doesn't keep fetching, same
idiom `LogsList.jsx` in core already established).
`AquariumLightControlTemplatesTab.jsx` - full Templates CRUD UI (list +
edit form: name, base-power stepper, 8 channel sliders labeled/colored
from the process's own `mainChannels` config).
`AquariumLightControlSettingsSection.jsx` - the Settings-popup section,
using core's `EXTRA_CONFIG_FIELD[kind] === '*'` sentinel (section 71)
since this section stages SEVERAL top-level config fields at once
(`messageGroupId`, `siestaEnabled`, `powerTolerancePercent`,
`powerErrorGraceSeconds`, `powerCheckIntervalSeconds`,
`buttonIdleTimeoutMinutes`, `mainChannels`, `externalChannels`), unlike
every other kind's single nested field.

**Two real generic-fallback bugs this surfaced in core's own
`DevSimulator.jsx`** (String-valued and integer-valued Devices had never
been exercised there before) are fixed and documented in core's own
`AGENTS.md` section 68 - the fix itself is generic, not aquarium-domain,
so it stays in core rather than being duplicated here.

**A third bug, private to this project, found during the 2026-08-24
relocation's own re-verification pass** (navigating away from the
Processes page after opening the Templates tab, which had never been
exercised in the original 2026-08-23 build/verify pass): `AquariumLightControlTemplatesTab.jsx`'s
`useEffect(reload, [])` passed an async-shaped arrow function
(`() => request(...).then(...).catch(...)`) directly as the effect
callback - React stores whatever a `useEffect` callback returns as the
unmount cleanup, and a Promise is not `undefined`, so React tried to
call the Promise itself as a function on unmount
(`TypeError: l is not a function`, minified). Fixed by wrapping the call
(`useEffect(() => { reload() }, [])`) so the effect returns nothing.
Pre-existing since the original build (confirmed via core's own git
history for the file before its removal), not introduced by the move -
simply never triggered before, since the original live-verify pass never
navigated away mid-tab.

Live-verified end to end, twice - the original 2026-08-23 build/verify
pass, and again 2026-08-24 after the full relocation out of core (Docker
rebuild across all 4 services, clean migration, all 27 devices
registered in EdgeX with zero errors, process ticks with zero errors of
its own). Browser-verified both times: Devices list (both node filters,
Node/Type columns resolving correctly against the new private Library
paths), Dev Simulator, the Processes page's 3-tab panel, full Templates
CRUD (create/edit/set-default/delete, including the "can't delete the
last template" guard - data survived the relocation unchanged, confirmed
via the API before/after), and the Settings popup's channel-config
section (saved, confirmed via the API). The Nodes page and Library
browser's own Nodes tab were re-checked specifically for the relocation
(icon column resolving against `plugins/nodes/`, no duplicate/orphaned
rows against the pre-existing `library_items.id`-keyed rows). Button-press
simulation (`event-counter` devices, via Dev Simulator) correctly drove
the Auto→Manual→template-cycling state machine, and the idle-timeout
auto-revert back to Auto fired on its own several minutes later - the
AGENTS_TO_DO.md thread's own after-the-fact addition to the spec,
confirmed live, not just coded. No physical hardware exists yet, same as
the other two nodes above.

**aquarium-light-simulation** (2026-08-29, nexus-edge core's own
`AGENTS.md` section 72 for the generic Simulation-process mechanism this
is the first real consumer of) - `plugins/aquarium-light-simulation/
process.ts`, one process ramping all 8 main channels' simulated `light-
power-actual` toward their own `light-power-target` (PT4115-style soft
start, `config.rampWattsPerSecond` default 8 - chosen so a full 0→20W
ramp finishes inside `aquarium-light-control`'s own
`powerErrorGraceSeconds` window, or that process's own tolerance check
would false-positive against a target change this one hasn't caught up
to yet). `migrations/005_seed_aquarium_light_simulation.sql` seeds the
one `processes` row (`type='simulation'`); `006_fix_light_simulation_
actions.sql` is a fixup for an empty `actions` array in an already-
seeded row from before `ProcessesTable.jsx`'s ON/OFF switch requirement
was understood (`migrate-extra` has no applied-file tracking, so a
seed-migration bug needs a follow-up migration, not just editing the
first one). `ui/AquariumLightSimulationPanel.jsx` is the Simulator-page
detail panel (ramp rate + all 8 channels' live target/actual/converged-
or-ramping badge); `ui/AquariumLightSimulationSettingsSection.jsx` is
its Settings-popup config form (ramp rate only).

**Target-range validation** (2026-08-30) - the runner now rejects a
target value outside the target device's own `capabilities.min/max`
(e.g. a manual override of -1W or above the configured 20W max) with
the same `setCritical`/`syncMessages` error-cast every other invalid-
input case here already uses, instead of ramping toward it anyway.

**D-Bus host Shutdown/Restart** (2026-08-30, core's own `AGENTS.md`
section 75 for the full mechanism) - this project's own `docker-
compose.yml` mounts `/run/dbus/system_bus_socket` into the `api`
service and sets `security_opt: [apparmor:unconfined]` on it (Docker's
own default AppArmor profile otherwise blocks any D-Bus call from a
container at all, confirmed live via the kernel audit log - not
optional, not aquarium-specific, but this is the compose file that
actually needs it). `SHUTDOWN_ENABLE`/`RESTART_ENABLE` both default
`false` in `.env.example`, same as core's own.

**Library entries for this project's own private process kinds**
(2026-08-30, core's own `AGENTS.md` section 74) - `plugins/processes/
{aquarium-light-control,aquarium-light-simulation,control-node,
weather-control}/library.json`, one per private process kind this
project registers, so the Type-column deep link on the Processes page
resolves for all four instead of 404ing (they had never had a Library
entry of any kind before this).
