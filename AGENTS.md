# AGENTS.md

Living technical reference for this repository. Read this file before making
changes; keep it updated whenever an important service, module, node, device,
or architectural decision is added — this file and `README.md` accordingly.

This project is a target project built on
[Rasbora](https://github.com/anatolii-semochko/rasbora) (Core+Base)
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

**Current status** - section 2a. References to `AGENTS_TO_DO.md` are to
the author's working journal, which is not in the repository.

## 2. Product, modules and fleet (2026-10-09)

Decisions from the AGENTS_TO_DO.md planning rounds (2026-10-07..09).
They supersede the earlier two-node "Aquarium node / Service node" target
(still in git history).

**Goals.**
1. The software must be as complete as possible, so the physical build
   later is fast. Only the light node is built physically now (a prototype). Every other node is virtual: simulation processes feed its
   sensors, and control processes run continuously with settings, logs
   and history. Going physical later is the per-node simulated/physical
   switch (core section 48), with no code change.
2. A public example of a complete system on Rasbora, for aquarists
   and equipment makers. The public site, documentation with
   images and the demo stand go on rasbora.org (nexus-edge.xyz and
   .fun are reserves). That is a separate, later step.

**Repositories.** Rasbora and rasbora-aquarium are public (this
one since 2026-12-26). The code - Apache-2.0 (`LICENSE`); the pictures,
the screenshots and the name are not covered (`NOTICE`). "Private"
below, said of a package, means "of this project, not of the core".

**Modules.** The product is sold and upgraded in modules. Every module
has a version; later versions may support other device models and sets.
Compatibility of all blocks and sensors has to be checked everywhere.

| Module | Node | Role |
|---|---|---|
| Aquarium Control | base, required | heating, circulation pump (smooth PWM, flow loop), aeration (schedule), daily water change, UV, water level, room temperature, optional filter |
| CO2 Control | optional, needs base | pH (+ its temperature), cylinder pressure, bubble counter, CO2 valve |
| Water Quality | optional, needs base | DO (%), EC (µS/cm), NO3, NH4 - each an optional device |
| Nutrient Dosing | optional, needs base | 5 channels: bottle level sensors, peristaltic pumps |
| Light Control | autonomous, may attach to a base | main light (a perfboard prototype) + panel (not built yet) |
| Service Panel | later | not designed yet |

All of them are STM32F103 + CAN on one bus. A sensor on RS-485 (the flow
meter) is polled by its node over Modbus RTU and reported over CAN. The
AI camera and AI control are a separate later step. Firmware for the
virtual nodes is not written now; hardware will change before it is
built.

**Fleet.** One Pi (orchestrator) serves a park of equipment: e.g. a
building with several aquariums of different configurations on one bus.
- Each aquarium = one Aquarium Control node; the aquarium's name is that
  node's name.
- Optional nodes are attached to it by id (`nodes.parent_id`, core
  section 87; each node type lists its allowed parents in `node.yaml`
  `parents:`). A Light Control node may stay unattached.
- Each Aquarium Control has its own control process, and its own
  simulation process while virtual. The dashboard works per aquarium.
- Absent modules show on the aquarium scene and in the gauges as
  "unavailable" placeholders: nothing is re-laid out, and the placeholder
  also advertises the upgrade.
- Options that need a missing module are unavailable in that aquarium's
  settings. Examples: "dose before photosynthesis" or "CO2 only in the
  light period" without a light (a simple day/night schedule is used
  instead); "aeration by O2" without Water Quality.

**No name-based coupling** (core section 87): runtime code addresses
nodes, devices and processes by id, never by display name or "first row
of kind X". New instances' EdgeX device names carry the instance seed
key (`<seed_key>-<device>`).

Detailed requirements for each module (control modes, protections,
calibration procedures, fail-safe, simulation model) live in that
module's own section, written as it is built.

## 2a. Current state - read first (2026-10-16)

Section 3 is chronological: an older section may describe what a later
one replaced. The current conventions, each detailed in its section at
the end of the file:
- Migrations (`migrations/*.sql`) - applied by the core api once each
  (`extra_migrations`), automatically or on confirmation (Service ->
  Database -> Migrations); the `migrate-extra` container is gone. A
  destructive migration is safe.
- Devices are found by role (`capabilities.role`) - the light's too
  (`aquarium-light-control/lightDevices.ts`); no device ids in configs.
- Configs: defaults + field rules per module (`*Config.ts`) -> JSON
  Schemas the core checks edits by; one-shot commands are process
  commands (`takeCommands`), not `config.actionRequest`; edits carry the
  section stamps they saw.
- History / statistics - the core's time series (`seriesDefaults.ts`,
  `metrics.values`); `aquarium_history` dropped (migration 043). Logged values'
  policies - Service -> Settings -> Logs.
- Safety rules - one evaluator (`safety.ts`); messages name their service
  (`subject`); the MAINTENANCE list is computed by the base process
  (`metrics.maintenance`, `maintenance.ts`).
- Caches follow the core's change events; daily events across DST -
  `dueOccurrence` (services.ts).
- The dashboard: `AquariumView` draws, `AquariumDashboard` is live only,
  the demo is `plugins/aquarium-demo`; Dashboard cards with avatars (the
  scene, the newest photo).

## 3. Implemented so far

(History below is chronological. The earlier "sections 3/4" target
device lists it mentions were replaced by section 2's module table.)

One piece of infrastructure, orthogonal to the aquarium domain itself:

**Control Node** (2026-08-09, AGENTS_TO_DO.md "НОДА КОНТРОЛЮ") - a
Raspberry Pi watchdog board (STM32F103C8T6 + MCP2551, on this
enclosure's own CAN bus), not an aquarium-domain device from the list
above - it monitors the health of the control system itself (Rasbora)
and the enclosure's own ambient temperature/humidity, independent of
whatever the Aquarium/Service nodes eventually do. Node + device
*types* live in Rasbora core's own Library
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
see Rasbora's own AGENTS.md section 47 for what's still
build/flash-untested in the firmware).

Raspberry Control Node (2026-11-28, the Raspberry Control Board prototype -
firmware with INA226, fan PWM, CAN IDs 0x306-0x309; Rasbora
devices/nodes/control-node/docs/README.md):
- Every reading is on the bus now: `extra-res/profiles/Rasbora-ControlNode-*`
  (Env 0x302, Power 0x306 / 0x307, Fan 0x308 / 0x309, Indicators 0x303-0x305)
  - node-specific multi-resource profiles, since canId lives on the profile
  and the shared one-value profiles can't carry it; the CAN codec reads
  Bool / Int32 / Uint32 / Float32 only (the fan frames use Uint32 fields).
  New EdgeX devices `control-node-can-*` (an existing EdgeX device keeps its
  old profile); `migrations/041_control_node_board.sql` moves the rows to them,
  adds supply voltage / current / power and fan / fan duty / fan failsafe, and
  the process's new settings' defaults (a person's value wins).
- `plugins/control-node/process.ts`: every device optional - a missing id, a
  NaN (the firmware's "no module") or a reading older than `readingStaleS` is
  "no reading"; two-sided ranges for the enclosure climate and the Pi's 5 V
  supply; the fan curve "temperature -> %" (SoC / enclosure / the hotter),
  hysteresis on the way down, the command every tick (the firmware's
  keepalive - 100 % by itself after 10 s without one); modes auto / manual /
  off (the node decides); a warning when the node stays on its failsafe while
  commands go out; series declared for the panel's chart.
- `plugins/control-node/ui/`: the panel (status line, gauges, supply, LED
  mirrors, today's chart) replaces the core's simpler ControlNodePanel (the
  plugin registers after the built-ins); the settings (Climate / Supply / Fan
  with the curve editor) in the process's Settings popup.

CAN on the Pi (2026-11-28, Raspberry Control Board prototype: MCP2515 on
SPI0, `dtoverlay=mcp2515-can0,oscillator=8000000,interrupt=25`): the host's
`can0` lives inside device-service's network namespace. The unit
`systemd/rasbora-can-attach.service` (`make install-can-autostart`) runs
`scripts/wait-and-attach-can-bus.sh` permanently - it attaches at boot and
again whenever device-service restarts or is recreated (its namespace dies,
`can0` falls back to the host - it was a boot-time one-shot before and the
bus stayed dead after such a restart); `restart-ms 100` - the interface
leaves bus-off by itself.

**Weather Node** (2026-08-23, AGENTS_TO_DO.md "Node Weather Control") -
another STM32F103C8T6 board, same non-aquarium-domain category as
Control Node above: an outdoor weather station (temperature, humidity,
pressure, raw + classified light level), independent of the
Aquarium/Service nodes' own eventual scope. Node + device types live in
Rasbora core's own Library (`devices/nodes/weather-node/`, see that
repo's `AGENTS.md` section 66 for the full design, including why
`light-level` is the first Device type in the whole platform with no
EdgeX/hardware backend at all); this project owns the real instance:

- `migrations/002_seed_weather_node.sql` - the node, its 6 devices
  (`backend: virtual` for now - components ordered, not yet in hand),
  and the permanent `weather-control` process, seeded with a default
  even 6-way split of zone boundaries (retune once real day/night raw
  readings exist).
- The process kind itself is a public CORE Library package since
  2026-10-19 (Rasbora `devices/processes/weather-control/` - runner,
  panel, zones section, Dashboard "Weather" component); this project
  depends on it and owns only the instance above. Migration 044 adds the
  node's wind-speed and rain devices (EdgeX list too) and their ids to the
  process config; the forecast location (`config.forecast`) is not set
  here - the demo sets its own.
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
in Rasbora core (2026-08-23), then relocated here in its entirety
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

**Device modeling**: each Main Light channel is 2 separate Devices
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
`extra-res/profiles/Rasbora-{Display,EventCounter,LightDimmer,
LightPowerActual,LightPowerTarget}.yaml` (this project's own
`EXTRA_RES_DIR` merge, not core's `apps/device-service/res/profiles/`
anymore).

**CAN addressing**: a device's own transport may set `canId` /
`byteOffset` (and a leading-byte `prefix`) over its profile's - core's
device-service, 2026-12-06 - so one profile serves every channel and the
light node's heartbeat is `0x320`, not the shared profile's `0x301`.

**Firmware** - superseded by the perfboard prototype (section "The light
node on the real board", end of this file): the Blue Pill's own timers
instead of a PCA9685, an INA219 per main channel and an INA226 for the
supply, each channel's max kept and enforced by the node. The panel
node's firmware (buttons via `event-counter`, the display) is still a
scaffold - the panel stays virtual.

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
  The templates and the day's plan (DMCTW) come through the platform's
  reference cache (`ctx.cachedRead`, invalidated by their tables' change
  events - 2026-11-06), not read every tick.
- `extra-res/devices/aquarium-light-control-devices.yaml` and
  `aquarium-light-control-panel-devices.yaml` - EdgeX device-list entries
  for both nodes. The panel's buzzer reuses the `Rasbora-ActiveBuzzer`
  EdgeX profile (not a `Rasbora-PassiveBuzzer`, which doesn't exist -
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
(`messageGroupId`, `powerTolerancePercent`,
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

**aquarium-light-simulation** (2026-08-29, Rasbora core's own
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
{aquarium-light-control,aquarium-light-simulation,control-node}/
library.json`, one per private process kind this project registers
(weather-control moved to the CORE Library 2026-10-19), so the
Type-column deep link on the Processes page resolves instead of 404ing (they had never had a Library
entry of any kind before this).

**Siesta removal + Plant channel correction** (2026-08-31,
AGENTS_TO_DO.md's own Light Program Editor feedback round) - the old
per-channel `siestaEnabled` checkbox and its Settings-tab entry were
removed entirely (a design mistake per the user - it manipulated each
channel's own spectrum ratio; a future Siesta will instead be a whole-
spectrum power-dip scenario inside the not-yet-built Power Curves/
Program editor). The `isPlant` per-channel flag and its `plantPowerW`/
`nonPlantPowerW` metrics are UNRELATED and were briefly over-removed in
the same pass, then restored - they're the grower's own live signal for
how much light the planted substrate is getting, independent of the
Siesta redesign. Control tab order is Plant power -> Total power ->
Non-plant power (not the reverse - confirmed by the user).

**Light Program Editor, step 1: Light Profiles rename + icon field**
(2026-09-01) - first slice of the larger Light Program Editor roadmap
(AGENTS_TO_DO.md has the full 10-step plan and the Q&A that unblocked
it). "Templates" tab renamed to "Light Profiles" in
`AquariumLightControlPanel.jsx`'s own `TABS` array (label only - the
tab `key` and the component file/export name `AquariumLightControlTemplatesTab`
stay as-is, an internal/external naming split already used elsewhere in
this codebase). `migrations/007_add_light_template_icon.sql` adds a
nullable `icon text` column to `light_templates` (free-text, emoji or
short glyph, purely decorative - no meaning to the process itself).
`plugins/aquarium-light-control/api.ts`'s POST/PATCH routes accept an
optional `icon` (trimmed, empty string coerced to `null`); PATCH only
touches it when the key is present in the request body (distinguishes
"not sent" from "explicitly cleared"). UI: `AquariumLightControlTemplatesTab.jsx`
gained a narrow icon `CFormInput` next to Name in the edit form, and the
list view prefixes each row's name with its icon when set. Live-verified
via direct API calls (GET/PATCH round-trip) and in-browser (typed an
emoji, saved, confirmed it rendered in the list) before reverting the
test value.

**Light Program Editor, step 2: Power Curves CRUD skeleton** (2026-09-01)
- new `power_curves` table (`migrations/008_create_power_curves.sql`) -
  `name UNIQUE`, `step_minutes` (5/10/15/20/30/60, the editor's own grid
  granularity), `points` jsonb array of `{minute, powerWatts}`. **One
  design call made without explicit sign-off, flagged in AGENTS_TO_DO.md
  for the user to correct if wrong**: points store ABSOLUTE WATTS, not a
  percentage - reasoning is that a Power Curve is meant to pair with a
  Program's own period list (step 5, not built yet), where the curve
  says "how much power, total, right now" and whichever Light Profile is
  active during that period says "how that splits across channels" - so
  the curve needs to be able to stand on its own in Watts, not need a
  Light Profile's `base_power_watts` to mean anything. No `is_default`
  here (unlike `light_templates`) - that concept lives at the Program
  level once it exists.
- `plugins/aquarium-light-control/api.ts` - `GET/POST/PATCH/DELETE
  /power-curves`, same shape as the `light_templates` routes above minus
  `set-default` (nothing to default). DELETE guards "last remaining row"
  same as light_templates; the OTHER delete-protection rule from the
  Q&A ("used by an active Program -> blocked") can't be implemented
  until Programs exist (step 5) - not forgotten, just not yet possible.
- UI: new `AquariumLightControlPowerCurvesTab.jsx` (list + edit form,
  same structure as the Light Profiles tab) - table-only point editor
  per this step's own scope (the spec's fallback: "Якщо ні [draggable
  diagram] - список точок табличкою внизу" - the diagram/drag editor is
  steps 3-4). Each point row: an `<input type="time">` (stored/read as
  minute-of-day, not HH:MM text) and a `NumericStepper` for Watts.
  Wired into `AquariumLightControlPanel.jsx`'s `TABS` as a 4th tab,
  "Power Curves", after "Light Profiles".
- Live-verified: API round-trip (GET/POST/PATCH), and in-browser (opened
  the seeded "Default" curve, added a 3rd point via "Add point", set its
  power, saved, confirmed 3 points persisted via the API) before
  reverting the test point.

**Light Program Editor, steps 3-4: equalizer redesign** (2026-09-01,
done in one pass after live user feedback) - the user flagged this
editor (along with Light Profiles and the future Programs editor) as
one of three "flagship" components meant for reuse on the Dashboard
later, warranting real design attention rather than a bare CRUD form.
Two corrections to step 2's own design, both from the user directly,
recorded here since they reverse things step 2's own AGENTS.md entry
above states as settled:
- **Points are now a FIXED-SIZE, evenly-spaced grid, not arbitrary
  points** - `points.length` always equals `1440 / stepMinutes` (24 at
  60min steps, up to 288 at 5min steps, the user's own numbers). Step
  2's sparse point list + "Add point"/"Remove" buttons were a
  misunderstanding of the request - the step selector was always meant
  to pick a SEGMENT COUNT (equalizer bands), not a grid-snap suggestion
  for freeform points. Changing `stepMinutes` now resamples the curve
  (`resampleToGrid` reads the old data as a step function via
  `stepValueAt` and re-evaluates it at the new grid's minutes) instead
  of losing the shape. `plugins/aquarium-light-control/api.ts` gained
  `isValidPowerCurveGrid` - POST/PATCH now reject any `points` array
  whose length doesn't match `1440/stepMinutes` (400), a server-side
  backstop for the same invariant the UI enforces by construction.
  `migrations/008_create_power_curves.sql`'s own seed was fixed to
  match (48 zero-power points, not 2) - a DB that already ran the old
  2-point seed self-heals on first edit (`AquariumLightControlPowerCurvesTab.jsx`'s
  `startEdit`/list-Wh-display both resample through the same helper
  before use, so stale legacy data never breaks anything, it just
  quietly upgrades on next save - same "no active migration, jsonb
  tolerates it" precedent this project already uses elsewhere).
- **No Plant/Total Wh breakdown, and no "preview Light Profile"
  selector** - step 3's first pass added exactly that (a client-side-only
  profile picker used purely to compute %Plant for display), but the
  user caught their own request as a mistake once they saw it built:
  Plant power genuinely isn't available in this editor - it needs to
  know which Light Profile is active when, which only a Program (step
  5, not built) can answer. Total Wh stayed (self-contained, no Light
  Profile needed - `computeTotalWh` is now a plain sum of
  `powerWatts * stepMinutes/60` per segment, no trapezoidal/cyclic-wrap
  math needed anymore since the segments are contiguous by
  construction). The whole `profiles`/`previewProfileId`/
  `computePlantFraction` machinery from the first step-3 pass was
  removed.
- **Two view modes** - "Viewer" (read-only, fits the block's own width,
  a smoothed spline through quadratic-bezier-through-midpoints - two
  phantom points extend a day before/after the visible range so the
  spline curves correctly right at the midnight edges, since the curve
  is cyclic) and "Editor" (the actual equalizer - fixed `18px+3px` bars
  in a `overflow-x: auto` wrapper, deliberately NOT scaled to fit -
  meant to overflow and scroll at high segment counts, same
  "еквалайзер-редактор в широкому блоці з горизонтальним скролінгом в
  парент блоці" the user asked for). Dragging a bar uses native Pointer
  Events (`setPointerCapture` on pointerdown so drags keep tracking even
  once the cursor leaves that bar's own hit-rect) - the first drag
  target in this codebase, no prior pattern to follow. Vertical drag
  range is 0 to the sum of every enabled main channel's own
  `maxPowerWatts` (physically meaningful, and fixed rather than
  auto-scaled to current data - an auto-scaling range would shift under
  the cursor mid-drag, which feels broken).
- One cosmetic fix mid-session: the viewer's hour gridlines were fully
  opaque and, at an all-zero curve, more visually prominent than the
  (invisible, flat-at-bottom) curve itself - read as "audio equalizer
  bars" rather than a background grid on first look. Fixed by dropping
  gridline opacity to 0.35 and adding a low-opacity fill under the
  curve so it stays visible even near zero.
- Live-verified in-browser: dragged an Editor-mode bar, watched Total Wh
  update live (30W for one 30min segment = 15Wh, confirmed by hand),
  confirmed the Viewer-mode spline rendered the same data as a smooth
  bump at the same time position, saved, confirmed via the API that
  exactly 48 points persisted with only the dragged one non-zero, then
  reverted the test data back to a clean all-zero curve.

**Light Program Editor, step 5: Light Programs entity + CRUD** (2026-09-01)
- new `light_programs` table (`migrations/009_create_light_programs.sql`)
  - `name UNIQUE`, `power_curve_id` (FK to `power_curves`, `ON DELETE
  RESTRICT`), `is_active` (partial unique index, same `is_default`-style
  pattern `light_templates` already uses), `periods` jsonb array of
  `{start, end, lightProfileId}` (minute-of-day, `lightProfileId`
  nullable - "період є, темплейту немає, канали - 0" is a real, valid
  state per the user's own Q&A, not an error). No FK on the jsonb-
  embedded `lightProfileId` (Postgres can't FK into a jsonb array) -
  referential integrity for periods is a route-layer concern, same
  precedent `channel_spectrum`'s own index-not-FK already set. Seeded
  with one active program, one all-day empty period, riding on whichever
  Power Curve seeded first.
- `plugins/aquarium-light-control/api.ts` - `GET/POST/PATCH/DELETE
  /light-programs` + `POST .../set-active` (same shape as
  `light_templates`' own set-default). DELETE guards: can't delete the
  active program (switch first), can't delete the last remaining one.
- **Delete-protection retrofit** - now that light_programs exists to
  check against, both `light_templates`' and `power_curves`' own DELETE
  routes gained the "used by a Program -> blocked" half of the
  AGENTS_TO_DO.md delete-protection Q&A that step 2's own comment had
  explicitly deferred. Light Profile check: `jsonb_array_elements` over
  every program's `periods`, matching `lightProfileId` (any program, not
  just the active one - a currently-inactive program can still be
  switched to later, so a profile it references isn't safe to delete
  either). Power Curve check: a plain `power_curve_id = $1` count.
- UI: new `AquariumLightControlProgramsTab.jsx`, replacing the old
  static placeholder `CAlert` ("Daily light program editor... not built
  yet") that lived directly in `AquariumLightControlPanel.jsx` since the
  Simulation/Service-page session. Entity CRUD only (name, Power Curve
  picker, Set active, Delete) - the period table itself (start/template/
  end/order/remove, the "Add Period" edge-case logic already speced in
  AGENTS_TO_DO.md's own Q&A) is step 6, not built yet; a new program
  starts as the same one-period-covers-the-day shape the migration's own
  seed uses.
- Live-verified: exercised every delete-protection path directly via the
  API (last-remaining, is_active/is_default, and the new in-use-by-
  Program guard for both light_templates and power_curves - confirmed
  each 409s for the right reason, and that an actually-unused row still
  deletes cleanly), then the UI's own full CRUD lifecycle in-browser
  (create, edit, delete) before leaving the seeded "Default" program
  untouched.
- Note for whoever picks up steps 6/7: this is also where the %Plant/
  Plant-Wh metric the Power Curves tab dropped (steps 3-4 entry above)
  finally becomes answerable - a Program pairs one Power Curve with a
  per-period Light Profile, which is exactly the missing piece.

**Light Program Editor, step 6: the period table** (2026-09-01) - the
piece step 5's own entry deferred: start/template/end/order/remove,
plus the "Add Period" edge-case logic AGENTS_TO_DO.md's own Q&A had
already fully specified before this step started.
- **Boundaries, not independent start/end pairs** - periods are
  contiguous by construction (`period[i].end === period[i+1].start`
  always, `isValidPeriods` in api.ts is the server-side backstop), so
  the table's own Start/End columns are two DIFFERENT-labeled controls
  on the SAME underlying value where they meet - `moveBoundary` mutates
  both neighbors together, clamped so neither drops below `minDuration`.
  The very first period's start (0) and the very last period's end
  (1440) are the day's own fixed edges, never independently editable
  (rendered as plain text, no stepper) - matches "День повністю
  заповнений періодами".
- **One "step" value, reused for two things** - the user's own Q&A
  specified minimum period duration as "не менше кроку сітки Power
  Curves" and separately mentioned "крок редактора (користувач вибирає)"
  for how much Add Period shrinks the last period by. Rather than
  introduce a second, independent step selector (risking the two
  disagreeing - e.g. an Add-Period step smaller than the minimum
  duration it's supposed to respect), this reuses the assigned Power
  Curve's own `step_minutes` for both - flagged in AGENTS_TO_DO.md as a
  simplification the user can correct if a genuinely separate value was
  intended.
- **Add Period** - shrinks the last period's own end by `minDuration`
  and inserts a fresh (empty) period into the freed slot; blocked
  (button disabled, with a tooltip explaining why) once the last period
  is already exactly `minDuration` long - "поки користувач не посуне
  його start в минуле вручну" (the user's own words) - which in
  practice means editing an EARLIER period's own boundary first to free
  up room.
- **Order (up/down)** swaps only `lightProfileId` between adjacent
  periods, never their time boundaries - "тільки зміну темплейтів
  (Light Profiles) місцями... Часовий період не змінюється" (the user's
  own words, from the original architecture Q&A).
- **Remove** merges the removed period's time into the FOLLOWING period
  (or the PRECEDING one, if removing the last period in the list) -
  keeps full-day coverage intact without the user having to manually
  patch a gap. Disabled once only one period remains (`draft.periods.length
  <= 1`), matching every other "last one can't go" guard already
  established across this feature.
- API: `isValidPeriods` (contiguous, starts at 0, ends at 1440) and
  `lightProfileIdsExist` (every non-null `lightProfileId` must reference
  a real `light_templates` row) now gate `POST/PATCH /light-programs` -
  the referential-integrity-at-the-route-layer approach migrations/009's
  own header comment already promised, now actually wired in.
- Live-verified end to end via direct DOM/JS interaction in-browser
  (the coordinate-based click tool was intermittently missing targets
  this session due to viewport-size drift mid-session, unrelated to the
  app itself - confirmed by dispatching the same clicks via
  `element.click()` instead, which worked immediately): split the
  seeded all-day period via Add Period (correctly used the curve's own
  15-minute step), assigned two different Light Profiles, swapped them
  via Order (confirmed only the profiles moved, not the times), removed
  one period (confirmed it merged into its neighbor, keeping the
  survivor's own profile), saved, confirmed the persisted shape via the
  API, then reverted to a clean single all-day empty period. Also
  confirmed all three new validation paths directly via curl (gap
  rejected, unknown Light Profile id rejected, valid split accepted).

**Light Program Editor, step 7: the daily diagram + Plant/Total Wh**
(2026-09-01) - the piece every earlier step's own entry had been
pointing at: the Power Curves tab (steps 3-4) dropped its %Plant metric
because a standalone curve has no notion of which Light Profile is
active when; a Program finally pairs the two, so this is genuinely the
first place that number can be computed correctly.
- **Per-channel Watts, not per-color-averaged opacity** - reread the
  color/brightness Q&A more carefully going into this step: the user's
  own numbered reasoning ("Загальна потужність... Потужність на
  кожному каналі... рівень кожного каналу в ватах і процентах") builds
  the formula from PER-CHANNEL Watts, not a single scalar curve value
  with an averaged hue - a materially different (and more correct)
  reading than the simpler "weighted-average color, curve-value opacity"
  version the Power Curves tab's own dropped step-3 pass had used.
  `channelWattsAtCell` computes each channel's own Watts the same way
  `process.ts`'s main-channel loop already does
  (`spectrumPercent/100 * basePower`), with the Power Curve's own
  instantaneous value standing in for `basePower`.
- **Additive mixing, not alpha-over compositing** - each channel
  contributes its own color at `alpha = channelWatts / referenceMax`,
  summed across channels (`mixCellColor`) - physically appropriate for
  LED channels (they add light, they don't occlude each other like
  opaque paint layers). `referenceMax` is the single most powerful
  ENABLED channel's own `maxPowerWatts` - "фізично найпотужніший канал
  визначає максимальне значення" (the user's own words) - a SHARED
  ceiling across every channel, not each channel's own individual max.
- **Total Wh is now the real commanded total** (sum of every channel's
  own Watts, integrated over the day), not just the curve's raw value -
  those differ whenever a Light Profile's spectrum percentages don't
  sum to exactly 100. This is a deliberate divergence from the Power
  Curves tab's own (still-standalone, still curve-only) Total Wh metric -
  the two numbers answer different questions and are expected to
  disagree.
- Diagram (`ProgramDiagram`) - three layers: (1) a colored band, one
  rect per Power Curve grid cell, additive-mixed per above; (2) the
  curve's own smoothed line on top, same quadratic-bezier-through-
  midpoints technique `AquariumLightControlPowerCurvesTab.jsx`'s own
  Viewer mode uses (duplicated rather than shared - each tab's diagram
  is meant to stand alone); (3) dashed white vertical lines at period
  boundaries. Pure SVG, black background (the color band's own "0% =
  black" baseline needs a black canvas to read correctly, unlike the
  other two diagrams' theme-aware backgrounds).
- Live-verified in-browser: assigned three different Light Profiles to
  three periods on top of the same shaped test curve from step 6's own
  verification pass, confirmed the color band showed pale blue-white
  (the "Daytime" profile's only active channel, Cold White) rising and
  falling in brightness exactly where the curve's own bell-shape was
  nonzero, black everywhere else (both flanking periods have zero curve
  power at their own times in this test data, so Plant channels
  contributing 0% checked out correctly too, not a bug), dashed period-
  boundary lines visible at the right times, "Plant: 0 Wh (0.0%)" /
  "Total: 112 Wh" both rendering and internally consistent with the
  visible curve shape, before reverting to a clean single all-day empty
  period.

**Light Program Editor, step 8: proactive delete-protection UI**
(2026-09-01) - auditing what step 8 actually needed turned up that the
server-side half was already done (step 5's own entry: `light_templates`/
`power_curves` both check `light_programs` references, plus every
entity's existing is_default/is_active/last-remaining guards) - what was
still missing was the UI half the Q&A explicitly asked for: "Delete-
кнопка просто disabled з тултипом (чому)" (a proactively disabled
button with an explanatory tooltip), not the reactive
try-then-show-an-error-alert pattern all three tabs had been using
until now.
- `AquariumLightControlTemplatesTab.jsx` / `AquariumLightControlPowerCurvesTab.jsx`
  now also fetch `/light-programs` on mount (previously only needed by
  the Programs tab itself) purely to compute `deleteBlockReason` -
  whether THIS profile/curve is referenced by any program (not just the
  active one - an inactive program can still be switched to later, so
  its own references matter too).
- `deleteBlockReason(item)` returns a human string (is_default/is_active/
  last-remaining/in-use-by-Program, whichever applies) or `null`; wired
  to both `disabled` and `title` on the Delete button in all three tabs.
  No modal - "модалки не потрібно, достатньо тултипу" (the user's own
  words).
- Live-verified via direct DOM/JS interaction (this session's coordinate-
  click tool kept drifting against the actual viewport size - documented
  as a tooling quirk in step 6's own entry, not a regression, worked
  around the same way): assigned a Light Profile + Power Curve to the
  seeded "Default" Program, confirmed both showed disabled with the
  correct "Used by Program..." tooltip while an unrelated, genuinely
  unused profile/curve stayed enabled with no tooltip and deleted
  cleanly through the UI; confirmed the active Program itself showed
  disabled with "set a different one active first"; reverted the
  Program back to a clean single empty period afterward.

**Light Program Editor, step 9: starter packs** (2026-09-01) -
`migrations/010_seed_light_profile_and_power_curve_packs.sql`, 12 named
Light Profiles (with icons) and 11 named Power Curves, both "eyeballed"
per the user's own framing (a reasonable starting point to customize,
not a calibrated real-world spec). Generated programmatically (a Python
script, not hand-typed JSON) rather than by hand - channel spectra
authored directly per profile; curve shapes are Gaussian bells at
60-minute resolution (24 points, the coarsest step - keeps the seed
compact, and the editor resamples to a finer step on demand if a user
wants one later) with per-curve peak/width/center tuned to the name
("Short Day" narrow and low, "Summer Day" wide and high, etc). One
deliberate exception: "Aquarium Day" sums two offset Gaussians instead
of one, producing a natural midday dip - a live illustration of the
"siesta as a Power Curve scenario" direction from the Siesta-removal
round earlier this project, not a bug in the generator. "Custom Day" is
flat 0W all day on purpose - an actual blank slate, not another
pre-baked shape.
- `ON CONFLICT (name) DO NOTHING` per row (not the "table is empty"
  guard every earlier first-ever seed in this project uses) - this
  migration runs against tables that already have real user data
  ("Daytime"/"Down"/"Moon light" profiles, a "Default" curve), so each
  of the 23 new rows needs to be independently idempotent instead.
- Live-verified: ran `migrate-extra`, confirmed via the API that all 23
  rows landed alongside the pre-existing ones with no conflicts: then
  in-browser, confirmed the Light Profiles list renders every icon
  correctly and the Power Curves list shows sensible Wh totals across
  the pack (0Wh "Custom Day" up to ~1464Wh "Summer Day", ordered
  consistently with each name's own intensity); zoomed into "Aquarium
  Day"'s own diagram and confirmed the curve's shape on screen matches
  the generated data.

**Light Program Editor, step 10 (roadmap complete): Control tab Wh
suffix** (2026-09-01) - the original spec's own example, "Active Plant
with Siesta (180/432Wh)". Well-defined without a Power Curve, unlike
the earlier Plant/Total metrics this roadmap kept deferring to
Program-level: MANUAL mode holds a Light Profile's own
`base_power_watts` constant indefinitely once selected
(`plugins/aquarium-light-control/process.ts`'s own MANUAL branch), so
"if this template ran all day" is just `base_power_watts * 24`, no
curve integral needed. `AquariumLightControlPanel.jsx`'s `ControlTab`
now fetches `/light-templates`, matches `metrics.templateName` by name
to find the active profile, and shows `(plantWh / totalWh Wh)` under
the Template name when Plant channels exist, or just `(totalWh Wh)`
otherwise - same per-channel-spectrum-weighted formula this roadmap has
used since step 3, just against a profile's own fixed `base_power_watts`
instead of a curve's instantaneous value.
- Live-verified end to end against the real control loop, not just
  reasoning about the code: logged in via `curl` to get a session
  cookie, used `PUT /devices/:id/simulate` (the same route the
  Dev Simulator's own UI calls) to press the panel's Button 2 twice -
  entered MANUAL mode, selected "Blue Sky" (the alphabetically-first
  seeded profile) - then confirmed in-browser the Control tab showed
  "Blue Sky" with "(274 / 1200Wh)" beneath it. Hand-checking that number
  first suggested a bug (expected ~447Wh, not 274) until checking this
  process's own live `mainChannels` config showed "Plant 2" is
  currently `enabled: false` here - excluding it from both sums
  reproduces 274Wh exactly, confirming the code was right and the
  by-hand check just hadn't accounted for a disabled channel. Released
  back to AUTO via Button 1 afterward (this MANUAL-mode test did trip
  the process's own real power-tolerance check into a genuine Error
  state briefly, since these virtual devices have no simulated
  actor behind their own "actual" readings to satisfy it - expected
  side effect of the test method, not a bug, cleared immediately on
  release).

All 10 roadmap steps are now done. Three "flagship" editors (Light
Profiles / Power Curves / Programs) exist end to end: CRUD, dedicated
diagrams, delete-protection, starter content. Not yet wired up: the
actual runtime integration - `process.ts`'s own AUTO mode still just
holds every channel at 0 (its own Scope note, unchanged this whole
roadmap) rather than reading the active Program's own periods/curve -
a deliberate, explicitly-scoped-out follow-up, not an oversight.

**Light Program Editor polish round: table-with-expandable-rows
redesign** (2026-09-04) - per the user's own instruction after the
roadmap closed ("Наразі ми трохи допиляємо зроблене" - polish what's
built before moving to runtime integration), all three tabs
(`AquariumLightControlTemplatesTab.jsx` / `...PowerCurvesTab.jsx` /
`...ProgramsTab.jsx`) rebuilt from the original side-by-side
list+form layout into the same expandable-row `CTable` pattern
`ProcessesTable.jsx` (core) already established - columns Icon (Light
Profiles only) / Name / Description / Preview / Info / Actions, with
each row's own editor now rendered inline, full width, in the row
directly beneath it rather than in a side panel.
- `migrations/011_add_entity_descriptions.sql` - a new nullable
  `description text` column on all three tables (`light_templates`,
  `power_curves`, `light_programs`), same "purely decorative, no
  meaning to the process itself" role `icon` already has (migration
  007's own precedent). `api.ts`'s POST/PATCH routes for all three
  entities extended to read/write it (trimmed, empty string -> null,
  same pattern `icon` uses).
- Per-row editing, not a single shared editor: `drafts` (an object
  keyed by row id, `'new'` for an in-progress unsaved row) holds each
  currently-expanded row's own local edits, seeded from the confirmed
  record the moment that row expands. More than one row can be
  mid-edit at once without clobbering each other - a deliberate
  upgrade over the old single-`draft`-state model, made possible by
  the table's own per-row expand/collapse already being independent
  (`useExpandableRows`, core).
- Three new preview components
  (`AquariumLightProfilePreview.jsx` / `AquariumPowerCurvePreview.jsx`
  / `AquariumProgramPreview.jsx`), 200x40px each: Light Profiles show
  the same additive-channel-mix-on-black formula the Program diagram
  already uses (step 7), evaluated once at the profile's own full
  `base_power_watts` since a standalone profile has no time axis;
  Power Curves show a compact non-interactive version of the existing
  Viewer-mode smoothed curve; Programs is a deliberate placeholder
  stub per the user's own explicit instruction ("на цьому кроці
  створи просто прев'ю компоненти... заповнимо пізніше, коли
  виправимо program preview") - the real version will reuse
  `ProgramDiagram` once Program preview itself gets revisited.
- New generic primitives added to **core** (`rasbora`, a separate
  git repo from this project): `useConfirmModal.jsx` (`src/hooks`) -
  this codebase had no confirm-before-destructive-action dialog
  anywhere before this (confirmed by grepping the whole UI source);
  every existing delete button, including this project's own
  Processes list, fired immediately with no confirmation. Generic
  from day one, matching how `useExpandableRows`/`usePagination` were
  already built - any future caller needing a yes/no gate can reuse
  it instead of a bespoke modal. `IconButton.jsx` also gained a
  `title` prop (tooltip pass-through) to support disabled-with-reason
  delete buttons. Note the `.jsx` extension on the new hook file, not
  `.js` - it contains JSX and this project's build (rolldown/vite)
  only enables the JSX parser for `.jsx`/`.tsx`, not plain `.js`; got
  caught by this once during the build and had to rename.
- `ConfirmDeleteButton.jsx` (this project) wraps the above two into
  the actual delete button all three tables use, wired to each
  entity's already-existing `deleteBlockReason(...)` guard logic (is
  default / is active / last-remaining / used-by-Program, from the
  roadmap's own step 8) via `disabled`+`title` - unchanged logic, just
  moved from the old inline Delete button onto this shared component.
- Live-verified end to end in-browser: expanded/edited/saved a
  description on "Blue Sky" (Light Profiles), confirmed it round-
  tripped through `GET /light-templates` and rendered truncated in the
  row, then reverted it to `null`; confirmed the delete-confirm modal
  opens with the correct item name and Cancel leaves the record
  untouched; confirmed the default profile's Delete button is
  correctly disabled with its own tooltip; expanded a Power Curve row
  (Viewer mode, Total Wh) and a Program row (full diagram, Plant/Total
  Wh, period table) and confirmed both still render and function
  exactly as before, just inline instead of in a side column.
- One follow-up fix made during verification: `ConfirmDeleteButton`
  wasn't passing an `ariaLabel` to the underlying `IconButton` (only
  `title`), so the delete button had no accessible name - added
  `ariaLabel={itemLabel ? `Delete ${itemLabel}` : 'Delete'}`.

**Power Curves polish: Viewer gridlines + Editor width/scroll fix**
(2026-09-04, same day, user feedback right after trying the redesigned
tab) - three issues in `AquariumLightControlPowerCurvesTab.jsx`:
1. `CurveViewer` only drew gridlines at 0/6/12/18/24 - added a second,
   fainter, unlabeled set at the in-between even hours (2/4/8/10/...),
   matching what the user asked for directly ("кожних дві години").
2. `EqualizerEditor`'s horizontal scroll was broken - the wrapping div
   had `overflowX: auto` but no `width` constraint, and more
   importantly the two `<CTableDataCell colSpan={5} className="p-0">`
   cells hosting it had no width ceiling either: CoreUI's `CTable` uses
   `table-layout: auto` by default, and that algorithm still consults
   an `overflow: auto` child's own *preferred* (min-content) width when
   sizing columns - so a wide equalizer (up to 288 bars) was inflating
   the whole table, and the whole page, instead of scrolling inside
   itself. Fixed by wrapping each of those two cells' content in a
   `<div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>`
   - an explicit `minmax(0, ...)` grid track is the one sizing context
     that actually ignores a descendant's intrinsic content width,
     unlike plain block/table layout (where `min-width: 0` on the
     overflow element itself doesn't propagate through a table
     ancestor). This is the "без злих костилів" fix the user asked
     for - a real CSS sizing primitive, not a hardcoded pixel cap.
3. At a coarse step (60min, 24 bars) the editor rendered at its own
   small natural pixel width (24 x 21px `~500px`) and looked "дуже
   вузький" sitting inside a much wider row, with no cue where the day
   actually ended. Fixed with one combined mechanism: the SVG now uses
   `viewBox` + `preserveAspectRatio="none"` with CSS
   `width: max(100%, naturalWidthPx)` - whichever is larger wins, so a
   few wide bars stretch to fill the row, while many narrow bars (fine
   steps, e.g. 5min -> 288 bars) keep their natural pixel width and
   scroll inside the now-properly-constrained wrapper instead. Vertical
   scale stays fixed at 1:1 (CSS height == viewBox height numerically),
   so the existing `getBoundingClientRect()`-based drag-to-Y-Watts math
   needed no changes. Also added an explicit end-of-day boundary line +
   "24:00" label at the SVG's own right edge, since the last bar
   previously just stopped with no cue that it *was* midnight rather
   than a cut-off/scrolled-off view.
   - Fixing the stretch surfaced a latent legibility bug the narrow
     rendering had been hiding: at 60min step every single bar sits on
     an hour boundary, so every bar wanted its own hour label, but
     `barWidth+gap` (21 raw units) is narrower than a "HH:MM" string at
     this font size (~27 units) - labels ran together illegibly once
     actually stretched to full, readable width. Fixed the same way as
     (1) above - thin labels to every 2 hours whenever the per-hour
     raw-unit spacing (`60/stepMinutes x (barWidth+gap)`) drops below a
     40-unit legibility floor; at 30min and finer this threshold is
     never crossed, so those steps still label every hour exactly as
     before ("на 30хв виглядає краще" - unchanged).
- Live-verified in-browser: confirmed the Viewer now draws 13 gridlines
  (5 major + 8 minor) at the 30min step; switched the Editor to 60min
  and confirmed it stretches to the full row width (SVG client width
  matched the wrapper's, both ~840px) with hour labels correctly thinned
  to every 2 hours and no overlap at the new 24:00 boundary marker;
  switched back to 30min and confirmed the SVG reverts to its natural
  1008px width inside a genuinely scrollable (not page-inflating)
  wrapper, with `document.body.scrollWidth <= window.innerWidth`
  throughout. No Save was clicked during this pass (draft-only,
  in-memory), so nothing needed reverting server-side afterward.

**Power Curves, round 2: gridline visibility, zero-baseline, label
density, drop the day-end marker** (2026-09-04, same day, immediate
follow-up feedback on round 1) - four more fixes in the same file:
1. The Viewer's 2-hour minor gridlines from round 1 existed in the DOM
   (confirmed then) but were effectively invisible - they were drawn
   BEFORE the semi-transparent fill polygon, so the fill's own
   `fillOpacity` sat on top and muted their already-faint 0.15 opacity
   further. Fixed by reordering: fill first (background), then
   gridlines/labels (now visibly on top of it, bumped to 0.3/0.5 for
   the minor/major sets), then the curve's own stroke line last (on
   top of everything, unchanged visual prominence).
2. The Viewer's fill always closed down to the SVG's absolute bottom
   (`L width,height L 0,height Z`) regardless of the curve's own zero
   level, which the old `y()` mapped to `height - padding` (8px short
   of the true bottom) - so an actual 0W stretch (e.g. night) still
   showed a permanent 8px-tall filled band, reading as "there's some
   value here" when there wasn't. Fixed by removing the bottom padding
   from `y()` - 0W now maps to `height` exactly, flush with the fill's
   own closing edge, matching how the Editor's bars already show a true
   0W segment (no bar at all, not a phantom sliver). Top padding is
   unchanged, so a maxed-out segment still doesn't touch the frame.
   Deliberately did NOT also hide/break the curve line itself during
   zero stretches (a "should we omit 0-value points" question the user
   raised) - recommended keeping a continuous line: the baseline fix
   above already removes the misleading "there's a value" impression,
   and a broken/gapped line risks reading as missing data rather than
   "off," inconsistent with the Editor's own always-present-but-empty
   bars. Open to revisiting if it still doesn't look right in practice.
3. Removed the Editor's own end-of-day "24:00" boundary marker (line +
   text) added in round 1 - per feedback it looked uneven and could
   overlap the last real hour label depending on step. Now that the
   width/scroll fix from round 1 means the SVG's own right edge always
   reliably represents midnight (no more ambiguous cut-off/scrolled
   view), a dedicated marker turned out to be redundant on top of being
   visually awkward.
4. Generalized the Editor's hour-label thinning (round 1: 60min only,
   every-2-hours) into a two-directional "pick the tightest nice
   interval that clears a legibility floor" rule covering ALL steps:
   candidates `[15, 30, 60, 120, 240]` minutes, first one that's both a
   multiple of `stepMinutes` (stays aligned to a real grid point) and
   wide enough in raw units. This exactly reproduces round 1's behavior
   at 30/60min (unchanged) while adding intermediate labels at fine
   steps that have room to spare - 5min now labels every 15min, 10min
   every 30min, 15min every 30min, 20min hourly - per the user's own
   ask to "calculate the optimal amount for each step" rather than
   hardcode one extra tier.
- Live-verified in-browser: Viewer's 13 gridlines now visibly rendered
  (screenshot-confirmed) and the zero-stretch before 06:00 shows bare
  background instead of a filled band, curve flush with the bottom;
  Editor step sweep 5/10/15/20/30/60min all produced exactly the
  predicted label sets and counts, with no trailing "24:00" in any of
  them.

**Power Curves, round 3: hide the line during true zero stretches,
label the minor gridlines, move labels below the baseline**
(2026-09-04, same day, immediate follow-up on round 2) - the user
overrode round 2's own recommendation on the open question ("виглядає,
що немає даних. Власне так" - it looking like missing data is
CORRECT, that's exactly what "light off" should look like) plus two
more `CurveViewer` requests:
1. **Line gap during 0W.** Split the single continuous stroke path into
   independent runs: walking the same coordinate list used for the
   smoothing, a segment between two consecutive points is only drawn if
   at least one of its endpoints is non-zero - a pure 0-to-0 segment (a
   real "lights off" stretch, not just one isolated zero sample) is
   skipped entirely, and the run before it is properly closed with an
   explicit `L` to the exact zero-baseline point rather than left
   hanging at a mid-curve smoothing anchor. A ramp down to or up from
   zero still draws all the way to the baseline (only the FLAT all-off
   middle disappears), so "the light is fading out" and "the light is
   off" both still read correctly. The FILL polygon keeps using the
   original unbroken path - its own height is already ~0 during a zero
   stretch (round 2's baseline fix), so it never needed gap logic of
   its own, only the visible stroke line did. An all-zero curve (e.g.
   the seeded "Custom Day") now renders an empty `d=""` stroke - no
   line at all, verified it doesn't error, just draws nothing.
2. **Minor gridlines gained labels.** The 2-hour ticks added in round 1
   were unlabeled by design (to avoid crowding) - now every one of the
   13 gridlines (2h minor + 6h major) has its own "H:00" label,
   `textAnchor` set per position (`start` at 0:00, `end` at 24:00,
   `middle` everywhere else) so no label overflows the chart edges.
3. **Labels moved below the zero baseline.** Previously drawn inside
   the plot area near its own bottom edge (`y = height - 2`), which
   could sit close to or under the curve/fill near a low value. Added
   a dedicated `axisHeight` strip below the plot (same convention the
   Editor's own bars already use) and moved every label into it - the
   plot area itself (fill/gridlines/curve) is now visually separate
   from the time axis, matching the Editor's own layout.
- Live-verified in-browser: stroke path's own `d` attribute now
  contains 2 separate `M` (move-to) commands for a curve with a
  genuine off-stretch (2 runs, gap in between) instead of 1 continuous
  path; all 13 gridlines carry a visible label below the plot
  (screenshot-confirmed); the all-zero "Custom Day" curve renders an
  empty stroke with no console errors.

**Power Curves, round 4: fix the row-preview drift, precise zero-
crossing anchoring, un-jump the Editor's drag readout** (2026-09-04,
same day) - three more issues, one of them a genuinely deeper bug the
previous three rounds hadn't reached:
1. **Row-level `AquariumPowerCurvePreview.jsx` was still on the pre-
   round-2/3 algorithm.** The table's own "Preview" column thumbnail is
   a separate component from `CurveViewer` (deliberately duplicated,
   not shared, per the original design note) - it never got round 2's
   zero-baseline fix or round 3's zero-gap fix, so it still showed a
   phantom filled band and a flat line through 0W stretches. Ported
   both fixes over.
2. **The deeper bug: center-anchoring let a ramp overshoot the true
   zero-crossing.** Porting round 2/3 alone wasn't enough - the user
   caught a residual short line right after 00:00 on "Aquarium Day"
   specifically, whose last point before midnight is a small but non-
   zero 0.5W (not the more common exact-0 case). The "hide only if
   BOTH endpoints are 0" rule from round 3 correctly keeps a 0.5W->0W
   transition VISIBLE (it's a genuine ramp, not an off stretch) - but
   every point's anchor sat at its own segment's CENTER (a deliberate
   choice for nice smoothing between real values), so the visual ramp
   from that 0.5W point doesn't fully resolve to 0 until roughly
   halfway INTO the next (already-zero) segment, bleeding a sliver of
   line into what should read as clean "off." Root-caused and fixed in
   both `CurveViewer` and the row preview: a non-zero point still
   anchors at its segment's center (unchanged), but a ZERO point now
   contributes TWO anchors pinned to its own segment's true start and
   end (both at the baseline) instead of one centered anchor - so a 0W
   stretch renders flat across its exact real duration, and the
   existing run-open/close logic (unchanged) naturally makes any ramp
   touch down at the TRUE zero-crossing instant instead of a segment-
   center approximation. Verified via the stroke path's own `d`
   attribute: a run now closes with an explicit `L 0,<baseline>` (the
   real minute-0 boundary) instead of continuing past it.
3. **Editor's drag readout caused layout jank.** The "currently
   editing" value/time used to render as its own block directly below
   the equalizer SVG, appearing/disappearing as the user dragged -
   shifting the Save/Cancel buttons (and everything else below) up and
   down under the cursor. Lifted the drag state out of
   `EqualizerEditor` (now reported via a new `onDragChange` callback
   prop instead of being purely-internal state) up to the tab's own
   top-level `dragInfo` state (`{ id, minute, powerWatts } | null`,
   tagged with the row id since multiple rows can be expanded at once
   but only one can be dragged at a time), and display it inline next
   to "Total: X Wh" in the fixed header row instead. Changing TEXT
   inside an existing single-line row doesn't reflow anything below it,
   unlike a block appearing/disappearing.
- Live-verified in-browser: row preview's own stroke `d` for "Aquarium
  Day" now ends its first run with `L 0,30` (exact baseline, exact
  minute-0) before a clean gap, matching the Viewer's own `L 0,110`;
  synthetic `PointerEvent`s against a bar's own hit-target rect
  confirmed the header shows "Editing 05:00: 84.0W" while dragging and
  reverts to plain "Total: ...Wh" on release, with no leftover block
  below the chart.

**Power Curves, round 5: stop auto-scaling to each curve's own max**
(2026-09-04, same day) - both `CurveViewer` and the row-level
`AquariumPowerCurvePreview.jsx` computed `maxPower =
Math.max(...points.map(p=>p.powerWatts), 1)` - each curve's OWN peak,
independently. That made every curve fill the same visual height
regardless of its real intensity - a curve peaking at 25W looked
identical in shape/height to one peaking at 120W, defeating the whole
point of showing several previews side by side in the table: comparing
REAL relative levels, not just silhouettes ("сенс в цих графіках не
тільки в кривій, а і в рівнях... потрібно показувати криву без
адаптації до висоти графіка"). Fixed by threading the SAME fixed
system ceiling `EqualizerEditor` already uses (every enabled main
channel's own `maxPowerWatts`, summed) into both components as a
`maxPower` prop, replacing their own per-curve `Math.max` computation -
now a curve's rendered peak height directly reflects how close to the
system's real total capacity it actually gets, consistently across the
row preview, the Viewer, AND the Editor.
- Live-verified in-browser: fetched the live process's own
  `mainChannels` to compute the true ceiling (120W here) and each
  curve's own real peak via the API (25W for "Low Light" up to 120W for
  "High Light"), then extracted each row preview's rendered SVG path
  coordinates and confirmed the rendered min-y matches the shared-scale
  formula EXACTLY for multiple curves (e.g. "Low Light" 25W -> y=24.38,
  "Winter Day" 40W -> y=21.00, both matching `plotHeight -
  (power/systemMax)*(plotHeight-topPadding)` to the decimal) - visually
  confirmed via screenshot that "High Light"/"Plant Growth"/"Summer
  Day" now render tall (near the true ceiling) while "Low Light"/
  "Short Day" stay visibly flat, instead of all curves looking equally
  "full."

**Power Curves table: Max column, Info renamed to Total** (2026-09-04,
same day) - a new "Max" column between Preview and the renamed "Total"
(was "Info") shows each curve's own real peak (`Math.max` of its own
points' `powerWatts`), reading naturally alongside the round-5 fixed-
scale previews right next to it - now the table shows both the actual
number and a proportional visual for it in adjacent columns. `colSpan`
on the "new row" and expanded-editor cells bumped from 5 to 6 to match
the added column. Live-verified: header order (Name/Description/
Preview/Max/Total/Actions), each row's Max value matches the API's own
per-curve peak exactly (e.g. "High Light" 120.0W, "Low Light" 25.0W),
and the "new power curve" placeholder row's `colspan` reads 6.

**Power Curves table: "Add curve" button moved into the Actions header
cell** (2026-09-04, same day) - the standalone "Add power curve" button
that used to sit in its own row above the table now lives inside the
`Actions` column's own header cell, replacing that label entirely (no
more separate "Actions" text) - shortened to "Add curve" to fit.
Live-verified: header's last cell reads "Add curve" (not "Actions"),
the old standalone button text is gone from the page, and clicking it
still opens the "New power curve" row exactly as before.

**Power Curves: remove top padding so a curve at the true ceiling
actually touches it** (2026-09-04, same day) - the seeded "Test"
template (deliberately built with 120W blocks at the day's own edges,
100% of the system ceiling here) exposed a leftover asymmetry from
round 2: `y()` in both `CurveViewer` and the row-level
`AquariumPowerCurvePreview.jsx` had `topPadding` (8px / 3px
respectively) baked into the formula, so `y(maxPower)` always evaluated
to `topPadding`, never `0` - a curve genuinely AT the system's real
ceiling could never actually touch the drawing area's own top edge.
Round 2 removed the equivalent BOTTOM padding for the exact same class
of reason (0W never reaching the true bottom, leaving a permanent
filled band) but left the top asymmetric. Fixed by removing top padding
entirely - `y(power) = plotHeight - (power/maxPower)*plotHeight` (no
`topPadding` term) - fully symmetric with the bottom now. This also
explained the reported "margins on all sides" in the row preview: the
permanent top gap made the whole thumbnail look inset even though the
left/right edges were already technically flush (confirmed via
coordinate inspection before the fix - `x=0`/`x=200` were already
reached, only `y` was short of `0`).
- Live-verified: row preview's own stroke `d` for "Test" now hits
  `y=0` exactly at `x=0`, across each flat block, and at `x=200`
  (previously capped at `y=3`); `CurveViewer`'s own stroke spans the
  full `[0, 110]` y-range exactly (previously `[8, 110]`); screenshots
  confirm the blocks now sit flush against the frame's top and both
  side edges in both the row preview and the Editor's Viewer, with no
  visible gap.

**Power Curves: attempted flat-plateau redesign, REVERTED** (2026-09-04,
same day) - the top-padding fix above turned out to be necessary but
not sufficient: coordinate inspection showed the path passing exactly
through `x=0,y=0`, but that touch point was only the END of a single
quadratic-bezier segment (a momentary graze before the curve
immediately curves away again), not a flat plateau - for the "Test"
template's short 2-point 120W block this still read as "not touching
the edge" to the eye despite the coordinate math checking out. Tried
generalizing round 4's zero-only double-anchor treatment to EVERY
point (each point rendering as a flat line across its own true segment
width, with a small rounded corner - `stepMinutes/3` - only at genuine
value transitions between differing neighbors) - implemented in both
`CurveViewer` and `AquariumPowerCurvePreview.jsx`, and it DID fix
"Test"'s own edges in isolated live checks at the time.
- **Reverted anyway** - the user's own follow-up screenshot
  (comparing before/after side by side) showed this traded one problem
  for a worse one: smoothly-varying curves (the Gaussian-based starter
  pack) came out visibly jagged/faceted - each rounded-corner segment
  boundary showed as a small kink, breaking the smooth continuous line
  those curves are supposed to have - while the original "Test"
  padding complaint (visible in the same screenshot) was STILL not
  fully resolved either. A live smoke-test right after implementing
  (checking "Aquarium Day" still looked smooth) missed this because it
  was eyeballed at normal zoom, not compared directly against a
  reference image the way the user's own annotated screenshot did -
  worth remembering: a "looks fine at a glance" check is not the same
  bar as an explicit before/after comparison for a visual-quality
  change.
- `git revert --no-edit HEAD` (commit `47d2b10`) - clean revert, no
  conflicts, both `CurveViewer` and `AquariumPowerCurvePreview.jsx`
  back to the round-5/top-padding-fix state (still correct and kept).
  The underlying "Test" edge-touching issue is open again - if
  revisited, worth trying a technique that doesn't reduce every
  segment to a literal flat-line-plus-corner (e.g. biasing the
  existing quadratic-bezier control points more strongly toward each
  point's own true value for SHORT runs specifically, rather than
  changing the curve-building technique globally for every run
  regardless of length).

**Power Curves: the real cause of the row-preview edge gap was
`box-sizing: border-box`, not curve math** (2026-09-04, same day) - the
user found this directly in devtools by toggling the app-wide `*,
:before, :after { box-sizing: border-box }` reset off and watching the
gap disappear. Root cause: `AquariumPowerCurvePreview.jsx`'s own `<svg>`
has a `border: 1px solid #dedede` (added on disk between rounds,
independent of this whole investigation) - under `border-box` sizing,
that border eats into the box the `width`/`height` attributes size the
drawing surface to, pulling the viewBox's own mapped edges in from the
visible frame by the border's own width on each side. On a canvas this
small (200x30) that shift was enough to visibly clip the curve short of
the frame - explaining the gap WITHOUT any of the curve-smoothing
theories chased in the last several rounds (the deeper "quadratic-
bezier-through-midpoints undershoots short runs" issue from the
reverted flat-plateau attempt may still be real in principle, but
wasn't the dominant cause of what was actually being seen here).
- Fix: `boxSizing: 'content-box'` added to just this SVG's own inline
  `style`, scoped to this one element rather than touching the global
  reset (which the rest of the app relies on). `CurveViewer` (the large
  Editor view) has no border, so it was never affected by this
  specific interaction and needed no change.
- Live-verified: with the fix, the row preview's own `<g clip-path>`
  bounding rect (204.17px, includes the off-canvas phantom-wrap
  portion) now slightly EXCEEDS the SVG's own visible box (202px,
  200 content + 1px border each side under `content-box`) rather than
  falling short of it as before - i.e. the drawn curve now overflows
  past the true edges and gets clipped there, instead of stopping
  short - confirmed visually via a zoomed screenshot of the "Test"
  template's own blocks sitting flush against both the left and right
  frame edges, with `Aquarium Day` and other Gaussian curves unchanged
  (still the original smooth quadratic-bezier-through-midpoints path,
  no jaggedness - this fix didn't touch curve-building logic at all).

**History cleanup: dropped the failed flat-plateau attempt and its
revert from git** (2026-09-04, same day) - `git rebase --onto 0817b17
fa2e089 feat/development-2` (non-interactive, no `-i`) removed commits
`47d2b10` (the reverted redesign) and `fa2e089` (its revert) entirely,
replaying the AGENTS.md "reverted" write-up and the box-sizing fix on
top of the commit right before the failed attempt. Verified safe first
(`git diff 0817b17 fa2e089` on the affected files was empty - the
revert was byte-identical to the pre-attempt state, so dropping the
pair is a true no-op) and that nothing else referenced those commits
(`git branch --contains`/`git tag --contains` both empty). `git diff`
between the old and new HEAD is empty too - pure history cleanup, zero
code change. Per the user's own instruction, NOT force-pushed - this
repo's `feat/development-2` branch already exists on `origin` at the
old (now-diverged) history, so a manual force-push is still needed
before this local cleanup is reflected remotely.

**Power Curves table: `table-no-last-border` utility class**
(2026-09-04, same day) - Bootstrap/CoreUI draws a border under every
table row including the last one, reading as a redundant double line
directly above the table's own bottom edge. No such utility already
existed anywhere in either this project or core (checked - the closest
match, `noBorderWhenExpanded` in core's `ProcessesTable.jsx` and
friends, is a different per-row pattern for merging an expanded row
into raw content, not a last-row-of-table one). Added a new class,
scoped narrowly to just the last `tbody` row (`.table-no-last-border >
tbody > tr:last-child > *`, matching the specificity of CoreUI's own
base table-border rule so it actually overrides it) to core's
`apps/ui/src/scss/style.scss`, alongside the file's other small
documented utility rules - reusable by any table in any project built
on this platform, not aquarium-specific. Applied to the Power Curves
table's own `<CTable>` via `className="table-no-last-border"`.
- Live-verified: computed `border-bottom-width` is `0px` on the last
  row's own cells and `1px` on every other row; screenshot confirms no
  double-border line where the table meets the next block below it.

**Light Profiles/Programs tables get `table-no-last-border` too, plus
a Power Curves Viewer zero-line** (2026-09-04, same day) - the same
utility class added for Power Curves now also on the Light Profiles
and Programs tables' own `<CTable>`s. Live-verified `0px`/`1px` the
same way on both.
- `CurveViewer` gained a horizontal baseline at `y=plotHeight` (0W),
  same style as the existing vertical hour gridlines - a stretch at or
  near 0W is now a genuine gap in the line/fill (round 3's own fix),
  which read as plain empty space with nothing marking it as "the
  curve is at zero here," the same problem the vertical hour lines
  already solve for the x-axis. Live-verified the line renders at
  `y=110` spanning the full width, and confirmed visually via
  screenshot that it fills the previously-blank stretch under a low-
  power curve like "Low Light."
- Documented in core's own `AGENTS.md` (§17, the expandable-rows
  toolkit section): CoreUI's `hover` prop on a `<CTable>` with
  expandable rows makes the row under the cursor and its separate
  expanded-detail row light up/dim independently as the mouse crosses
  between them, reading as the whole expanded panel's background
  flickering - don't add it to a table built with `useExpandableRows`.
  This is why the three Light Program Editor tables' own `hover` prop
  disappeared earlier in this project's history (found and removed
  independently, not documented until now).

**Power Curves editor: right-align Save/Cancel** (2026-09-04, same
day) - `justify-content-end` on the button row's own flex container,
`AquariumLightControlPowerCurvesTab.jsx`. Live-verified.

**Power Curves editor: compact form layout** (2026-09-05) - three
changes to `renderEditor()` in `AquariumLightControlPowerCurvesTab.jsx`,
all purely layout, no behavior change:
1. Name/Step/Viewer-Editor moved from a stacked label-above-field
   layout into a single row - `Name:` label, name input
   (`flex-grow-1`, takes the remaining space), `Step:` label, step
   select (`width: auto`, no longer stretching to fill its own column),
   then the Viewer/Editor button group.
2. Description's own label removed entirely - the textarea now carries
   `placeholder="Description"` instead, saving a full row when there's
   nothing to say yet.
3. `Total`/`Editing` moved out of their own row above the diagram and
   into the SAME row as Save/Cancel, right-aligned, in sequence
   `Editing (when dragging) -> Total -> Save -> Cancel` -
   `justify-content-end align-items-center gap-3`. `Editing` still only
   renders while `dragInfo?.id === id` is true, unchanged logic, just
   relocated.
- Live-verified: screenshot of the collapsed-to-one-line header row
  (Name/Step/Viewer-Editor); confirmed the description textarea shows
  the "Description" placeholder when empty and no separate label row
  above it; triggered a real drag via synthetic `PointerEvent`s and
  confirmed the bottom row's own text reads exactly "Editing 05:00:
  84.0WTotal: 832WhSaveCancel" in that order, then released and
  cancelled without saving - confirmed via the API that the curve's
  own point at that minute still held its original value, not the
  dragged one.

**Power Curves editor: Viewer/Editor height parity** (2026-09-05, same
day) - switching modes shifted the Save/Cancel/Total row below the
chart, because `CurveViewer` and `EqualizerEditor` rendered at
different actual pixel heights. `EqualizerEditor` had an explicit fixed
CSS `height` (196px total) regardless of container width, but
`CurveViewer` had no CSS height at all - its `<svg>` fell back to the
default aspect-ratio-preserving behavior, so its rendered height
tracked the viewBox's aspect ratio against whatever width it was
stretched to, and differed from `EqualizerEditor`'s own fixed height at
any width other than the one exact width where the two aspect ratios
happened to coincide.
- Added a shared module-level constant, `CHART_TOTAL_HEIGHT = 196`, in
  `AquariumLightControlPowerCurvesTab.jsx`. Both components now derive
  their own internal `plotHeight`/`height` as `CHART_TOTAL_HEIGHT -
  axisHeight` instead of hardcoding two independent totals that could
  drift apart later.
- `CurveViewer`'s own `<svg>` gained an explicit `height=
  {CHART_TOTAL_HEIGHT}` attribute, `preserveAspectRatio="none"`, and
  `display: 'block'` - `preserveAspectRatio="none"` decouples the two
  axes, so `width="100%"` still stretches responsively to fill the row
  while `height` stays exactly `CHART_TOTAL_HEIGHT` regardless of that
  width.
- Live-verified via `getBoundingClientRect()` on the Save button before
  and after toggling Viewer -> Editor -> Viewer: `top` stayed at
  `832px` across all three states, and a screenshot confirms the
  "Custom Day" row below stays anchored in place while switching modes.
  No console errors.

**Light Profiles editor redesign** (2026-09-06) - `AquariumLightControlTemplatesTab.jsx`'s
own expanded-row editor, matching the Power Curves editor's own recent
compact-form pass. New shared file `theme.js` exports `BORDER_GREY =
'rgb(222, 222, 222)'` - the same gray already used by the Power Curve
row preview's border, now a named constant instead of a repeated
literal (both that preview and this one's own color-swatch now import
it, rather than each hardcoding `#dedede`/`rgb(222, 222, 222)`
separately).
- Table: new "Default" column between Info and Actions - a small
  circular toggle (`DefaultToggle.jsx`, new) - green circle + check
  when this row IS the default, light-grey circle + X otherwise;
  clicking a non-default row calls the existing `/set-default` route.
  Replaces the old inline "(default)" text next to the name and the
  editor's own "Set default" button (both removed - the row-level
  toggle is now the only way to change it). Clicking the already-
  default row is a no-op (`disabled` when `active`) - there is no
  "unset", same as the existing delete-protection rule.
- Editor row 1: Icon/Name/color-preview/Power now one row - Icon and
  Name lost their labels in favor of placeholders (matching the Power
  Curves compact-form convention), and a live color-preview block sits
  between Name and the Power stepper. `AquariumLightProfilePreview.jsx`
  changed its own prop signature from `{ profile, mainChannels }` to
  `{ channelSpectrum, basePowerWatts, mainChannels }` (plain scalars,
  not a server-row object) specifically so the same component renders
  both the saved table-row preview AND the live in-progress editor
  preview (from the row's own unsaved `draft`) - the color math itself
  is untouched, only the plumbing.
- Editor row 2: Description textarea lost its label, gained
  `placeholder="Description"` - same convention.
- Editor row 3 (channel regulators) - two changes: (a) filtered to
  `mainChannels.filter(c => c.enabled)` only (previously showed all 8
  regardless of enabled state) - disabled channels' own stored spectrum
  values are left alone, just not shown/edited; (b) each row is now
  color-swatch (18px circle, `BORDER_GREY` border, filled with the
  channel's own config color) + plain-text name (no color fill, so
  adjacent colors can't bleed into each other) + slider + right-aligned
  `NN%` readout, instead of the old name-and-value-above-slider layout.
- Regulator slider fill ("сіренький бар... замалювати кольором з
  конфігу, але тільки зліва від повзунка") - implemented as the
  standard cross-browser "filled range" technique: an inline
  `background: linear-gradient(to right, color 0%, color N%,
  borderGrey N%, borderGrey 100%)` computed per slider from its own
  current value, with a new scoped class `.channel-power-range` (core's
  `style.scss`) that clears the browser's own track/progress pseudo-
  elements to transparent so that gradient is what's actually visible -
  native `<input type="range">` has no built-in filled-track visual
  otherwise. Scoped to this one class so every other `.form-range` in
  the app keeps Bootstrap's default track.
- Editor row 4: Save/Cancel only (the "Set default" button moved to the
  row-level toggle above).
- Live-verified: zoomed screenshot of the Default column (green
  check/light-grey X, matches spec); clicked a channel slider's track
  and confirmed both the visual fill and the `%` readout updated
  together, then Cancel and re-confirmed via a fresh API fetch that the
  edit was discarded; clicked a non-default row's toggle, confirmed it
  became the sorted-first default and the previous default's own
  circle switched to the gray X, then reversed it back to the original
  default; confirmed via the process's own live config that exactly 6
  of 8 `mainChannels` are `enabled` and exactly those 6 (not 8) render
  in the editor. No console errors. The pre-existing color-preview
  additive-mixing formula can saturate to solid white for some profiles
  (e.g. "Blue Sky") - confirmed this is unchanged pre-existing behavior
  (same formula, only its argument plumbing changed), not a regression
  from this round.

**Light Profiles editor: channel sliders drive Power, Power rescales
channel sliders** (2026-09-06, same day) - `channel_spectrum[i]` stays
stored as "% of the profile's own `basePowerWatts`" (unchanged - this
is what `process.ts`/the Program diagram multiply against the CURRENT
curve power elsewhere, so it must stay a ratio, not an absolute value).
Only the EDITOR's own interaction model changed:
- Each channel slider now drags/types in that channel's own absolute
  Watts (`min=0`, `max=channel.maxPowerWatts`, `step=0.1`) instead of a
  raw 0-100 spectrum number - `channelWattsOf(spectrum, basePowerWatts)`
  is the one new helper that converts between the two, used both to
  derive the slider's displayed `value` and its right-hand `NN.NW`
  readout (replacing the old `NN%` readout - a % reading next to a
  Watts-bounded slider would have been ambiguous about which 100% it's
  relative to).
- `setChannelWatts(id, i, rawWatts)` - clamps the dragged channel to its
  own `[0, maxPowerWatts]`, recomputes the new total across all enabled
  channels (leaving every OTHER channel's own absolute Watts untouched),
  then re-derives `channelSpectrum` for every enabled channel against
  that new total and writes the new total into `basePowerWatts`. This
  is what makes "Power" recalculate live while dragging any slider.
- `setTotalPower(id, newPower)` (the Power stepper's own `onCommit`) -
  scales every enabled channel's current Watts by the same ratio
  (`newPower / oldTotal`), which leaves their spectrum shares relative
  to EACH OTHER unchanged, then clamps each individually to its own
  `[0, maxPowerWatts]`. If any channel hits its ceiling/floor, the
  achievable total is necessarily short of what was typed - `Power` is
  then set to that ACTUAL clamped total, not the requested one, so it
  never shows a number the sliders below it don't actually add up to.
  `oldTotal === 0` (e.g. a brand new profile) falls back to splitting
  the requested power evenly across enabled channels instead of a
  division-by-zero ratio.
- Both helpers only touch ENABLED channels' math (same rule as the
  channel-filtering round earlier today) - a disabled channel's own
  stored spectrum is left exactly as-is.
- Live-verified: dragging a channel slider down updated the Power field
  immediately (confirmed the new total is the true sum, not the old
  independent value - pre-existing seed data actually had
  `sum(spectrum% * basePowerWatts) != basePowerWatts`, so the very
  first slider touch on a legacy row visibly "corrects" Power to the
  real total, which is the intended new invariant, not a bug); typed
  140 into Power on a profile where 3 of 6 channels were already at
  their own ceiling - the three capped channels stayed pinned at their
  own `maxPowerWatts`, the other three scaled up within their own
  headroom, and Power itself settled at 85.2 (the true achievable sum),
  not 140. Cancelled without saving - confirmed via a fresh API fetch
  that the profile's own stored `channel_spectrum`/`base_power_watts`
  were both untouched. No console errors.

**Light Profiles editor: fixed slider oscillation, added Rule 3
(refuse a Power increase while any channel is saturated), moved
Default into Actions, extended Default to Power Curves** (2026-09-06,
same day) - user-reported bug in the round above: dragging one channel
slider visibly made every OTHER channel's own slider jitter.
- Root cause: `setChannelWatts` rounded both the new total and every
  OTHER channel's re-derived `channelSpectrum` to 1 decimal on every
  single `onChange` (fired continuously during a drag). Each recompute
  read the PREVIOUS render's already-rounded numbers as its own input,
  so the round-trip (`watts -> spectrum% -> watts`) wasn't a true
  no-op - the rounding error compounded across drag ticks into a
  visible wiggle on sliders the user never touched. Fix: dropped ALL
  intermediate rounding from both `setChannelWatts` and `setTotalPower`
  - the draft now carries full float precision, `.toFixed(1)` only at
  render time for display. The math itself was already correct (an
  untouched channel's re-derived spectrum reconstructs its exact same
  Watts) - only the premature rounding broke that identity.
- Rule 3 (explicit user instruction, not implicit) - `setTotalPower`
  now checks, before doing anything else, whether Power is being
  INCREASED and some enabled channel is already at (or past, epsilon
  `1e-6`) its own `maxPowerWatts`. If so, the whole operation is
  refused - `setError` explains which channel and why, `updateDraft` is
  never called. Rationale: a uniform proportional rescale can't grow a
  channel that's already maxed, so honoring the request would mean
  either silently clamping (distorting the spectrum ratio the user set
  on purpose) or silently under-delivering - both are the kind of quiet
  decision the user explicitly said this must never make on its own.
  Decreasing Power is never blocked (always achievable, nothing to
  protect against).
- Found while testing Rule 3: `NumericStepper` (core) optimistically
  displays whatever was typed as soon as it's committed, trusting the
  round-trip to confirm it - true for every other existing caller, but
  Rule 3's refusal never changes `draft.basePowerWatts`, so the input
  kept showing the refused number (e.g. "120.00") forever instead of
  snapping back to the real one. Fixed locally (not in the shared
  `NumericStepper` itself) by bumping a per-row `powerEditNonce` on
  every commit ATTEMPT (accepted or refused) and folding it into the
  stepper's own `key` - forces a fresh instance that re-reads its
  initial text straight from the current, true `value` prop.
- Default toggle moved out of its own dedicated table column into the
  Actions button group (first, before Delete) on BOTH Light Profiles
  and Power Curves - `DefaultToggle.jsx` rewritten to render as an
  `IconButton` (matching the visual convention of every other
  Actions-column button) with a star icon (`cilStar`) instead of the
  green-circle/check-or-X badge: filled `warning` color when active,
  outline `secondary` otherwise, `title="Default"` always. Live bug hit
  building this: passing `variant={undefined}` for the active case fell
  through to `IconButton`'s own `variant = 'outline'` default parameter
  (JS default params only skip on `undefined`) instead of rendering
  solid - fixed by passing `variant={null}` instead, which isn't
  `undefined` so the default never fires.
- Power Curves gain `is_default` for the first time - reverses
  migrations/008_create_power_curves.sql's own original note that
  "default" would live only at the Program level (direct, later user
  instruction: "Додай такий самй чекбокс до таблиці Power Curves").
  `migrations/012_add_power_curve_default.sql` adds the column + the
  same partial-unique-index pattern `light_templates.is_default` uses,
  backfilling exactly one default (lowest id) on any DB migrated from
  before this column existed. `api.ts` gained `POST /power-curves/:id/
  set-default` (identical shape to light_templates') and the same
  "can't delete the default - set a different one first" DELETE guard,
  ordered before the existing "last remaining"/"used by a Program"
  guards.
- Live-verified: dragging a channel slider now leaves every OTHER
  channel's own Watts numerically identical (confirmed via screenshot,
  repeated across two separate drags in a row with no drift); typing a
  Power increase while a channel was saturated showed the error AND
  correctly reverted the displayed Power back to its true value (not
  the refused number); lowering the saturated channels first and
  retrying the SAME increase then succeeded, rescaling all channels
  proportionally with no error; the star renders solid-amber for the
  default row and outline for others on both tables; toggling default
  on Power Curves re-sorts the table (`is_default DESC`) and the
  previously-default row's own Delete button correctly disables with
  the new tooltip once it's no longer default. No console errors.

**Light Profiles editor: draft's own internal shape changed from
spectrum-percent to absolute Watts** (2026-09-07) - user reported the
jitter fix above wasn't actually enough: dragging one channel slider
still visibly made every OTHER channel's own slider twitch, and typing
Power=200 on a profile drove 4 different channels to their own 100%
ceiling simultaneously, breaking the spectrum shape. Root cause of both:
the draft still stored `channelSpectrum` (percent-of-`basePowerWatts`)
as its live-editing source of truth, so touching ONE channel still
required re-deriving EVERY enabled channel's own percent against the
new total on every `onChange` - mathematically a no-op for untouched
channels, but a real recompute nonetheless, and the DOM element for
every other slider still received a freshly-computed (if numerically
equal) value on every drag tick.

Fix: `AquariumLightControlTemplatesTab.jsx`'s draft now keeps
`channelWatts` (plain absolute Watts per channel, aligned to
`mainChannels`) as its ONE live-editing source of truth, not a
percentage of anything:
- `setChannelWatts(id, i, rawWatts)` is now a plain `array.map`
  single-index write - every other index is the literal same array
  element, not a value re-derived to match it. There is structurally
  nothing left that could recompute, let alone drift, an untouched
  channel.
- `setTotalPower` scales `channelWatts` directly by a ratio, with the
  bug 2 fix folded in: instead of scaling by the FULL requested ratio
  and then independently `Math.min`/`Math.max`-clamping each channel
  afterward (which is what let 4 channels get squashed to their own
  ceiling simultaneously, discarding their relative proportions), it
  now computes `maxRatio = min across enabled channels of
  (channel.maxPowerWatts / currentWatts)` FIRST - the single tightest
  channel - and caps the entire scale-up at that one ratio. Every
  channel then scales by the exact same factor; at most the ONE
  limiting channel ends up exactly at its own ceiling, everyone else
  stays strictly proportional and below their own max. Power itself
  settles at the resulting achievable total, not the requested number,
  with an informational message naming the limiting channel (distinct
  from the pre-existing "already saturated, refuse outright" Rule 3
  case, which fires BEFORE this and still hard-blocks with no state
  change).
- `channelSpectrum`/`basePowerWatts` (the DB's own stored shape,
  unchanged - still what `process.ts`/Programs multiply against the
  current curve power) are now only computed at the two boundaries:
  `channelWattsFromRow`/`draftFromRow` convert INTO `channelWatts` when
  a row is loaded into a draft, and the new `draftToPayload` converts
  BACK OUT at save time. Disabled channels' own stored percent is
  carried through this round-trip via a separate `disabledSpectrum`
  array, untouched - re-expressing them against a new total they were
  never meant to be a ratio of would silently change a value the user
  never edited.
- `AquariumLightProfilePreview.jsx` simplified to accept `channelWatts`
  directly (dropped its own `channelSpectrum`/`basePowerWatts` props and
  internal re-derivation) - both call sites (table-row preview and the
  editor's own live preview) already have Watts on hand now.
- Live-verified: dragging one channel left every other channel's own
  displayed Watts pixel-identical (screenshot before/after); typing
  Power=200 on the same profile that previously broke into 4 channels
  at 100% now shows "Power capped at 54.0W to keep the spectrum intact -
  'Blue' would exceed its maximum otherwise" with Blue alone at its
  exact 20.0W ceiling and every other channel strictly below its own
  max, correctly proportional. Cancelled without saving - confirmed via
  a fresh API fetch the profile's own stored data was untouched. No
  console errors.

**Removed the "Power capped" info banner; rewrote the color preview to
preserve hue at any power level** (2026-09-07, same day) - two direct
follow-ups.
- `setTotalPower`'s informational `setError` for the "capped, not
  refused" case (bug 2's fix, previous round) is gone - the limiting
  math itself is unchanged, it just no longer explains itself. Explicit
  user instruction: correctly limiting it is enough, no banner needed
  (distinct from Rule 3's own hard-refuse error, which still fires and
  still explains itself - a different, more disruptive case that wasn't
  in scope here). The now-unused `limitingChannel` tracking variable was
  removed along with it.
- `AquariumLightProfilePreview.jsx`'s own color formula rewritten -
  live-verified the reported symptom first (fetched "Daytime TEST"'s
  own `channel_spectrum`/`base_power_watts` and every enabled channel's
  `maxPowerWatts`, hand-computed the old formula's output: additively
  summing each channel's OWN alpha - relative to ITS OWN max - straight
  into r/g/b let two or three moderately-loaded channels alone blow
  every component past 255, exactly matching "30% -> greenish, 50% ->
  white" and "most previews in the list are almost white"). Replaced
  with hue/brightness computed separately: HUE is a weighted average of
  the enabled channels' own colors (weighted by each channel's OWN
  share of the profile's current total Watts - a blend, not a sum, so
  it cannot oversaturate no matter how many channels contribute, and
  stays constant as power scales uniformly); BRIGHTNESS is total Watts
  as a fraction of the system's real ceiling (sum of every enabled
  channel's own `maxPowerWatts`) - what makes a profile at 30-50% of
  that ceiling read as visibly dimmer than one near 100%, instead of
  both washing out to white.
- Live-verified: "Daytime TEST" (34.55W of a 120W 6-channel ceiling) now
  renders `rgb(36, 46, 38)` (dark, hue-tinted, matches a hand
  calculation of the new formula exactly) instead of near-white;
  dragging its own Power up to 59.06W (Blue's own cap, silently, no
  banner) rendered `rgb(62, 79, 66)` in the live editor preview - the
  SAME RGB ratios as the 34.55W state scaled by the same ~1.71x the
  Watts increased by, confirming hue is preserved and only brightness
  moved; every OTHER profile in the list's own row preview also went
  from uniformly near-white to visually distinct dim colors. Cancelled
  without saving, confirmed via a fresh API fetch. No console errors.

**Removed the Rule 3 error banner entirely (disable the "+" button
instead); fixed color preview brightness to key off the single
most-loaded channel, not total-system fraction** (2026-09-07, same
day) - two more direct follow-ups.
- Rule 3's hard-refuse case (`setTotalPower`, "some channel already at
  its own max") no longer calls `setError` at all - direct instruction:
  "МИ НЕ ПОКАЗОЄМО ЦЬОГО БЛОКУ З ПОМИЛКАМИ. Тільки дісеблимо відповідну
  кнопку (+)" (we do not show this error block - only disable the
  corresponding "+" button). `NumericStepper` (core,
  `apps/ui/src/views/devices/NumericStepper.jsx`) gained a new
  `incrementDisabled` prop - disables just the "+" button/hold-repeat,
  leaving "-" and the text input usable, for callers whose effective
  ceiling isn't a single fixed `max` number but a dynamic runtime
  constraint. `AquariumLightControlTemplatesTab.jsx`'s own
  `canIncreasePower` (mirrors Rule 3's own saturation check) drives it.
  Typing a value directly into the text field that Rule 3 would still
  refuse is now a silent no-op (the `powerEditNonce` remount from the
  previous round already snaps the displayed number back to the true
  one with no banner).
- Color preview: a SEPARATE bug from the hue-blending fix two rounds
  ago - live-verified ("Daytime TEST", all channels at 0 except Blue at
  its own 100%/20W) that this rendered nearly BLACK, not blue. Root
  cause: brightness was total power as a fraction of the WHOLE system's
  combined ceiling (sum of every enabled channel's own `maxPowerWatts`)
  - a single channel's own 20W max is a small slice of a 6-channel,
  120W combined system, so "one channel maxed out" read as only ~17%
  system-wide brightness. Brightness is now the single MOST-LOADED
  enabled channel's own ratio to ITS OWN max (`Math.max` across
  channels of `watts/maxPowerWatts`) - a channel genuinely at its own
  ceiling now reads at full brightness regardless of how many other
  channels exist or sit idle, and moderately-loaded multi-channel
  profiles still can't oversaturate (their own max ratio stays well
  under 1 even though summing them additively would have blown past
  255 - the original bug two rounds ago). Hue is still the same
  weighted-average blend, untouched.
- Live-verified across three scenarios on "Daytime TEST": (1) all
  channels 0 except Blue at exactly its own 20W max - preview rendered
  `rgb(59, 130, 246)`, an EXACT match to Blue's own configured
  `#3b82f6`; (2) same state, confirmed the Power stepper's own "+"
  button is `disabled: true` (`-` stays `false`) with no error banner
  anywhere on the page, and typing "40" directly into the text field
  silently snapped back to "20.00"; (3) added Red at 4.3W (21.5% of its
  own max) alongside Blue still at its 20W ceiling - preview rendered
  `rgb(89, 122, 217)`, matching a hand calculation exactly (blue-
  dominant hue with a visible warm tint, brightness still 1.0 since
  Blue remains the limiting/saturated channel). Cancelled without
  saving each time, confirmed via a fresh API fetch. No console errors.

**Color preview: switched the whole mixing model to "screen blend"**
(2026-09-07, same day) - user follow-up after confirming the previous
round's fixes look correct: "коли всі регулятори в 100%... очікую
максимального заповнення prevew яскравістю" (when every regulator is
at 100%, expected the preview to be at MAXIMUM brightness fill - not
literally white, since these aren't pure R/G/B channels, but clearly
not a muted mid-tone either). Live-verified the complaint first: all 6
enabled channels forced to their own exact 100% rendered
`rgb(174, 180, 146)` - a pale olive, because brightness (the single
most-loaded channel's own ratio) WAS already exactly 1.0, but the hue
(a weighted average of 6 fairly different channel colors) is
inherently a muted, desaturated blend regardless of how bright it's
scaled - averaging can never produce a vivid/bright result on its own.
- Replaced the two-part "weighted-average hue + separate brightness
  scalar" design with a single "screen blend" formula (the standard
  technique for combining several LIGHT sources, as opposed to
  paint/pigment): per RGB component, `1 - Π(1 - alpha_i *
  colorNorm_i)` across every enabled channel, `alpha_i` = that
  channel's own Watts / its own `maxPowerWatts`. This one formula
  satisfies every case validated across this whole multi-round
  investigation, with no separate brightness variable:
  - A single active channel reduces to EXACTLY its own configured
    color (the product degenerates to just that channel's own term).
  - Several LOW/MODERATE alphas combine gently - each `(1 -
    alpha_i*colorNorm_i)` factor stays close to 1, so the product
    doesn't collapse toward 0 (and the result toward 255) nearly as
    fast as a raw additive sum would - this is what keeps the
    now-two-rounds-old original bug (2-3 moderately-loaded channels
    alone clipping to solid white) fixed.
  - Several channels ALL pushed toward their own 100% correctly trend
    toward a bright, desaturated (often near-white) result - which IS
    "maximum fill", not oversaturation, once multiple different-
    colored channels are genuinely all near their own ceiling
    simultaneously (physically how overlapping full-intensity light
    sources actually look).
- Live-verified four scenarios on "Daytime TEST": (1) single Blue
  channel at its own 100%, others 0 - unchanged, still
  `rgb(59, 130, 246)`, an exact match to Blue's own configured color;
  (2) all 6 enabled channels at their own exact 100% (120W total) -
  now `rgb(255, 255, 255)`, satisfying the "maximum fill" request; (3)
  all 6 at a moderate 40% each (48W total) - `rgb(221, 222, 206)`, a
  bright pale cream, noticeably brighter than the previous formula's
  result for the same input but NOT clipped to solid white; (4) the
  ORIGINAL reported-bug scenario (Daytime TEST's own real 34.55W-ish
  distribution, individual channel ratios up to 0.585) - `rgb(161, 184,
  177)`, a light teal-grey, brighter than the previous round's
  `rgb(36, 46, 38)` but still well short of white, confirming the
  original "clips to solid white at just ~50%" bug stays fixed under
  the new formula too. Cancelled every test without saving, confirmed
  via a fresh API fetch. No console errors. Note: this is a genuine,
  visible behavior change for moderate multi-channel profiles (they now
  render noticeably brighter than the immediately-prior round shipped) -
  flagging this explicitly in case it needs revisiting once seen across
  more real profiles, not just the ones tested here.

**Light Profiles table: renamed "Info" to "Power", moved "Add profile"
into the table header as "Create"** (2026-09-07) - matches Power
Curves' own already-established table-header convention exactly (its
own last header cell holds the Create button instead of a text label,
replacing the standalone button row above the table). No behavior
change, purely layout/label - live-verified the header button still
opens the same "New profile" inline row.

**Renamed the Library deep-link column's own displayed text from
"link" to "source"** (2026-09-07, cross-cutting, unrelated to this
aquarium project's own development but requested alongside it) -
`LibraryTypeLink.jsx` (core, `apps/ui/src/components/table/`) is the
one shared component behind the Type column on Nodes/Devices/Processes
(and by extension Simulator, which reuses `ProcessesTable.jsx`) -
found centralized via a codebase search, confirmed only one place
needed editing. Only the rendered `<a>` text changed; the route
(`#/library?kind=...&type=...`) and `target="_blank"` behavior are
untouched. Live-verified on all three list pages plus this project's
own Light Profiles/Power Curves tables (which route through the same
component for their own process's Type cell) - "source" now shows
everywhere "link" used to, still opens the correct Library deep link
in a new tab. No console errors.

**Added an icon to each of the panel's own 4 tab title-links**
(`AquariumLightControlPanel.jsx`, 2026-09-07) - Control ->
`cilSpeedometer`, Programs -> `cilCalendar`, Light Profiles ->
`cilLightbulb`, Power Curves -> `cilEqualizer` (semantic match: the
curve editor component itself is named `EqualizerEditor`). All four
from `@coreui/icons`' free set, rendered via `<CIcon>` from
`@coreui/icons-react` placed before each `<CTab>`'s own label text.
`cilSpeedometer` is also already used for the top-level sidebar's own
"Dashboard" nav item (`_nav.jsx`) - a deliberate, harmless reuse since
the two never appear together on screen. Vertical centering used this
project's already-established `align-middle` convention (documented in
`IconButton.jsx`'s own doc comment, also applied in
`ResetFiltersButton.jsx`/`NotificationCenterModal.jsx`) - `className="me-2
align-middle"` on the bare `<CIcon>` itself, no flex wrapper, so the
tab's own height still comes from line-height like every sibling tab.
Live-verified by zooming into the tab bar in the browser across all
four tabs (both the active/blue and inactive states) - every icon sits
level with its label's text, no baseline offset. No layout regression
on the surrounding row (Actions column, Status/Power columns untouched).

**Fixed: Light Profiles/Power Curves/Programs rows missing
`noBorderWhenExpanded` - a stray separator line between a row and its
own expanded editor** (2026-09-07) - all three of this panel's own
expandable-row tables built their expanded editor row correctly
(`<CTableDataCell colSpan={N} className="p-0">`, no padding, letting
the editor own its own internal spacing) but never applied core's
established `noBorderWhenExpanded` pattern (`ProcessesTable.jsx`/
`DevicesList.jsx`/`NodesList.jsx`: `border-bottom-0` on every cell of
the PARENT row while it's expanded) to the parent row itself - so
Bootstrap/CoreUI's own per-row bottom border stayed there, reading as
a redundant line splitting the row from its own detail panel right
below it. This is a different bug from the already-documented
`table-no-last-border` utility above - that one only ever addressed
the double-border at the very bottom of the whole table, not this
per-row parent/detail seam. Fixed identically in all three tables
(`AquariumLightControlTemplatesTab.jsx`, `AquariumLightControlPower
CurvesTab.jsx`, `AquariumLightControlProgramsTab.jsx`): each row's map
now computes `noBorderWhenExpanded = isExpanded(id) ? 'border-bottom-0'
: undefined` and applies it to every one of that row's own
`<CTableDataCell>`s (plus the `text-end` cell, string-concatenated).
The "New profile"/"New power curve"/"New program" placeholder row
above an in-progress `creating` editor gets the same `border-bottom-0`
added directly to its own single cell, since it has an identical
row-then-editor structure. Live-verified by expanding one row per
table and zooming into the seam in the browser - no line between the
row and its editor in any of the three, matching how Devices/Nodes/
Processes expand rows already look. No data mutated during the check
(pure UI expand/collapse), no console errors.

**Programs tab editor redesign, matching Power Curves' own established
style** (2026-09-07) - `AquariumLightControlProgramsTab.jsx`:
- Top row now matches Power Curves exactly: `Name` and `Power Curve`
  lost their label divs (placeholder text instead, `Power Curve`
  select sized `width: 'auto'`), and a new `Step` selector (`STEP_OPTIONS
  = [1, 2, 5, 10, 15, 20, 30, 60]`, wider range than Power Curves' own
  since period boundaries can reasonably want finer control) sits after
  it with the same `"Step:" label + auto-width select` treatment.
  `Step` here is a NEW, program-only concept - it governs how coarsely
  period boundaries snap/move in the table below, completely
  independent of the selected Power Curve's own `step_minutes` (that
  one is the curve's own data resolution). Deliberately not persisted
  server-side (`light_programs` has no such column, and none was
  added) - stripped from the payload before every save/PATCH, same
  precedent as this same tab's Power Curves sibling stripping its own
  `mode: 'viewer'/'editor'` field. Defaults to the selected curve's own
  step when a draft is first created/loaded, then edited independently.
- `ProgramDiagram` grid rebuilt to match
  `AquariumLightControlPowerCurvesTab.jsx`'s own `CurveViewer` exactly:
  a 2-hour-spaced vertical grid (major every 6h at 0.5 opacity, minor
  every 2h at 0.3, both labeled), a zero baseline, and the hour labels
  now living in their own `axisHeight` strip below the zero line
  instead of overlapping the chart content (previously only the major
  6h marks were labeled, and the labels sat inside the plot area).
  Background stays black, unchanged.
- The colored band (spectrum preview) and the curve line's own clip
  area are now a fixed 30%/70% vertical split of the plot height (was
  a fixed 24px band against whatever remained) - a small 4px gap
  between them, matching the ratio the user asked for directly.
- Period-boundary lines switched from dashed white
  (`strokeDasharray="3,3"`, 1px, 0.6 opacity) to solid 2px
  `var(--cui-danger, red)` - reads unambiguously as "a boundary," not
  just another gridline, and stays visible against the colored band.
- Periods table: the separate "End" column is gone entirely (a
  period's end is always implicitly the next period's start, or the
  day's own end for the last period - no independent value ever
  existed, so showing it was redundant given Start is now directly
  editable). Start is now `[-] [native <input type="time">] [+]` for
  every row except the fixed first period (still plain text, `00:00`,
  never editable) - typing an arbitrary time rounds to the nearest
  multiple of the new Step field via `roundToStep`/`parseHHMM`, then
  goes through the existing `moveBoundary` clamp unchanged (neighbors
  still can't be squeezed below one Step). Up/Down/Remove switched from
  text buttons to the shared `IconButton` component (`cilArrowTop`/
  `cilArrowBottom`/`cilTrash`, matching `ConfirmDeleteButton`'s and
  `NamedListManager.jsx`'s own icon-button precedent elsewhere in this
  codebase), merged into one trailing actions cell instead of two
  separate columns.
- The periods table itself is now two equal side-by-side mini-tables
  (`table-no-last-border`, no header row, for compactness) instead of
  one full-width table - `periods` plus one trailing "Add Period" slot
  are split column-major: column 1 gets the first `ceil((N+1)/2)`
  items (always a plain prefix of real periods), column 2 gets the
  rest. Since the Add Period button is always exactly item `N` of the
  `N+1`-item sequence, and column 1's size is always `<= N`, the button
  always lands as column 2's own last row with no special-casing -
  verified algebraically and live for N=1 (button alone in column 2)
  and N=5 (3 periods in column 1, 2 periods + button in column 2,
  matching the user's own worked example exactly).
- Live-verified in the browser: typing `08:53` into a 15-min-step
  period's start snapped to `09:00` (533/15 rounds to 36, `36*15=540`);
  the Down icon button correctly swapped two periods' own Light
  Profile assignments; the diagram's red boundary line and Wh figures
  updated live during both edits. Cancelled every test and confirmed
  via a fresh `/light-programs` fetch that nothing persisted. No
  console errors.

**`ProgramDiagram`'s colored band was a coarse blocky step function,
not the smooth gradient it was originally spec'd as** (2026-09-07) -
"Ми передбачаємо згладжування... на поточному графіку потрібно це
також візуалізувати. Зараз там дуже груба градація з малою
роздільчою здатністю візуально." The band was always meant to be a
genuine gradient (archive-development's own 2026-08-31 Q&A:
"градієнтом кольору/яскравості"), but every round so far rendered one
flat-filled `<rect>` per Power Curve grid cell - correct color per
cell, but a hard visible edge at every cell boundary instead of a
continuous transition. Fixed by replacing the per-cell rects with a
single SVG `<linearGradient>`: one `<stop>` per cell, anchored at that
cell's own center minute - the exact same anchor convention the curve
line's own bezier smoothing already uses just above it in the same
component - so the browser's own linear RGB interpolation between
adjacent stops does the smoothing, no extra math needed. A single
gradient-filled `<rect>` replaces the old per-cell loop.
- While touching this, also fixed a latent (not yet user-visible, but
  real) id-collision bug: both the new gradient and the pre-existing
  `clipPath` used a hardcoded string id (`"program-diagram-clip"`).
  Since more than one Program row can be expanded at once
  (`useExpandableRows` allows it, same as every other tab in this
  panel), two simultaneously-rendered `ProgramDiagram` instances would
  each emit an element with the SAME id into the same document, and
  `url(#...)` lookups are id-based, not scoped to the nearest
  ancestor - the browser resolves to whichever instance's `<defs>`
  rendered last, silently breaking every other instance's own clip/
  fill. Fixed via React's `useId()` (React 19, already in use elsewhere
  in this app's own component tree) for both the gradient and clip
  ids - this is React's own documented pattern for exactly this SVG
  `url(#id)` reference case.
- Live-verified in the browser (zoomed screenshot): the band now shows
  a genuinely continuous color transition across the whole day instead
  of visible hard steps at each 15-minute cell boundary. No console
  errors on reload or on re-expanding the row.

**Program diagram polish round 2 + Programs list-row/editor parity with
Light Profiles/Power Curves** (2026-09-07, immediately after the
gradient fix above - "Градація кольорів на чорному фоні виглядає
НЕЙМОВІРНО") - six items in one pass, all in
`AquariumLightControlProgramsTab.jsx` unless noted:
1. Gridlines and the red period-boundary lines now start at `curveTop`
   instead of `0`, so they no longer run through the gradient band -
   the band stays a clean, uninterrupted color area on black, exactly
   like the request ("роздільчі лінії повинні закінчуватися зверху ДО
   ГРАДАЦІЇ").
2. The curve line's own zero-anchor/run-splitting stroke-break logic,
   previously only in `AquariumLightControlPowerCurvesTab.jsx`'s
   `CurveViewer`, is now ported into `ProgramDiagram` too - a 0W
   stretch is a genuine gap in the white line instead of a flat line
   sitting on the baseline ("Біла жирна лінія... не повинна
   відображатися... обрив, як на попередніх формах").
3. Horizontal zoom + pan: plain `Scroll` pans (`el.scrollLeft +=
   e.deltaY`, falling back to `e.deltaX` for browsers/devices that
   already convert Shift+wheel or a trackpad swipe into a deltaX), and
   Ctrl(/Cmd)+Scroll zooms, anchored on the cursor position so the
   point under the mouse stays put across the zoom change. Ctrl/Cmd
   was picked (over Shift) as the answer to the user's own "what's
   standard?" question - it's what Google Maps/Figma/image viewers all
   use for scroll-to-zoom, specifically because plain scroll is
   reserved for panning, and it's also what a trackpad's own pinch
   gesture already reports as `ctrlKey: true` on its wheel events, so
   one binding covers mouse wheel and trackpad pinch for free. Needs a
   native (non-React) `wheel` listener added via `useEffect` +
   `addEventListener(..., {passive: false})` - React's own synthetic
   `onWheel` is registered `passive: true` at the root since React 17,
   so `e.preventDefault()` inside a plain `onWheel` handler is silently
   ignored and can't block the browser's own page-zoom/scroll.
   - **Caught and fixed a genuine ResizeObserver runaway feedback loop
     while building this** - the first attempt measured the zoomed
     SVG's own `overflow-x: auto` wrapper directly, which sits inside a
     `<CTableDataCell colSpan={5}>` using CoreUI's default `table-
     layout: auto`. That layout algorithm still consults an `overflow:
     auto` descendant's own preferred width when sizing columns, so a
     zoomed-in (wider) SVG inflated the surrounding table cell instead
     of scrolling inside itself - which made the NEXT ResizeObserver
     tick report an even bigger container width, compounding every
     frame. Live-caught: a single simulated wheel tick (one call,
     confirmed via an instrumented `addEventListener`/`dispatchEvent`
     counter) produced a reported SVG width in the tens of millions of
     pixels. This is the EXACT bug `AquariumLightControlPowerCurvesTab
     .jsx`'s own `EqualizerEditor` already hit and fixed (documented
     above, 2026-09-04 - "Power Curves polish... Editor width/scroll
     fix") - same root cause, same fix: wrap the two `<CTableDataCell
     colSpan={5} className="p-0">` cells' own content (the "new
     program" row and the per-row expanded editor) in a `<div
     style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)'
     }}>`, the one sizing context that genuinely ignores a
     descendant's intrinsic content width instead of bubbling it
     upward. Once applied, measuring `containerRef` directly settled
     correctly - re-verified live: a single wheel tick now produces
     exactly the expected `oldWidth * exp(-deltaY * 0.0015)`, and 10
     zoom-out ticks return the width to precisely its original value.
4. The bottom action row is now right-aligned, in order: `Plant: X Wh
   (Y%)` (only when the config has plant channels) → `Total: X Wh` →
   `Save` → `Cancel`.
5. The standalone `Plant:`/`Total:` block that used to sit directly
   under the diagram is gone - folded into the row above.
6. Programs' outer list table now matches Light Profiles'/Power
   Curves' own conventions exactly: the "Add program" button moved out
   of its own row into the table header's last cell as "Create"
   (replacing the "Actions" label), and each row's own Actions cell
   gained a quick star toggle for `is_active` - clicking it calls
   `/set-active` directly, no need to expand the row first. This star
   reuses `DefaultToggle.jsx` (previously Light Profiles/Power Curves-
   only, `is_default`-specific) via a new `label` prop (defaults to
   `'Default'`, passed as `'Active'` here) - the star's own on/off
   coloring, disabled-when-already-active, and delete-protection-style
   tooltip behavior are identical regardless of what the underlying
   boolean is called, so this was a one-line generalization rather
   than a new component. With the row now offering this shortcut, the
   editor's own former "Set active" button (redundant with it, and not
   something Light Profiles/Power Curves have either) was removed -
   resolves why item 4's own ordering above doesn't mention it.
Live-verified every item in the browser: gridlines/red lines now stop
cleanly above the band (zoomed screenshot); a 0W stretch shows a real
gap in the curve line; Ctrl+Scroll zoom and plain-Scroll pan both work
and settle back to the exact original width after equal and opposite
zoom ticks; the header "Create" button and row-level star render and
match Light Profiles/Power Curves pixel-for-pixel; Plant/Total/Save/
Cancel render as one right-aligned row. Cancelled every test and
confirmed via a fresh `/light-programs` fetch that nothing persisted.
No console errors or warnings (including no React "can't preventDefault
inside passive event listener" warning, confirming the native listener
approach is working as intended).

**Program diagram polish round 3: constant-pixel red lines, band/grid
seam, fixed curve scale** (2026-09-08, immediately after round 2 above)
- three more issues in `ProgramDiagram`, all a direct consequence of
this being the first diagram in this project to use zoom or to sit next
to Power Curves' own fixed-scale convention:
1. **Red period-boundary lines got visibly wider as zoom increased,
   defeating the whole point of zooming in to separate them** -
   `preserveAspectRatio="none"` scales X and Y independently, so a
   vertical line's own on-screen thickness (purely an X-axis quantity)
   grows with the X scale even though its `strokeWidth` (a viewBox user-
   unit value) never changes. Fixed by computing `xScale = svgWidthPx /
   width` and setting `strokeWidth={2 / xScale}` - this converts a
   fixed 2-screen-pixel target back into whatever user-unit value
   renders at exactly 2px at the CURRENT zoom level, so the lines
   genuinely separate as you zoom in instead of just moving apart while
   staying just as fat. Live-verified: `stroke-width` attribute value
   dropped from 0.995 to 0.470 as `zoom` increased (svg width 1206px ->
   2553px) - exactly matching `2 * 600 / svgWidthPx` at each step - and
   a screenshot at high zoom around the three clustered boundaries near
   17:00 shows them as clearly separated thin lines instead of a merged
   blob.
2. **A visible black seam between the gradient band and the grid/curve
   area below it** - the band's own `<rect>` was drawn at `height=
   {bandHeight}` (the 30%-of-plot-height figure used for the band/curve
   proportion split), leaving the `bandGap` (4 units, added for LAYOUT
   spacing so the curve line doesn't start flush against the band)
   rendered as literal empty black space instead of staying an invisible
   spacing concept. The user's own DevTools experiment (manually forcing
   the rect's CSS height to 43px, i.e. exactly `bandHeight (39) +
   bandGap (4)`) pinpointed the fix directly: render the rect at
   `height={curveTop}` (= `bandHeight + bandGap`) instead of
   `height={bandHeight}` - the band now visually fills the entire area
   up to where the curve's own clip region begins, while `bandHeight`/
   `bandGap` keep governing the 30/70 proportion and the curve's own
   start position exactly as before. Live-verified: no visible seam in
   a zoomed screenshot of the band/grid boundary.
3. **The curve line's own vertical scale was auto-fit to the SELECTED
   curve's own peak value, not the system's fixed capacity** - "Поточний
   (є тільки один в programs) впертий вверху до упору, а в темплейті
   він менший" (the same curve, shown small/proportional in Power
   Curves' own CurveViewer, always rendered pinned to the very top
   here). Root cause: `maxPower` was `Math.max(...points.map(p =>
   p.powerWatts), 1)` - the curve's own peak, so EVERY curve's peak
   necessarily touches the top of the chart regardless of how much of
   the system's real capacity it uses. Fixed by switching to the exact
   same fixed-ceiling formula `AquariumLightControlPowerCurvesTab.jsx`'s
   own `CurveViewer` already uses: `mainChannels.filter(c =>
   c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) ||
   100` - the sum of every enabled main channel's own `maxPowerWatts`,
   a constant regardless of which curve is selected, so two different
   curves' relative REAL power levels are now comparable at a glance
   between this diagram and Power Curves' own, matching that tab's own
   long-standing "no auto-scaling, real levels not just shapes"
   convention (documented above, 2026-09-04 round). Live-verified: the
   "Default" curve's own peak now sits well below the chart's top edge,
   matching its proportionally smaller appearance in the Power Curves
   tab for the same curve.
All three verified together in one browser session; cancelled the test
edit and confirmed via a fresh `/light-programs` fetch that nothing
persisted. No console errors.

**Program diagram round 4 + real Preview/Max/Plant/Total columns on the
Programs list + hover highlight + cosmetic cleanup** (2026-09-08) -
seven items in one pass across the three template tabs:
1. **Band/curve split changed 30/70 -> 40/60, total height +20%**
   (150 -> 180) in `ProgramDiagram` - pure visual tuning of the same
   `bandHeight`/`curveTop`/`curveHeight` math from the earlier rounds,
   no model changes.
2. **Hover a period row -> highlight its own stretch of the diagram** -
   `hoveredPeriod` state (`{ id, start, end } | null`) lifted to the top
   of `AquariumLightControlProgramsTab` (NOT inside `renderEditor` -
   that's a plain helper function called 0-N times per render for
   whichever rows are expanded, not its own component, so hooks can't
   live inside it - Rules of Hooks). Set via `onMouseEnter`/
   `onMouseLeave` on each period `<CTableRow>`, matched against the
   period's own literal `start`/`end` minutes (not an array index -
   avoids any risk of index/sort-order mismatch between the table and
   the diagram's own independently-sorted `sortedPeriods`). `ProgramDiagram`
   renders one extra semi-transparent `var(--cui-warning)` rect at
   `fillOpacity={0.3}`, drawn last so it tints the band/grid/curve
   underneath instead of being covered by them.
3. **Removed the border on the period row's Up/Down/Remove icon
   buttons** - added `variant="ghost"` to each `IconButton` (was
   falling through to `IconButton`'s own default `variant='outline'`,
   which draws a visible border) - matches `NamedListManager.jsx`'s own
   ghost-variant icon buttons elsewhere in this codebase.
4. **Reduced bottom padding at the end of all three template tabs'
   expanded editors** - Programs' own wrapper `pt-0 pb-3 px-2` ->
   `pt-0 pb-1 px-2`; Light Profiles' and Power Curves' own `p-3 pt-2` ->
   `p-3 pt-2 pb-1` (Bootstrap's per-side utility classes take precedence
   over the shorthand regardless of className string order - same
   precedent this codebase already relies on for the existing `pt-2`
   override).
5. **Programs list table: Preview is now a real diagram, Info replaced
   by Max/Plant/Total** - new `AquariumProgramPreview.jsx` (was a bare
   placeholder), a shrunk-down (200x30, 0 internal padding) copy of
   `ProgramDiagram`'s own 40/60 band/curve split, but stripped to just
   the two data layers - no grid, hour labels, red boundary lines, or
   axis strip - "має відображати зменшену копію діаграми... але на
   діаграмі з кривою бачимо тільки криву білу лінію рівнів. 0
   паддінгів. Мінімалізм", matching `AquariumPowerCurvePreview.jsx`'s
   own "thumbnail, not a diagram to read values off of" convention.
   Small helpers (`hexToRgb`, `periodAtMinute`, `channelWattsAtCell`,
   `mixCellColor`) are duplicated into the new file rather than
   imported - matches this project's own established pattern of each
   Preview component being a small, self-contained visual widget, not
   fed by the main tab module's internals (`AquariumLightProfilePreview
   .jsx` already duplicates its own `hexToRgb` the same way). The list's
   own `Info` column ("N periods") is gone, replaced by `Max` (curve's
   own peak Watts, same expression Power Curves' own list row already
   uses), `Plant`, and `Total` (both via `computeProgramMetrics`, now
   called once per row instead of only for whichever row is expanded).
   `colSpan={5}` -> `colSpan={7}` throughout (2 new columns).
6. **Color-mixing formula switched from plain additive to screen blend**
   (ported into `mixCellColor`, used by both `ProgramDiagram` and the
   new `AquariumProgramPreview.jsx`) - "Ми сьогодні мали таку саму
   проблему в Light Profiles Preview - подивись, як її вирішили."
   Exact same formula/reasoning as `AquariumLightProfilePreview.jsx`'s
   own doc comment: per RGB component, `1 - Π(1 - alpha_i *
   colorNorm_i)`, `alpha_i` = that channel's own Watts relative to ITS
   OWN `maxPowerWatts` (not a shared reference, which the old
   `mixCellColor` used and which this fix removes - `referenceMax` is
   gone from this file entirely). Live-verified the fix is real but
   caught something worth flagging honestly rather than overclaiming:
   for the "test" program's own "Tropical Sun" Light Profile (very high
   spectrum % on Cold/Warm White, both only 20W-capacity channels)
   riding on the "Aquarium Day" curve's own 28.5W-95W midday swing,
   computed both formulas directly (matching the real seeded data) -
   the OLD additive formula gave literally identical `rgb(255,255,255)`
   at both the dip and the peak (confirms the reported bug exactly:
   zero visible difference); the NEW screen blend gives `rgb(255,255,
   245)` at the dip vs `rgb(255,255,255)` at the peak - a genuine but
   very subtle difference, because this specific profile's own Cold/
   Warm White channels individually saturate (`alpha=1`) well before
   even the dip's own 28.5W, and once a near-white channel is fully
   saturated, screen blend (correctly, physically) trends toward white
   regardless of other channels' remaining headroom. This is the same
   formula that already satisfies every case for Light Profiles - the
   remaining subtlety here is this specific profile/curve pairing's own
   calibration (extreme spectrum weighting on low-capacity pale
   channels), not a further bug in the mixing math.
Live-verified every item together in the browser: 40/60 split and
taller diagram visible on reload; hovering a period row paints its
exact stretch yellow between its own two red lines; icon buttons
render border-free; all three tabs' editors sit with noticeably less
trailing whitespace; the Programs list shows real gradient+curve
previews and populated Max/Plant/Total columns for every row, not just
the expanded one. **Also caught and fixed, while verifying**: the
"Default" program's own periods had drifted from their original seeded
`lightProfileId` values (10,2,2,13,12 -> 10,2,12,10,14) - leftover from
an earlier round's own interactive Up/Down-button testing that a
`Cancel` click apparently didn't fully undo (`updated_at` timestamp
pointed at an earlier session). Restored via a direct `PATCH
/light-programs/1` back to the original values, confirmed via a fresh
fetch. No console errors after the fix.

**Program diagram round 5: band/curve divider, centered "00:00",
borderless periods table** (2026-09-09) - three small `ProgramDiagram`/
period-table fixes:
1. Added a divider line between the color band and the curve area,
   same style/opacity as the existing zero baseline (`stroke="var(
   --cui-border-color, #444)"`, `strokeWidth={1}`, `strokeOpacity=
   {0.3}`) - "додай роздільну лінію між цими блоками, як на 0". Drawn
   at `y1=y2=curveTop`, spanning the full width, right after the band
   rect and before the zero baseline in source order.
2. The fixed first period's `00:00` label is now horizontally centered
   in its own cell (`d-block text-center` on the span) - previously
   left-aligned like every other cell's text, inconsistent with the
   editable rows' own `-`/time-input/`+` group which visually centers
   itself in the column.
3. Removed all borders between rows in both period mini-tables -
   swapped the `table-no-last-border` utility class (which only ever
   addressed the double-border at the very BOTTOM of a table) for
   CoreUI's own `borderless` prop (`<CTable borderless>`, a real
   Bootstrap `.table-borderless` toggle already used elsewhere in this
   codebase - `DevicesList.jsx`'s own reading-data tables, `Service
   .jsx`) - removes every row-to-row divider outright, a strictly
   stronger version of what the utility class was doing here, so no
   need to keep both.
Live-verified all three in the browser: the divider renders identically
styled to the zero baseline in a zoomed screenshot; "00:00" sits
centered under its column header; the periods table shows continuous
rows with no dividing lines. No console errors, no data mutated.

**Hour labels changed to white for contrast** (2026-09-09) - the
minor/major hour labels at the bottom of `ProgramDiagram` used `var(
--cui-secondary-color, #aaa)`, a muted gray that reads poorly against
the diagram's own fixed black background ("часові лейбли... погано
видно через низьку контрастність"). Switched both to plain `#fff` -
this diagram's background is always black regardless of theme (unlike
most of this app's own text, which needs a theme-aware CSS variable),
so a hardcoded white is the right, permanent choice here, matching the
curve line's own plain `#fff` stroke already used a few lines away.
Live-verified via a zoomed screenshot - labels are now crisp and
legible. No console errors, no data mutated.

**Compacted the Name/Curve/Step/Description form above the diagram
into a 2x2 layout** (2026-09-09) - "форма над діаграмою... в два блоки
поруч і в два рядки. Щоби висота блоків однакова була": left column
stacks `Name` (row 1) over the `Power Curve`/`Step` selector pair
(row 2, unchanged from before); right column is the `Description`
textarea, now spanning the SAME total height as the stacked left
column instead of a fixed 2-row textarea below both. Pure CSS
equal-height-columns technique, no JS measurement: the outer `d-flex`
row's default `align-items: stretch` already makes every direct flex
child match the row's own cross-axis size (determined by its tallest
child, i.e. the left column's own intrinsic height), so the textarea
only needs `style={{ height: '100%', resize: 'none' }}` to fill that
same height exactly. `resize: 'none'` keeps the user from dragging it
taller than its own column, which would break the visual symmetry the
whole point of this layout. Dropped the standalone "Step:" text label
in the process - the selector's own selected value ("15 min" etc.) is
already self-explanatory without a prefix, same as the Power Curve
selector never had a "Curve:" label either, and dropping it saves
horizontal space toward the compactness goal. Live-verified in the
browser: Name/selector column and Description column render at
visibly identical heights in a zoomed screenshot; typed into the
textarea to confirm it still accepts input and doesn't grow past its
own column's height. Cancelled the test edit, confirmed via a fresh
`/light-programs` fetch that nothing persisted. No console errors.

**Period start-time input: 24h text field, hold-to-repeat +/-, live
hover-highlight recalculation** (2026-09-10) - three fixes to editable
period rows in `AquariumLightControlProgramsTab.jsx`:
1. Replaced the native `<input type="time">` for a period's Start time
   with a plain validated text input (`PeriodStartInput`, new
   component). The native picker's displayed format (12h AM/PM vs 24h)
   follows the BROWSER's own UI locale, not the page's or even the
   element's own `lang` attribute - confirmed live that `lang="uk-UA"`
   had no effect. Since there's no portable way to force a native time
   picker's format regardless of locale, this field now guarantees the
   exact `HH:MM` display everywhere: local edit-buffer state while
   typing, committed on blur/Enter via a `/^([01]\d|2[0-3]):([0-5]\d)$/`
   regex (invalid text reverts to the live value), same
   editable-mode-with-commit pattern as core's `NumericStepper.jsx`.
2. Added press-and-hold auto-repeat to the `-`/`+` step buttons, exact
   convention as core's own `NumericStepper.jsx`: a quick click steps
   once; holding past `HOLD_DELAY_MS` (1000ms) starts auto-repeating
   every `REPEAT_INTERVAL_MS` (50ms) until released
   (`pointerup`/`pointerleave`, plus window-level `pointerup`/
   `pointercancel` listeners for drags that release off-element). A
   `runningMinuteRef` accumulator is required (not optional) because the
   `setInterval` callback is created once per hold and closes over
   whatever `minute` was at that instant - each tick reads/writes the
   ref so repeated steps accumulate correctly instead of recomputing
   "one step past the original value" every tick. A `didAutoRepeatRef`
   flag suppresses the trailing native `click` that follows `pointerup`
   after an auto-repeat run, so it doesn't double-step.
3. Fixed: editing a period's time via these buttons while hovering its
   row didn't recalculate the diagram's yellow highlight
   ("відмічений жовтим... не перераховується автоматично"). Root cause:
   `hoveredPeriod` state stored a `{id, start, end}` SNAPSHOT taken at
   `onMouseEnter` time; editing afterward (without the mouse leaving the
   row, so `onMouseEnter` never refired) left the highlight showing the
   old boundaries. Fixed by storing `{id, index}` instead and having
   `ProgramDiagram` (renamed prop `hoveredPeriod` -> `hoveredIndex`)
   derive `periods[hoveredIndex]` fresh every render, always in sync
   with the current draft `periods` array regardless of what triggered
   the change - same "store identity, derive value" fix pattern as
   other stale-snapshot bugs in this file.
`PeriodStartInput` is its own top-level component (not inline JSX in
`renderPeriodRow`) because `renderPeriodRow` is a plain closure called
per-row inside `.map()`, not a component - hooks can't live directly
inside it (Rules of Hooks), same reasoning that put `hoveredPeriod`
state on the top-level `AquariumLightControlProgramsTab` earlier.
Live-verified all three: zoomed screenshot confirms clean `08:45`/
`17:00`-style labels with no AM/PM anywhere; sampled `input.value`
every 200ms through a simulated 2-second hold confirmed progressive
auto-repeat climbing until it correctly plateaued at a neighbor-period
clamp; dispatched a real `mouseover` on a period row then clicked its
`-` button and confirmed the SVG's warning-colored `<rect>` moved
(`x` 356.25 -> 350) in the same render as the input's value change
(14:15 -> 14:00). Cancelled the test edit, confirmed via a fresh
`/light-programs` fetch that the "Default" program's periods still
match the seeded baseline exactly. No console errors after a full
reload.

**Fixed invalid inline style on the fixed `00:00` label** (2026-09-10)
- the span's `style` prop had `border: var(--cui-border-width) solid
var(--cui-border-color);` written as a bare (unquoted, semicolon-
terminated) CSS string inside a JS object literal - invalid syntax
that would throw at parse time (`var` is a JS keyword, not a call
result). Replaced with Bootstrap/CoreUI utility classes already used
elsewhere in this file (`border-bottom-0` on `<CTableDataCell>`, same
convention): `border` for the 1px `var(--cui-border-color)` outline,
`rounded-1` for the exact 4px radius (CoreUI's `--cui-border-radius-
sm`), keeping only `padding: 2` as an inline style since Bootstrap has
no 2px spacing utility. Live-verified via a zoomed screenshot - the
label now shows a subtle bordered, rounded box matching the adjacent
time inputs' own visual weight. No console errors, no data mutated
(display-only change).

**Shrunk the diagram's gradient band another 20%, in both
`ProgramDiagram` and its row-level `AquariumProgramPreview` thumbnail**
(2026-09-10) - "зменши верхню частину діаграми (градуйована світлова
схема) по висоті на 20%. Нижню лиши як є. І в малому рядковому Preview
теж". Both components now compute the curve's own height from what
the OLD 40/60 split used to give it (unchanged), then take only 80% of
what the old split gave the band - the diagram's/thumbnail's total
height is `bandHeight + gap + curveHeight` (or `bandHeight +
curveHeight` for the gap-less preview), so it shrinks by exactly the
band's own reduction rather than being redistributed across a fixed
total. `ProgramDiagram`: `legacyBandHeight` (64px) -> `bandHeight`
51.2px, `curveHeight` stays 96px, total `height` 180px -> 167.2px.
`AquariumProgramPreview`: `legacyBandHeight` (12px) -> `bandHeight`
9.6px, `curveHeight` stays 18px, total `height` 30px -> 27.6px.
Live-verified via `viewBox`/`<rect>` inspection in both: the big
diagram's gradient `<rect>` now has `height=55.2` (band 51.2 + the
existing 4px gap) and its clipped curve `<rect>` still has
`height=96`, `viewBox="0 0 600 167.2"`; both row-preview thumbnails
show `height=9.6`/`height=18` and `viewBox="0 0 200 27.6"`. No console
errors after a full reload, no data mutated (pure layout change).

**Power Curves' `CurveViewer`/`EqualizerEditor` restyled to match
Programs' own `ProgramDiagram`** (2026-09-10) - "Я бачу різницю стилів
діаграм в Programs і Power Curves. Programs більш юзабельний. Давай
приведемо Power Curves до стилів в Programs": both chart modes in
`AquariumLightControlPowerCurvesTab.jsx` switched from theme-variable
colors (which read fine against the old `var(--cui-tertiary-bg)`
panel but not against a fixed black one) to `ProgramDiagram`'s own
hardcoded palette:
1. Chart background: `var(--cui-tertiary-bg)` -> `#000`, on both the
   `CurveViewer` `<svg>` and the `EqualizerEditor` wrapping `<div>`.
2. Grid lines stay theme-linked (`var(--cui-border-color)`, unchanged -
   this variable already reads fine against black in both themes), but
   hour-axis labels switched from `var(--cui-secondary-color)` (can go
   near-invisible on black in light mode) to hardcoded `#aaa`, in both
   components - same fix `ProgramDiagram` already got 2026-09-09.
3. `CurveViewer`'s curve line: `var(--cui-primary)` (theme blue) ->
   `#fff` with `strokeOpacity={0.85}`, matching `ProgramDiagram`'s own
   curve exactly (`strokeWidth` was already `2` in both).
4. `CurveViewer`'s under-curve fill: `var(--cui-primary)` at
   `fillOpacity={0.12}` -> `#fff` at `fillOpacity={0.15}` - "блакитна
   заливка під кривою... потрібна монохромна прозора".
5. `EqualizerEditor`'s draggable bars ("бігунки"): `var(--cui-primary)`
   -> `#fff`, `fillOpacity` `0.55` normal / `0.9` while the bar being
   dragged (previously `0.75`/`1` - both branches used the SAME color,
   only opacity distinguished the active bar, unchanged behavior, just
   monochrome now) - "в редакторі бігунки повинні бути теж монохромні
   світлі".
Deliberately left untouched: `AquariumPowerCurvePreview.jsx` (the row-
level thumbnail) - the request named only "редактор і в'ювер"
(Editor/Viewer), not the small preview, unlike the analogous Programs-
side request 2026-09-10 which explicitly said "і в малому рядковому
Preview теж"; this thumbnail still uses the theme-blue palette on its
own light `var(--cui-tertiary-bg)` background, matching every other
row-level preview in this tab (curves list, templates list).
Live-verified in the browser: Viewer mode shows a black canvas, grey
grid/labels, and a bold white curve with a faint white fill under it;
Editor mode shows the same black canvas with translucent white bars,
confirmed via DOM inspection (`fill="#fff"`, `fill-opacity="0.55"`
idle / `"0.9"` while dragging). No console errors after a full reload;
no data mutated (Editor mode was never saved, only toggled).

**Row-level Power Curve preview restyled to match; monochrome fill
added under Programs' own curve; top-of-scale clipping fixed
everywhere** (2026-09-10) - three follow-ups to the round above:
1. `AquariumPowerCurvePreview.jsx` (the Power Curves table's own row
   thumbnail) restyled the same way `CurveViewer` was - "ці стилі також
   використати в стрічковому малому в'ювері": background `var(--cui-
   tertiary-bg)` -> `#000`, stroke/fill `var(--cui-primary)` -> `#fff`
   (`strokeOpacity={0.85}` added; fill's `fillOpacity={0.15}` was
   already the same value, unchanged). No gridlines/labels to touch -
   this thumbnail never had any (deliberately minimal, per its own doc
   comment). Left `AquariumProgramPreview.jsx` alone here - it already
   got this treatment in the "Shrunk the diagram's gradient band"
   round above.
2. `ProgramDiagram` (Programs tab) gained the same monochrome
   transparent under-curve fill Power Curves' `CurveViewer` has -
   "заливку... потрібно додати також до діаграми в Programs": a new
   `fillPath` built from the curve's own already-computed
   `curveCoords` (same continuous-polygon-to-baseline technique as
   `CurveViewer`'s `fillPath`, no zero-gap logic of its own needed),
   rendered as `<path d={fillPath} fill="#fff" fillOpacity={0.15}
   stroke="none" />` inside the same clipped `<g>` as the stroke path,
   drawn first so the stroke sits on top of it.
3. Fixed a pre-existing clipping bug surfacing in every curve view
   (small and large) once the curve itself became bright and easy to
   scrutinize against solid black - "верхня частина кривої (100%) стала
   невидимою... знизу обрив - так має бути, зверху хотілося би
   бачити": every curve's clip-path rect had its TOP edge sitting
   exactly at the pixel row for `maxPower` (`curveTop` in `ProgramDiagram`/
   `AquariumProgramPreview`, `y=0` in `CurveViewer`/
   `AquariumPowerCurvePreview`) - a point genuinely AT the ceiling
   renders half its own stroke width ABOVE that row, which a clip rect
   starting exactly there silently cropped away, and a flat 100%
   plateau (e.g. the "Test" power curve's own blocks) showed this as a
   visible notch right at its peak. Fixed by padding each clip rect's
   top edge upward by roughly its own curve's stroke width (`2` for the
   `strokeWidth={2}` diagrams - `ProgramDiagram`/`CurveViewer` - `1`/`1`
   for the `strokeWidth={1}`/`{1.5}` thumbnails - `AquariumProgramPreview`/
   `AquariumPowerCurvePreview`), while leaving the BOTTOM edge exactly
   where it was in all four - the intentional break in the line during
   a genuine 0W stretch is a completely different, correct behavior
   (an actual gap in the data, not a rendering clip) and must stay
   untouched.
Live-verified: the Power Curves row-preview thumbnails now render
black with white curves (zoomed screenshot); the "Test" curve's own
100%-flat plateaus render as an unbroken line reaching the very top
edge in both the row thumbnail and the full-size Viewer (zoomed
screenshots of both); the "Default" program's diagram shows a faint
white fill under its curve, matching Power Curves' own look. No
console errors after a full reload; a fresh `/light-programs` and
`/power-curves` fetch confirms nothing was mutated (`Default`'s
periods match the seeded baseline exactly, `High Light`/`Test`'s own
`step_minutes` unchanged - both edits were Cancelled, never Saved).

**Reverted the top-of-scale clip padding; added the under-curve fill
to the small Program preview instead** (2026-09-10) - the previous
round's clip-padding fix caused two NEW problems, reported back
immediately: "артефакти на початку кривої програми test (перші 20% на
значенні 100%)" in the big `ProgramDiagram` (the padded clip now
exposed a pre-existing quadratic-bezier overshoot right where the
"test" program's curve has a flat 100% plateau at the very start of
the day - the smoothing technique can overshoot past the true value
when swinging from the wrapped last-of-day phantom point into a flat
plateau, and the tight clip had been silently hiding that glitch as a
harmless side effect all along); and "в інших пров'ю я не бачу зверху
лінії все одно" for `CurveViewer`/`AquariumPowerCurvePreview` - their
clip padding extended to NEGATIVE y, which the `<svg>` element's own
default viewport clipping (to its declared `viewBox`, unrelated to our
custom `clipPath`) still cuts off at y=0 regardless, so that half of
the fix silently did nothing. Per the user's own explicit fallback
("якщо ця задача вимагає танців з бубном - просто відкоти") - since a
real fix would mean either reworking the smoothing math to never
overshoot maxPower, or reserving actual vertical layout space above
the ceiling (both real, non-trivial changes) - reverted all four clip
rects (`ProgramDiagram`, `CurveViewer`, `AquariumProgramPreview`,
`AquariumPowerCurvePreview`) back to their exact pre-fix values (`y`/
`height` with no padding). Separately, and unrelated to the revert,
added the monochrome transparent under-curve fill to
`AquariumProgramPreview.jsx` (the Programs tab's own row-level
thumbnail) per this round's own item 1 ("додай заливку під кривою в
малому прев'ю програми") - same continuous-polygon-to-baseline
`fillPath` technique as `ProgramDiagram`'s and `CurveViewer`'s own,
built from the thumbnail's already-computed `coords`. Live-verified:
the "test" program's own big diagram no longer shows any artifact at
its 0:00-04:00 100%-plateau (zoomed screenshot, clean flat top); the
Programs row-preview thumbnails now show a visible fill under their
curves. No console errors after a full reload; nothing was edited or
saved this round (view-only + Cancel), so no API mutation check was
needed beyond confirming the "test" program's periods still reflect
live data untouched.

**Root-caused and fixed the actual "fill disappears" bug: clamp
`y(power)` to `maxPower` in every curve chart** (2026-09-10) - "Power
Curves -> темплейт Test. На кроці 30хв зникає заливка під кривою."
Root cause, confirmed via direct DOM inspection of the rendered `d`
path attribute (parsed out every coordinate, found `minY: -16.545...`
where the plot's own valid range is `[0, plotHeight]`): the "Test"
power curve's own stored points include a `120W` value, but the
process's current `mainChannels` config sums to only `110W` of enabled
capacity (`Plant 2` is disabled) - a real, live drift between an
older saved curve and the system's present channel config, not a
rendering bug in the styling rounds above. `y(power) = plotHeight -
(power / maxPower) * plotHeight` was never clamping `power` to
`maxPower`, so `power > maxPower` produced a negative `y` - a fill-
polygon vertex above the plot's own top edge, which can make the
enclosed area's net winding cancel to zero under SVG's default
nonzero fill rule for exactly the affected stretch, even though the
STROKE (unaffected by winding) kept rendering fine - matching the
report exactly ("зникає заливка", not the line). `EqualizerEditor` in
the very same file already had this exact clamp
(`Math.min(power, maxPower)`) - the bug was that `CurveViewer`'s own
`y` never got it, and the same unclamped pattern had been copied into
`ProgramDiagram`, `AquariumProgramPreview`, and
`AquariumPowerCurvePreview`. Fixed by adding the identical
`Math.min(power, maxPower)` clamp to all three, matching
`EqualizerEditor`'s own established convention rather than introducing
a new one. Live-verified: re-parsed the "Test" curve's fill path `d`
after the fix - `minY` is now exactly `0` (`maxY` still `182`,
unchanged); zoomed screenshots confirm the fill now covers the entire
area under the curve in both the full Viewer and the row-level
thumbnail; the "test" Program's own row preview (same underlying
120W-over-110W-ceiling data) is fixed identically. No console errors
after a full reload; nothing was edited or saved.

**Actually fixed the "fill disappears" artifact by removing the
redundant zero-length path segments that triggered it, in all four
curve components** (2026-09-10) - "Бачив темплейт Test в Programs все
одно заливку показувати не хоче, навіть коли масштаб змінюю. Ми
можемо взагалі тут щось зробити, чи це суто залежить від бровзера?"
Confirmed via `document.elementsFromPoint()` at the exact "missing"
pixel that the fill `<path fill="#fff">` genuinely sits there
geometrically - the browser was just failing to paint a sliver of an
otherwise-valid region, at certain zoom/scale factors, specifically on
curves with long runs of consecutive 0W points (like "Test"'s own
multi-hour off periods). Root cause: `dayAnchors` gives every 0W POINT
its own start/end anchor pair, so N consecutive 0W points produce N-1
EXACT duplicate anchors at the shared boundaries between them - each
duplicate becomes a zero-length `Q x,y x,y` curve command in the fill
path (verified by parsing the live path's `d` attribute: 0 real
`degenerateCount` after the fix, versus several before). Chrome's SVG
rasterizer apparently mishandles paths built from many of these no-op
segments at non-integer scale factors, silently dropping paint for a
region despite it being geometrically inside the fill. Fixed by
collapsing consecutive anchors with identical `{minute, py}` into one
right after building each component's own wrapped anchor list
(`wrappedAnchors.filter((a, i) => i === 0 || a.minute !== ... || a.py
!== ...)`) - a real, generally-good simplification (a bezier path
should never contain a literal no-op segment) rather than a scale-
dependent workaround, applied identically to `ProgramDiagram`,
`AquariumProgramPreview`, `CurveViewer`, and
`AquariumPowerCurvePreview` since all four share the exact same
anchor-building technique and were equally exposed. Live-verified: the
"test" program's own diagram (Programs) now shows every 100% plateau
fully filled, zoomed screenshot confirms no gaps anywhere along
0:00-24:00; re-parsed the path's `d` attribute and counted zero
`degenerateCount` (down from several); Power Curves' own "Test" curve
at 30-min step (the originally reported repro) shows the same full
fill, verified both via screenshot and by re-checking that no
degenerate segments remain. No console errors after a full reload;
nothing was edited or saved.

**Color experiment: curve line white -> red everywhere, Programs'
period-divider lines red -> blue** (2026-09-10) - "Змінюємо всюди
колір білої жирної кривої потужності на червоний (на всіх пров'ю).
На діаграмі Programs замінюємо червоні розділові смуги між періодами
на сині." Straight color swaps, hardcoded (not theme variables) same
as the rest of these fixed-black diagrams: the curve's own `stroke`
changed from `#fff` to plain `red` in all four places that draw it -
`ProgramDiagram`, `CurveViewer`, `AquariumProgramPreview`,
`AquariumPowerCurvePreview` - leaving the under-curve fill, grid, and
labels untouched (only the line itself was in scope). `ProgramDiagram`'s
period-boundary vertical lines switched from `var(--cui-danger, red)`
to `var(--cui-info, blue)`; the zoom-invariant width variable backing
them was renamed `redLineStrokeWidth` -> `periodLineStrokeWidth` since
it no longer matches its own name, and the file's own historical
overview comment (which described these lines as red, written
2026-09-07 before this round existed) got a short addendum noting the
swap rather than being silently left stale. `EqualizerEditor`'s own
monochrome-white bars (a separate control, not "the curve") and the
grid/label colors were deliberately left alone - out of scope for this
request. Live-verified across every surface: Programs' row previews
and its "test" program's own big diagram (red curve, blue period
lines); Power Curves' row previews and its "Test" curve's own Viewer
(red curve). No console errors after a full reload; nothing was
edited or saved.

**Added a 1min step to Power Curves** (2026-09-10) - "Додай до кроків
Power Curves крок 1хв. Не забудь за адаптацію кроків часової сітки."
`STEP_OPTIONS` gained `1` at the front (`[1, 5, 10, 15, 20, 30, 60]`);
`generateGrid`/`resampleToGrid` already worked generically for any
step dividing 1440 evenly, so no changes needed there. Checked
`EqualizerEditor`'s own adaptive axis-label logic
(`labelIntervalMinutes`, AGENTS_TO_DO.md 2026-09-04) against the new
step specifically because it was called out - it already generalizes
correctly with zero code changes: `15` (the finest candidate in its
own list) is still the first one that clears `minLabelSpacing` at
step 1 (15 bars x 21px = 315px, well past the 40px floor), so a 1min
curve gets one label every 15 minutes rather than one per bar, same
as it already did for the previous finest step (5min). Updated three
comments that quoted the OLD documented maximum (`24*60/5=288`
segments) to note the new one (`24*60/1=1440`) without altering the
original quoted user request they were built around. Live-verified:
switched "Default" (a 15min/96-point curve) to 1min live - Viewer
renders a clean staircase (each old 15min segment holding flat across
its new sixteen 1min sub-segments, exactly matching `resampleToGrid`'s
own step-function resampling), gridlines/labels unaffected; Editor
mode renders all 1440 bars, scrolls smoothly, and labels every 15
minutes with no overlap, confirmed by scrolling to the 08:00-09:00
region and reading the axis. Cancelled the test edit, confirmed via a
fresh `/power-curves` fetch that "Default" still has `step_minutes:
15` and 96 points. No console errors after a full reload.

**Replaced Program diagram's continuous Ctrl+Scroll zoom with a
discrete zoom selector, and rewrote its sizing to be distortion-free
at every zoom level** (2026-09-10) - "У нас погано зумиться діаграма
Program. Вона розтягується разом з текстами і товщиною вертикальних
ліній... може додати селектор масштабу (біля селектора кроку)... Так,
реалізуй." Root cause of the distortion: the old `ProgramDiagram`
rendered its SVG viewBox at a FIXED abstract width (`600`) then
stretched it to a variable CSS pixel width via `width={svgWidthPx}` +
`preserveAspectRatio="none"`, while `svgHeightPx` stayed pinned to
`containerWidth` (not `svgWidthPx`) - so the X scale grew with zoom but
the Y scale never did, and every stroke width/font size specified in
that abstract coordinate space distorted unevenly as zoom increased
(only the period-boundary lines had a manual per-element correction,
via `redLineStrokeWidth`/`xScale`, both now removed).
Rewrote the sizing model entirely, matching
`AquariumLightControlPowerCurvesTab.jsx`'s own `EqualizerEditor`
convention: `width` (viewBox width) now literally EQUALS
`containerWidth * zoom` (same formula, no longer decoupled from the
rendered CSS size) - 1 viewBox unit is always exactly 1 real pixel on
the X axis. All the Y-axis quantities (`axisHeight`, `bandGap`,
`curveHeight`, `bandHeight`, `curveTop`, `plotHeight`, `height`) are
computed from the SAME abstract "design unit" formulas as before
(renamed with an `Units` suffix internally) then multiplied ONCE by
`pxPerUnit = containerWidth / 600` - a container-density factor that's
completely independent of `zoom`, so the diagram's own height, stroke
widths (`strokeWidth={1}`/`{2}` -> `{pxPerUnit}`/`{2 * pxPerUnit}`),
and `fontSize={9}` -> `{9 * pxPerUnit}` stay pixel-identical at every
zoom level - only the WIDTH (and therefore how much of the day's
timeline fits per pixel) changes with zoom, never anything else.
`preserveAspectRatio="none"` was dropped (no longer meaningful - both
axes already match their own CSS size exactly, always).
Also removed: the whole cursor-anchored continuous-zoom mechanism
(`zoomAnchorRef`, the `useLayoutEffect` re-centering scroll position,
the `Math.exp(-e.deltaY * 0.0015)` zoom-speed curve, `DIAGRAM_MAX_ZOOM`)
- replaced by a plain `<CFormSelect>` next to the existing period-
editing-granularity Step selector (same "d-flex gap-2" row, same
`size="sm"`/`style={{width:'auto'}}` styling), backed by a new
`ZOOM_OPTIONS = [1, 2, 4, 8, 16]` constant (`1` labeled "Fit", others
"Nx"). `zoom` lives in the per-row `drafts[id]` object next to
`stepMinutes` - the same established "UI-only field stripped before
save" pattern already used for that field (`emptyDraft`/`draftFromRow`
default it to `1`, `save()`'s destructure excludes it alongside
`stepMinutes`) - not local state inside `ProgramDiagram` itself, since
the selector needed to live in the PARENT's own JSX (next to Step) but
`renderEditor` is a plain function called per-row, not a component, so
it can't hold hooks (the same Rules-of-Hooks reasoning behind this
file's own `PeriodStartInput`/lifted `hoveredPeriod` state). The wheel
handler keeps its "plain scroll pans horizontally" convenience but no
longer intercepts Ctrl/Cmd+Scroll at all, letting the browser's own
native page-zoom work over the diagram again now that this component
no longer needs that gesture for itself.
Also implemented "Адаптація кількості часових лейблів до масштабу":
the major (quarter-day, 0/6/12/18/24) gridlines still always show, but
the minor ticks now use the same tightest-legible-interval search
`EqualizerEditor`'s own `labelIntervalMinutes` already uses (candidates
`[15, 30, 60, 120]`, scaled by `pxPerUnit` so the legibility floor
tracks container density) instead of a fixed 2-hour spacing - at
`zoom === 1` this reproduces the exact same 120min interval the
diagram always had (verified algebraically: `(120/1440)*width` at
zoom 1 equals `50*pxPerUnit` exactly, since both derive from the same
`containerWidth`), then tightens to 60/30/15min as zoom increases.
Labels switched from ad-hoc `{h}:00` string interpolation (which only
ever worked for whole-hour ticks) to the file's own existing
`minuteToHHMM` helper, with a `formatAxisLabel` wrapper so the
diagram's own right edge reads "24:00" rather than `minuteToHHMM`'s
own midnight-wraparound "00:00".
Live-verified extensively: at "Fit" (default), diagram fills the
block exactly as before, no scroll, 2h labels - confirmed pixel-exact
via `elementsFromPoint`-style DOM reads (`viewBox`/`width` both equal
measured `containerWidth`); switched to "4x" - confirmed `height`
attribute UNCHANGED from the Fit case (336.07 both times), `width`
scaled exactly 4x, `strokeWidth`/`fontSize` values all equal
`pxPerUnit`-scaled constants (not zoom-scaled), label interval
adapted to 30min with the exact predicted count (49 labels); at "16x",
confirmed labels reach the finest 15min tier, width scaled 16x,
diagram scrolls smoothly, curve/gradient/period-line render cleanly
with no visible distortion when scrolled to an arbitrary region
(08:00-09:00); re-tested the yellow hover-highlight rect after the
rewrite - `x`/`width`/`height` all matched the expected `pxPerUnit`-
scaled values exactly. No console errors after a full reload; nothing
was edited or saved (all zoom-level changes cancelled). Noted in
passing, unrelated to this change: the "test" program's own assigned
curve ("Custom Day") now holds real 1min/1440-point data instead of
its previously-empty state - not something this session touched, left
untouched pending the user's own investigation.

**Added a Smooth/Raw selector before Step, controlling both the band's
own color computation and the red curve line's rendering**
(2026-09-10) - "Чи можемо ми в цій формі перед селектором кроку
додати ще один селектор згладжувати/не згладжувати. Має
використовуватися при побудові робочої таблиці похвилинних
поканальних рівнів потужності і для візуалізації червоної лінії в
програмі (згладжена/не згладжена)." Scoped to `ProgramDiagram` only
(the Programs tab's own big diagram) - not `AquariumProgramPreview`'s
row-level thumbnail, since the request was framed around "цій формі"
(this form, i.e. the Name/Curve/Smooth/Step/Zoom row that only exists
in the expanded editor) and not the row preview; also not Power
Curves' own `CurveViewer`, same reasoning.
"Smooth" (the new default, matching current/prior behavior exactly)
keeps the existing quadratic-bezier-through-midpoints curve and the
existing SVG `<linearGradient>` band untouched. "Raw" is new:
1. The curve line and its under-fill switch to a literal staircase
   through the curve's own step-function data (`rawStrokePath`/
   `rawFillPath`, computed alongside the existing smoothed
   `strokePath`/`fillPath` and selected via `displayStrokePath`/
   `displayFillPath = smooth ? ... : raw...`) - each point holds its
   own value flat across its own `[minute, minute + step)` cell, with a
   vertical riser at each cell boundary into the next point's own
   value. Same "0W is a genuine gap" rule as the smoothed stroke, but
   simpler to express: a straight line can't overshoot the way a
   bezier through a discontinuity can, so the raw fill needs no zero-
   anchor special-casing at all (`y(0)` already sits exactly on the
   baseline).
2. The color band switches from the existing gradient (`gradientStops`,
   one stop per cell center, SVG interpolates linearly between
   adjacent stops) to hard-edged blocks - one flat `<rect>` per cell,
   using the SAME per-cell color (`channelWattsAtCell`/`mixCellColor`,
   refactored into a shared `cellColors` array so both rendering paths
   read from one computation) - matching this diagram's own documented
   PRE-gradient history (see this component's own top-of-file comment:
   "an earlier round rendered one flat-filled rect per cell instead").
Deliberately NOT touched: `computeProgramMetrics` (the Plant/Total Wh
figures) - it already reads each curve point's own raw value summed
over its own cell duration, an exact, resolution-correct energy
calculation regardless of smoothing; the request named the color
table and the curve line specifically, not the Wh metrics, and a
"smoothed energy integral" would need real numerical integration of
the bezier curve for uncertain practical benefit.
Storage: `smooth` lives in `drafts[id]` next to `stepMinutes`/`zoom` -
same UI-only-field-stripped-before-save pattern (`emptyDraft`/
`draftFromRow` default it to `true`, `save()`'s destructure excludes
it). The selector is a plain two-option `<CFormSelect>` ("Smooth"/
"Raw"), same `size="sm"`/`style={{width:'auto'}}` styling as Step/
Zoom, placed between the Power Curve dropdown and Step per the
request's own "перед селектором кроку" (before the Step selector).
Live-verified: "Raw" mode shows a clean staircase curve (verified via
zoomed screenshot - crisp horizontal treads and vertical risers, fill
following the same shape) and hard-edged single-color blocks in the
band (zoomed screenshot showing sharp cell boundaries, no blending);
a genuine 0W stretch still shows no line/fill at all, matching the
smoothed version's own established behavior; switching back to
"Smooth" reverts cleanly to the original gradient/bezier look. No
console errors after a full reload; nothing was edited or saved
(fresh `/light-programs` fetch confirms "Default"'s periods still
match the seeded baseline).

**Fixed Raw mode's staircase stroke missing its own rising/falling
edges at the start and end of a lit period** (2026-09-10) - "Немає
бокових вертикальних ліній на початку і кінці освітленого періоду.
Тих, які до нуля дотикаються. Всередині я їх бачу." Root cause:
`rawStrokePath`'s own run-tracking used a bare `M startX,py` to begin
a new lit run - that MOVES the pen without drawing anything, so the
riser from the 0W baseline up to the run's own first value never
rendered, and symmetrically the run just stopped with no closing
segment back down to baseline when it ended (either hitting a 0W cell
or the end of the day). The INTERNAL risers between two consecutive
non-zero cells rendered fine already, since those use an explicit `L`
- only the two edges actually touching 0W were invisible, exactly
matching the report. The fill never had this bug - it already routes
every 0W cell through `y(0)` (the baseline) unconditionally, so its
own edge at a transition was already a plain vertical line. Fixed by
replacing the opening `M` with `M startX,${plotHeight} L
startX,${py}` (explicit riser from baseline) and adding a matching
closing `L startX,${plotHeight}` when a run ends (on hitting a 0W
cell, or after the loop if the day itself ends mid-run). Live-
verified via zoomed screenshots of all three lit humps in "Default"'s
own Raw-mode diagram - every rising and falling edge now shows a
clean vertical line touching the zero baseline, matching the internal
risers' own look exactly. No console errors after a full reload;
nothing was edited or saved.

**Added rounded corners to the three row-level template previews and
the Light Profile channel sliders** (2026-09-10) - "Додай радіуси до:
1. Три малі стрічкові прев'ю в таблицях темплейтів 2. Регулятори
потужності каналу в Light Profile формі." Four elements, four small
edits, same `4px`-ish radius convention as the earlier "00:00" label
fix (`rounded-1`/`--cui-border-radius-sm`):
1. `AquariumLightProfilePreview.jsx` - `borderRadius: 4` +
   `overflow: 'hidden'` on the outer bordered `<div>`, so the inner
   solid-color fill div clips to the rounded shape instead of poking
   square corners out past it.
2. `AquariumPowerCurvePreview.jsx` - same `borderRadius: 4` +
   `overflow: 'hidden'` added to the existing bordered `<svg>`'s own
   style object.
3. `AquariumProgramPreview.jsx` - same on both the "no curve" fallback
   `<div>` and the main `<svg>` (this one has no border, unlike the
   other two - left that as-is, only added the radius/clip).
4. `AquariumLightControlTemplatesTab.jsx`'s own `channelRangeStyle`
   (the per-channel regulator sliders' "left-of-thumb fill" gradient
   helper) - added `borderRadius: '1rem'` to the same style object the
   linear-gradient background already lives on. Bootstrap's own
   `.form-range` apparently doesn't carry through its usual track
   radius when the fill comes from a custom inline `background`
   (confirmed live - the sliders rendered with hard square corners
   before this change), so the radius needs to be set explicitly
   alongside the gradient, on the same object, for the visible colored
   bar to actually clip to a pill shape.
Live-verified all four: zoomed screenshots of the three preview tables
(Light Profiles/Power Curves/Programs) all show softly rounded corners
where they were hard squares before; the channel sliders in an
expanded Light Profile row (`Blue Sky`) show a clean pill-shaped fill
end-to-end, confirmed by direct before/after comparison of the same
zoomed region. No console errors after a full reload; nothing was
edited or saved (fresh `/light-templates` fetch confirms `Blue Sky`'s
own `base_power_watts` is still `50`, matching its own row display,
Cancel discarded the test drag).

**Unified the axis-label font size between Programs' `ProgramDiagram`
and Power Curves' `CurveViewer`** (2026-09-10) - "Часові лейбли (під
нульовою горизонтальною лінією) на великих прев'ю: на діаграмі
programs зависокі, на prevew Power Curve занизькі. Зроби їх
однаковими по висоті на обох графіках з гармонічною висотою." Root
cause of the mismatch: `ProgramDiagram`'s own labels used `fontSize={9
* pxPerUnit}` (from the 2026-09-10 zoom-selector rewrite, deliberately
scaling every stroke width/font with the container's own density so
nothing distorts across zoom levels) - at a typical wide container
(`pxPerUnit` around 2), that renders at ~18px, visibly larger than
intended. `CurveViewer`, meanwhile, was never touched by that rewrite
and still used a bare `fontSize={9}` in a viewBox whose own height
maps 1:1 to its fixed `CHART_TOTAL_HEIGHT` CSS height (`plotHeight +
axisHeight` there always equals `196` exactly) - so its label renders
at a literal, container-width-independent 9px, on the small side.
Fixed by making BOTH diagrams use the exact same fixed literal
`fontSize={10}` (also fixing the label's own Y-offset in
`ProgramDiagram` from `plotHeight + 11 * pxPerUnit` back to a plain
`plotHeight + 11`, matching `CurveViewer`'s own convention exactly, so
the label sits the same visual distance below the line in both too) -
deliberately NOT scaled by `pxPerUnit` in `ProgramDiagram`, unlike its
own grid-line stroke widths and curve stroke width (left untouched -
this round's report was specifically about label height, not stroke
weight). Live-verified via direct DOM measurement in both diagrams
after expanding a row in each: both report `font-size="10"` on their
own axis-label `<text>` elements, and `getBoundingClientRect().height`
comes back effectively identical (~12px in both, the sub-pixel
difference between `11.97` and `12` being ordinary sub-pixel text-
metrics noise, not a real font-size difference) - confirmed the two
diagrams' own labels are now visually harmonious regardless of
context. No console errors after a full reload; nothing was edited or
saved (fresh `/light-programs` and `/power-curves` fetches confirm
"Default"'s own periods and step_minutes are both unchanged from
their seeded baseline).

**Fixed the leftover big black padding at the very bottom of
`ProgramDiagram`, by making the rendered axis-strip height a fixed
literal too** (2026-09-10) - "В діаграмі Program в самому низу з'явився
великий чорний паддінг під лейблами... Чи могли би ми ці лейбли і
розмір лейблів (стиль) зробити однаковим візуально на обох
діаграмах?" A direct follow-on bug from the label-font-size unification
above: the label itself became a fixed-size literal, but the diagram's
own TOTAL height still reserved `axisHeightUnits * pxPerUnit` pixels
below `plotHeight` for the axis strip (`axisHeightUnits = 16`, so
~32px at a typical `pxPerUnit` of 2) - since the label only needs
about 11-14px of that (`plotHeight + 11` down to the font's own
baseline/descender), the remaining ~18-20px was pure unused black
space at the very bottom edge. `axisHeightUnits` itself is NOT the
rendered strip size - it only ever fed the abstract band/curve height-
split proportion math (`legacyPlotHeightUnits = 180 - axisHeightUnits`),
a design ratio wholly unrelated to how many actual pixels the
(now-fixed-size) label needs at render time. Fixed by keeping
`axisHeightUnits` exactly as-is for that proportion math, but replacing
the RENDERED `axisHeight` with a plain fixed literal `14` (dropping the
`* pxPerUnit` multiplication and the intermediate `heightUnits`
variable entirely) - the exact same literal `CurveViewer`'s own
`axisHeight` already uses, so the two diagrams' own reserved label
strips are now pixel-for-pixel identical, not just visually similar.
Live-verified via direct DOM reads on both diagrams after expanding a
row in each: `ProgramDiagram` reports `viewBoxHeight: 317.912,
textY: 314.912` (a `3px` gap below the label to the SVG's own bottom
edge); `CurveViewer` reports `viewBoxHeight: 196, textY: 193` (also
exactly `3px`) - both diagrams' own bottom margins match exactly,
alongside the already-unified `fontSize: 10` on both. Zoomed
screenshot of `ProgramDiagram`'s own bottom edge confirms the
excess black gap is gone. No console errors after a full reload;
nothing was edited or saved (fresh `/light-programs` and
`/power-curves` fetches confirm "Default"'s own periods and
step_minutes are unchanged).

**Converted `CurveViewer` to real-pixel width, fixing its axis-label
digit width to match `ProgramDiagram`/`EqualizerEditor`** (2026-09-10) -
"Висота рівна. Супер. Може ще ширину лейблів (цифр вирівняємо)? В Power
Curves Preview було би добре звузити. Бо в Power Curves Editor і
Programs Preview цифри вужчі. Висота - OK." With label HEIGHT now
unified (previous round), the one remaining mismatch was digit WIDTH:
`CurveViewer` still used its original `width="100%"` (CSS-responsive)
combined with a FIXED `viewBox` width of `600` and
`preserveAspectRatio="none"` - a technique that decouples the X and Y
scale factors on purpose (X stretches to fill the row responsively,
Y stays locked to `CHART_TOTAL_HEIGHT`), but as a side effect stretches
every `<text>` glyph's WIDTH by whatever that X/Y scale ratio happens
to be at the container's current width (their height stays correct,
since Y-scale was always 1) - the exact same class of distortion bug
already diagnosed and fixed for `ProgramDiagram` earlier in this
project's history (`AGENTS_TO_DO.md` 2026-09-09/10 zoom-selector
rewrite), just never applied to `CurveViewer` since it was out of scope
for that earlier request. Fixed by applying the identical
real-pixel-width pattern `ProgramDiagram` and `EqualizerEditor` already
use: added a `containerRef`/`width` state pair plus a `ResizeObserver`
effect at the top of `CurveViewer` (mirroring `ProgramDiagram`'s own
block, minus the `* zoom` term since `CurveViewer` has no zoom
selector), wrapped the returned `<svg>` in a `<div ref={containerRef}
style={{ width: '100%' }}>`, changed `const width = 600` to the
measured `width` state, changed the SVG's own `width="100%"` to the
literal `width={width}` (now equal to the viewBox width by
construction), and removed `preserveAspectRatio="none"` entirely (no
longer meaningful once both axes are already 1:1). Also fixed a stale
comment left over from the earlier red/blue color-swap round that
still said "White, bold" next to the now-red curve stroke. Live-
verified via direct DOM measurement after expanding a row: before the
fix, `CurveViewer`'s own `"2:00"` label measured `39px` wide at a
`1206px`-wide container (viewBox still `600` - the stretch factor);
after the fix, the same label measures `19.7px` wide with
`width`/`viewBox` both reporting `1206` and no `preserveAspectRatio`
attribute at all. Cross-checked per-character width against
`ProgramDiagram`'s own `"02:00"` label in the same session
(`25.35px / 5 chars = 5.07px/char` there vs. `19.74px / 4 chars =
4.94px/char` in `CurveViewer` - the small residual difference is
ordinary glyph-width variance between different digits, not a scale
mismatch) - confirms both diagrams now render text at the same true,
undistorted proportions. No console errors after a full reload;
nothing was edited or saved (only expanded rows and switched
Viewer/Editor toggles, no Save clicked).

**Fixed `CurveViewer` flashing at the wrong width on every Editor->Viewer
switch** (2026-09-10) - "Переключення Viewer->Editor відбувається плавно
і гарно. Переключення Editor->Viewer відбувається з блиманнями
графіка... відкривається вона вузенькою, потім малюється графік, а
потім підганяється ширина до блоку." Root cause: the Viewer/Editor
toggle is a ternary (`draft.mode === 'viewer' ? <CurveViewer/> :
<EqualizerEditor/>`), so switching modes fully unmounts one component
and mounts the other fresh each time - `CurveViewer` remounting means
its `width` state resets to its `useState(900)` default every time,
and only gets corrected once `ResizeObserver`'s callback fires, which
is ALWAYS asynchronous (fires after the browser's next paint)
regardless of which React hook sets it up - so the component
genuinely painted once at the stale `900` before snapping to the
container's real width a frame later, exactly matching the reported
"opens narrow, then resizes" sequence. `EqualizerEditor` never has this
problem because its own width (`naturalWidth = points.length *
(barWidth + gap)`) is computed synchronously from props on the very
first render, with no measurement step to wait for at all - which is
also why only ONE direction of the toggle flickered. Fixed by switching
`CurveViewer`'s effect from `useEffect` to `useLayoutEffect` AND adding
an explicit synchronous `el.getBoundingClientRect().width` read as the
first thing inside it (before calling `observer.observe(el)`) - the
`ResizeObserver` itself still only handles later/ongoing resizes (e.g.
window resize), but the component's very first commit now already
carries the correct measured width, so the browser's first paint of
the newly-mounted node is already correct - no stale frame to see.
Live-verified via a `MutationObserver`+childList-insertion instrumented
before triggering an Editor->Viewer switch: the newly-inserted `<svg>`
appeared in the DOM already at `width="1206"` matching its own
`viewBox`, with no separate later mutation event correcting it (the old
buggy sequence would show two distinct timestamped events - an insert
at `900`, then a correction to `1206` a few ms after). No console
errors; nothing was edited or saved (only toggled Viewer/Editor, no
Save clicked).

**Unified `CurveViewer`'s red curve line thickness with `ProgramDiagram`'s**
(2026-09-10) - "зроби... сервону лінію товщиною 2 пікселя, як в Program
Diagram. Для уніфікації стилю." `CurveViewer`'s curve stroke was a bare
literal `strokeWidth={2}` - exactly 2 real screen pixels, since
`CurveViewer` is real-pixel-width (1 viewBox unit = 1 px). `ProgramDiagram`'s
own curve stroke, however, is `2 * pxPerUnit` where `pxPerUnit =
containerWidth / 600` - at the typical container width used in this
session (~1206px), `pxPerUnit` is ~2.01, so `ProgramDiagram`'s line
actually renders at ~4px, not the 2px its code literal suggests -
making `CurveViewer`'s line visibly thinner side-by-side. Fixed by
adding the identical `pxPerUnit = width / 600` reference-width scaling
to `CurveViewer` (same formula and `600` reference `ProgramDiagram`
uses) and changing its curve stroke to `2 * pxPerUnit`, matching
`ProgramDiagram` exactly - deliberately NOT applied to `CurveViewer`'s
gridlines or labels, which weren't part of this request and already
matched independently. Live-verified via direct DOM reads on both
diagrams' curve `<path>` elements at the same container width: both
report `stroke-width="4.02"` (`1206/600 * 2` exactly) - pixel-for-pixel
identical. No console errors; nothing was edited or saved (only
expanded rows to view both diagrams, no Save clicked).

**Started the Seasons/profile-hierarchy feature - schema groundwork
(step 1 of the plan)** (2026-09-12) - full spec Q&A is in
AGENTS_TO_DO.md (2026-09-12 entries), not duplicated here; this entry
covers only what's now live in the DB/codebase. The Light Program
Editor's three existing entities become the bottom three levels of a
6-level profile hierarchy (renamed in the UI only, DB tables untouched):
`dailyCurve` = `power_curves` ("Day Curves"), `lightProfile` =
`light_templates` ("Spectrum Profiles"), `dailyProfile` =
`light_programs` ("Day Profiles"). Three new levels sit above them,
each a REUSABLE template (not tied to one real calendar instance),
referenced by id from the level above:

- `weekly_profiles` (migrations/014) - always exactly 7 fixed slots
  (`monday`..`sunday`, array-position order, never added/removed/
  reordered), each holding one `dailyProfileId`. The UI's "swap" action
  exchanges which `dailyProfileId` sits in two ADJACENT slots - it
  never touches the `weekday` labels themselves.
- `monthly_profiles` (migrations/015) - a variable-length `periods`
  array, same start/next-start-is-end shape `light_programs.periods`
  already uses, but with a `type` field (`dailyProfile` |
  `weeklyProfile`) per period, since a period can span multiple days.
  `startDay` (1-31) is an ABSTRACT repeating-template slot number, NOT
  tied to any one real month/year - the same row can back both
  February and July, and slots past a given month's real day count
  (e.g. day 30 in February) simply never fire.
- `yearly_profiles` (migrations/016) - same periods shape, `type`
  extended to `dailyProfile` | `weeklyProfile` | `monthlyProfile`, but
  `startMonth`/`startDay` here are REAL calendar mm/dd values, not
  abstract slots - this is the one level that answers "what's active
  today", so it needs genuine dates. A `quarterlyProfile` fourth level
  was considered and dropped (2026-09-12 decision, reasoning in
  AGENTS_TO_DO.md) - a multi-month "season" is already expressible as
  consecutive `monthlyProfile`/`weeklyProfile` periods directly inside
  a yearly profile, without a dedicated level. Leap years need no
  special handling as a result - Feb 29 just falls inside whichever
  real mm/dd range it belongs to that year, ordinary date-range
  comparison, no 365-vs-366 day-count bookkeeping.

All three new tables also get `max_watts`/`plant_wh`/`total_wh`
columns (migrations/013 adds the same three, nullable, to the existing
`power_curves`/`light_templates`/`light_programs` too) - MPT is now
STORED per profile (populated by the route layer on save, not written
by these migrations), not recomputed live on every read, so a
yearly-profile's own MPT can cheaply read its children's already-
computed MPT instead of walking down to raw curve data through
potentially hundreds of day-references. Not every column is meaningful
on every table (`power_curves` has no channel/spectrum awareness of its
own, so `plant_wh` stays NULL there) - documented per-table in
migrations/013's own header comment.

Also added `plugins/aquarium-light-control/dmctw.ts` - a stub
`computeDmctw()` with its params/return shape fixed
(`activeProfileType`/`activeProfileId`/`today`/`whDay` ->
per-channel Watts), throwing "not implemented yet". Deliberately last
to implement (user's own explicit sequencing) - exists now only so
later steps (Control tab, orchestrator AUTO mode, a node's daily 00:00
maintenance step) have a stable import to build against. `whDay` is a
single global "how much light today, Wh total" dial that is NEVER
stored on any profile and never affects any profile's own MPT - it only
scales the final resolved per-channel curve at DMCTW-compute time,
preserving whatever spectrum/shape the resolved profile already has.

Live-verified: ran `docker compose run --rm migrate-extra` - all 3 new
tables created, each seeded with one `Default` row referencing
`light_programs` id 1 (the existing default Program), weekly seed's 7
slots confirmed in correct Monday->Sunday order via `jsonb_pretty`. API
container logs show no errors after the schema change (purely
additive - no existing table's own columns were removed/renamed).
Nothing in the running UI/API code reads or writes these new
tables/columns yet - this step is schema-only.

**Seasons/profile-hierarchy - step 2, tab rebrand** (2026-09-12) -
label-only rename of the three existing Aquarium Light Control tabs
(`AquariumLightControlPanel.jsx`'s own `TABS` array) to match the new
6-level profile hierarchy's own naming: "Programs" -> "Day Profiles",
"Power Curves" -> "Day Curves", "Light Profiles" -> "Spectrum
Profiles". `key` values, icons, underlying entities/routes/DB tables
(`light_programs`/`power_curves`/`light_templates`) all untouched - a
pure label change. Also reordered the array to the planned final
sequence's own relative order for these three (Day Profiles, Day
Curves, Spectrum Profiles, in that order) - Year/Month/Week Profiles
will be inserted between Control and Day Profiles once their own tabs
exist (steps 3-5). Confirmed the reorder is safe before making it:
`activeTab` state and rendering are both keyed by the `key` string, not
array index (`activeTab === 'programs' && <...ProgramsTab/>` etc.), so
`.map()` order changes only visual tab position, nothing else.

Live-verified: rebuilt/restarted the UI container, logged in, opened
Aquarium Light Control - tabs read "Control | Day Profiles | Day
Curves | Spectrum Profiles" in that order; clicked into each of the
three renamed tabs and confirmed each still shows its own correct,
untouched data (Day Profiles - Default/test programs with diagrams;
Day Curves - the full curve list with previews; Spectrum Profiles -
the full profile list with color previews). No console errors; nothing
edited or saved.

**Seasons/profile-hierarchy - step 3, Week Profiles CRUD + UI**
(2026-09-12) - the first of three new levels above Day Profiles is now
fully wired end to end: API routes (`plugins/aquarium-light-control/
api.ts`, appended after `light_programs`' own routes) and a new tab
component (`AquariumLightControlWeekProfilesTab.jsx`), inserted into
`AquariumLightControlPanel.jsx`'s own `TABS` array between Control and
Day Profiles.

API: `GET/POST/PATCH/DELETE /weekly-profiles`, matching the same CRUD
shape every other profile route already uses (`isUniqueViolation`,
last-remaining-row guard). No `is_default`/`set-default` route here -
see migrations/014's own header comment for why (the eventual "one
active profile across all six levels" reference will live on the
process's own config, not a per-table flag). Two validators specific to
this table's own fixed-7-slot shape: `isValidWeeklyPeriods` (exactly 7
entries, in `WEEKDAYS` order, each a real weekday matching its own
array position) and `dailyProfileIdsExist` (every non-null
`dailyProfileId` must reference a real `light_programs` row). DELETE
also checks `monthly_profiles`/`yearly_profiles` for any period
referencing this row (`type = 'weeklyProfile'`) even though no UI can
create that reference yet (steps 4-5) - the guard is already correct
for when one exists.

UI: table (Name/Description/Days/Actions) + expandable-row editor,
same skeleton every other profile tab already uses
(`useExpandableRows`, `drafts` keyed by id, `ConfirmDeleteButton`). The
"Days" column previews all 7 slots as small circular badges (weekday
short-name, filled `--cui-info-bg-subtle` when assigned, plain when
not, title = full weekday + assigned Day Profile name). The editor
renders exactly 7 fixed rows (Monday->Sunday, `WEEKDAYS` order, never
added/removed) - each a `CFormSelect` of Day Profiles plus two
`IconButton`s (`cilArrowTop`/`cilArrowBottom`) that call `swapDays`,
which exchanges `dailyProfileId` between two ADJACENT array entries
only - the `weekday` field on each entry is never touched, matching the
2026-09-12 Q&A ("зміна темплейтів між днями... як в Programs").
Monday's own "swap up" and Sunday's own "swap down" are disabled
(`i === 0` / `i === periods.length - 1`) rather than wrapping.

Live-verified end to end: `docker compose build/up ui`, then in-browser
- new "Week Profiles" tab appears in the right position with the right
icon (`cilGrid`); list shows the seeded "Default" row with all 7
badges filled (pointing at Day Profile id 1); expanded it and confirmed
all 7 selects pre-populated correctly, Monday's up-arrow and Sunday's
down-arrow both disabled. Changed Monday's own select to the other
seeded Day Profile ("test", id 3) via the DOM directly (native
`<select>` value setter + `change` event, more reliable than screenshot-
driven interaction for this control) and confirmed only Monday's own
value changed, the other 6 stayed at "Default" - no cross-day jitter.
Clicked Monday's "swap down" arrow and confirmed "test" moved to
Tuesday while Monday reverted to "Default" (a real swap, not a copy).
Clicked Cancel and confirmed the edits were discarded (row collapsed
back to its original, unswapped state). Created a new "Weekend Off"
row via Create+Save, confirmed it appeared in the list with all 7
badges unfilled, then deleted it via the confirm-delete modal (which
correctly showed its name) and confirmed the list returned to exactly
one row. A fresh `curl` fetch of `/api/weekly-profiles` after all of
this confirms the seeded "Default" row is still byte-identical to its
original seed. No console errors at any point.

**Seasons/profile-hierarchy - step 4, Month Profiles CRUD + UI**
(2026-09-13) - the second of three new levels above Day Profiles.
Unlike Week Profiles' fixed 7 slots, this is a VARIABLE-length periods
list (same start/next-start-is-end shape `light_programs.periods`
already uses, day-granularity 1-31 instead of minute-granularity), and
each period picks a `type` (`dailyProfile` | `weeklyProfile`) alongside
its `templateId`, since a period can resolve to either level.

API (`plugins/aquarium-light-control/api.ts`, appended after
weekly_profiles' own routes): `GET/POST/PATCH/DELETE
/monthly-profiles`. `isValidMonthlyPeriods` checks: at least one
period, first starts at day 1, every `startDay` within 1-31 and
STRICTLY increasing (no explicit `end` field needed - the next
period's own `startDay`, or day 31 for the last one, already implies
it - simpler than Day Profiles' own periods, which do need an explicit
`end` since removing a boundary there requires merging two
neighbors' `start`/`end`; here a plain `splice` suffices, only
period 0 needs `startDay` forced back to 1 if it's the one removed).
`monthlyTemplateIdsExist` groups periods by `type` and checks the
right table per group (`light_programs` for `dailyProfile`,
`weekly_profiles` for `weeklyProfile`). DELETE guards the same
last-remaining-row case plus `yearly_profiles` periods referencing
this row (`type = 'monthlyProfile'`), same forward-compatible-guard
pattern as Week Profiles' own DELETE.

UI (`AquariumLightControlMonthProfilesTab.jsx`): table
(Name/Description/Periods-summary/Actions) + expandable editor. The
periods table mirrors Day Profiles' own (start input, type + template
selectors, up/down `swapOrder` - swaps `{type, templateId}` between
ADJACENT periods only, boundaries untouched - remove, Add Period), but
simplified for day-granularity: `moveBoundary` only ever touches the
ONE period being edited (no explicit `end` to also update on a
neighbor); `addPeriod` just carves the next unclaimed day off the tail
(`last.startDay + 1`) rather than splitting a duration in half, since
"the split point" has no natural midpoint when there's no explicit
duration to begin with. Changing a period's `type` resets its own
`templateId` to `null` (the two id spaces are unrelated) and swaps
which template list is shown. The graph is a deliberate STUB - a
fixed-`196px` black placeholder ("Chart coming soon"), per the
2026-09-12 Q&A decision to defer the shared chart component to a
separate backlog task - so no layout shift happens once it lands here.

Live-verified end to end: `docker compose build/up ui`, new "Month
Profiles" tab appears between Control and Week Profiles with the right
icon (`cilCalendarCheck`); list shows seeded "Default" row as "1:
Default"; expanded it, confirmed the stub chart and single period row
(day fixed at "1", type "Day", template "Default", up/down/delete all
correctly disabled - only period, can't remove it or reorder against
nothing). Clicked Add Period - a second row appeared at day 2,
editable, matching a fresh `GET /monthly-profiles` (`templateId: null`
for the new row, unchanged first row). Typed into the new row's own
day input - confirmed live per-keystroke clamping (typing "1" then "5"
in sequence read back as "2" then "25", since the lower bound is
`periods[0].startDay + 1 = 2` - the clamp fires on every keystroke, not
just on blur). Changed a period's own type to "Week" via the DOM
directly (native `<select>` value setter + `change` event) and
confirmed its own template dropdown immediately switched to the Week
Profiles list (`- none -, Default` only) with `templateId` reset.
Clicked Cancel and confirmed the whole draft (both periods) was
discarded. Created a new "Summer" profile via Create + Add Period +
Save - confirmed via `curl` it persisted as two periods (`startDay: 1`
and `2`, both `templateId: null`) exactly matching what the UI showed
("1: unassigned, 2: unassigned"); deleted it via the confirm-delete
modal (showed "Summer" correctly) and confirmed via a fresh `curl`
fetch that only the original seeded "Default" row remains, byte-
identical to its own original seed. No console errors at any point.

**Seasons/profile-hierarchy - step 5, Year Profiles CRUD + UI (last of
the six planned levels)** (2026-09-13) - top of the hierarchy, and the
only level with REAL calendar anchoring. Same variable-length periods
shape as Month Profiles, but `startMonth`/`startDay` are genuine mm/dd
values (not an abstract repeating slot), and `type` extends to a third
option - `monthlyProfile` (quarterlyProfile was dropped from the
hierarchy entirely, 2026-09-12 decision - documented already in step
1's own AGENTS.md entry).

API (`plugins/aquarium-light-control/api.ts`, appended after
monthly_profiles' own routes): `GET/POST/PATCH/DELETE
/yearly-profiles`. A shared `MONTH_DAYS` table (`[31,29,31,...]`,
Feb given as 29 deliberately, not 28) both bounds valid mm/dd and
orders periods against each other via a single `dayOfYear(month, day)`
value - comparing periods across month boundaries this way needs no
nested (month, day) tuple compare. `isValidYearlyPeriods` requires the
first period at 01/01 and each subsequent period's own `dayOfYear`
strictly greater than the previous - same "no explicit end, next
period's own start implies it" reasoning Month Profiles' own
validation uses. `yearlyTemplateIdsExist` now groups periods by `type`
across THREE tables (`light_programs`/`weekly_profiles`/
`monthly_profiles`). DELETE only guards the last-remaining-row case -
no "used by a higher level" check is needed here, since this is the
top of the hierarchy and nothing references a yearlyProfile from
above.

UI (`AquariumLightControlYearProfilesTab.jsx`) mirrors Month Profiles'
own structure almost exactly, with the day-editor becoming a
month/day PAIR of number inputs (`mm/dd`) instead of one plain day
input, and the same `MONTH_DAYS`/`dayOfYear`/`fromDayOfYear` helpers
duplicated client-side (JS can't import the API's own TS module) to
keep `moveBoundary`'s clamping logic identical: a proposed month/day is
first clamped to that month's own real day count, converted to a
day-of-year, clamped against neighbors' own day-of-year values, then
converted back to mm/dd for storage. `addPeriod`/`removePeriod`/
`swapOrder` are the direct day-of-year analogues of Month Profiles' own
day-number versions. The graph is the same deliberate 196px stub as
Month Profiles, for the same reason (shared chart component deferred
to its own backlog task).

Live-verified end to end: `docker compose build/up ui` - the full
final tab order now reads "Control | Year Profiles | Month Profiles |
Week Profiles | Day Profiles | Day Curves | Spectrum Profiles",
completing the plan from step 1. Opened Year Profiles, confirmed the
seeded "Default" row shows as "01/01: Default" (mm/dd-formatted, not a
bare day number); expanded it - fixed "01/01" badge, stub chart,
single period row all correct. Clicked Add Period - a second row
appeared at "1/2" (Jan 2) with separate month/day inputs. Edited the
new row's own month to 6 and day to 15 - confirmed both fields accept
and hold valid values (June 15 sits well inside its own neighbor
bounds, so no clamp needed to fire visibly for this particular edit).
Changed a period's own type to "Month" via the DOM directly - confirmed
its own template dropdown switched to the Month Profiles list with
`templateId` reset, same pattern already proven for Week/Month's own
type switches. Clicked Cancel and confirmed the whole draft was
discarded. Created a new "Seasonal" profile via Create + Add Period +
Save - confirmed via `curl` it persisted exactly as the UI showed
("01/01: unassigned, 01/02: unassigned"); deleted it via the confirm-
delete modal (showed "Seasonal" correctly) and confirmed via a fresh
`curl` fetch that only the original seeded "Default" row remains,
untouched. No console errors at any point.

This completes the schema+UI portion of the Seasons/profile-hierarchy
plan (steps 1-5) - remaining work (Control tab's own type/template
selector with the discriminated active-profile reference, cascading
MPT recalculation, and the real `computeDmctw()` implementation) is
tracked as its own next phase in AGENTS_TO_DO.md, along with the
already-logged separate backlog task for the shared chart component.

**Seasons/profile-hierarchy - step 6, Control tab type/template
selector + WHDAY** (2026-09-13) - the discriminated "which single
profile, of any of the 6 levels, is currently driving the system"
reference now exists, stored on the process's own config
(`activeProfileType`/`activeProfileId`/`whDay`) via the SAME generic
`PATCH /processes/:id/config` mechanism `ControlNodePanel`/
`ResourceMonitorPanel` already use for their own arbitrary config
fields (`api.setProcessConfig`, Rasbora core) - no new private
route needed, this project's own `api.ts` was untouched for this step.

**Confirmed with the user before writing any of this**: this is
config-storage + UI wiring ONLY - `process.ts`'s own AUTO-mode branch
(`plugins/aquarium-light-control/process.ts`) is completely untouched,
still commands 0W regardless of what's selected here, since
`computeDmctw()` (`dmctw.ts`) is still a stub and this process drives
REAL physical hardware. The UI carries an explicit note ("Seasons
profile - not yet applied to AUTO output (pending DMCTW
implementation)") so this isn't mistaken for already-live automation.

`AquariumLightControlPanel.jsx`'s own `ControlTab` gained a second
section below the existing (untouched) live-metrics row:
- `PROFILE_TYPES` - the 6 levels, each with a label and its own API
  route, used to build both the type `<select>` and to pick which
  already-fetched list (`curves`/`profiles`/`programs`/
  `weekProfiles`/`monthProfiles`/`yearProfiles`, all fetched once on
  mount) backs the paired template `<select>`.
- Changing type resets `activeId` to `null` (same "the two id spaces
  are unrelated" convention Month/Year Profiles' own period `type`
  switches already use) and immediately PATCHes the new selection -
  no separate "activate" click, matching how every other live process
  setting in this app already commits instantly.
- Max/Plant are computed live, client-side, ONLY for the three levels
  with an existing per-minute/per-channel breakdown somewhere in this
  plugin already:
  - `dailyCurve` - `Max` is the curve's own raw peak Watts (matches
    Day Curves' list its own displayed value exactly), `Plant` is
    always "-" (a bare curve has no channel/spectrum awareness of its
    own, same reasoning migrations/013's own header comment gives for
    `power_curves.plant_wh` staying NULL).
  - `lightProfile` - `Max` is `base_power_watts`, `Plant` reuses the
    exact same plant-share-of-spectrum formula this same `ControlTab`
    already had for its own pre-existing `whSuffix` display.
  - `dailyProfile` - `Max` DELIBERATELY matches
    `AquariumLightControlProgramsTab.jsx`'s own list-row `rowMax`
    convention (the underlying curve's own raw peak, not a per-cell
    channel-weighted sum) - a first draft computed the per-cell sum
    instead and it disagreed with the Day Profiles list's own number
    for the exact same program (80.2W vs the list's own 93.5W) despite
    both nominally describing "this program's own Max" - fixed to use
    the identical computation so the same program never shows two
    different "Max" numbers depending which tab you're looking at.
    `Plant` still uses the real per-cell channel-weighted sum
    (`periodAtMinute`/`channelWattsAtCell`, duplicated from
    `AquariumLightControlProgramsTab.jsx` per this plugin's own
    established "self-contained widget" convention) - there's no
    simpler proxy for Plant the way there is for Max.
  - `weeklyProfile`/`monthlyProfile`/`yearlyProfile` - both show "-"
    (no live computation exists anywhere yet for these three; that's
    cascading MPT, the next step - showing a fabricated number here
    would be worse than an honest blank).
- A one-time effect seeds `activeProfileId` (only when the config field
  is entirely absent, i.e. an existing install predating this step)
  from whichever `light_programs` row is already `is_active` - so a
  pre-existing deployment doesn't start on an arbitrary empty
  selection.

Live-verified end to end: rebuilt/restarted (had to hard-reload once -
the very first check showed a stale bundle's own `Max: 80.2W`, not the
freshly-fixed `93.5W`, purely a cache issue, not a logic bug - a hard
reload immediately showed the correct number). Confirmed the type
select offers exactly the 6 planned options in the planned order.
Switched type to "Day Curve" via the DOM directly - confirmed template
reset to "- none -" and Max/Plant both went to "-"; picked "Default"
curve - confirmed `Max: 93.5W` (matching the Day Curves list's own
displayed value for that same curve exactly) and `Plant: -`. Clicked
the WHDAY stepper's own "+" - confirmed via a fresh `GET /processes`
that `config.whDay` became `1`. Reverted every test change back to the
exact natural-default state (`activeProfileType: "dailyProfile"`,
`activeProfileId: 1`, `whDay: 0`) via the UI itself (the generic core
config route needs a real session cookie, not the plain `curl`
credentials used for the profile-CRUD checks elsewhere this session)
and confirmed via a final fresh `GET /processes` fetch that
`metrics.totalPowerW` is still exactly `0` - AUTO mode's own real
output is provably unaffected by any of this, exactly as scoped. No
console errors at any point.

**Seasons/profile-hierarchy - step 7, cascading MPT recalculation**
(2026-09-13) - new module `plugins/aquarium-light-control/mpt.ts`,
exporting `recalcAndCascade(pool, type, id)` and a convenience
`recalcAndReturn(pool, type, table, id)` wrapper. Wired into all 12
CREATE/UPDATE route handlers across the 6 profile tables in `api.ts`
(every POST/PATCH now returns `recalcAndReturn(...)`'s result instead
of the raw `RETURNING *` row, so the response always reflects the
row's own freshly-cascaded MPT immediately, not stale/null values).
`set-default`/`set-active`/DELETE routes are untouched - none of them
change any content MPT depends on.

Per-level computation mirrors the Control tab's own (step 6)
`computeMaxPlant` formulas exactly, now with a genuine `Total` (Wh/day
across every enabled channel, not just Plant-tagged ones - the
`AGENTS_TO_DO.md` 2026-09-12 Q&A's own confirmation that MPT's `Total`
is a real per-profile "native" value, distinct from the Control tab's
own WHDAY input field which happens to share the same column header):
- `dailyCurve` - `Max` is the curve's own raw peak; `Plant`/`Total`
  stay `null` (no channel/spectrum awareness at this level).
- `lightProfile` - `Max` is `base_power_watts`; `Plant`/`Total` split
  `base_power_watts * 24h` by isPlant/enabled channels' own share of
  `channel_spectrum`.
- `dailyProfile` - `Max` matches the Day Profiles list's own `rowMax`
  (the curve's raw peak); `Plant`/`Total` sum the real per-cell
  channel-weighted Wh across the whole curve, reusing
  `periodAtMinute`/`channelWattsAtCell` (server-side duplicates, same
  "self-contained widget" convention).
- `weeklyProfile`/`monthlyProfile`/`yearlyProfile` - day-weighted
  aggregation of each period's own already-stored child MPT (`Max` is
  a plain max across the container's days, `Plant`/`Total` are
  Wh/day-weighted averages, not sums - summing would keep growing with
  the container's own length instead of converging on "a typical
  day"). `weeklyProfile` weights each of the fixed 7 slots equally (1
  day each); `monthlyProfile`/`yearlyProfile` derive each period's own
  day-span from the "no explicit end, next period's own start implies
  it" shape already established in migrations/015-016 (a period's span
  is simply the next period's own start minus its own, or the
  container's natural end for the last one).
- `mainChannels` is read fresh on every cascade via
  `SELECT config FROM processes WHERE kind = 'aquarium-light-control'
  LIMIT 1` - reachable because core's `apiPlugins.ts` hands this
  plugin the same shared `pool` core itself uses (this file's own
  header comment), no new cross-project route needed. Assumes a single
  process instance, the same assumption every other part of this
  plugin already makes (no `process_id` column on any profile table).

**Real bug caught during live verification, not by inspection**: the
first implementation recursed depth-first per parent branch, guarding
against revisiting a node with a plain `visited` Set. This
under-computes any parent with more than one affected child in the
same cascade - e.g. two Day Profiles both referencing the one Light
Profile just edited, both feeding the same Week Profile - because
whichever child's branch reached the Week Profile first marked it
visited, so the second child's own freshly-recomputed value never got
folded into the average. Live-reproduced exactly: editing a Light
Profile referenced by both `light_programs` id 1 and id 3 (themselves
both feeding `weekly_profiles` id 1) left the Week Profile's own
`max_watts` equal to whichever Day Profile's branch happened to run
last, instead of `max(93.5, 85.5) = 93.5`. Fixed by splitting
`recalcAndCascade` into two phases - phase 1 does a plain reachability
walk collecting every transitively-affected `(type, id)` into a Map
(no computation yet, order doesn't matter); phase 2 sorts that
collected set by a fixed level index (`dailyCurve`/`lightProfile` = 0,
`dailyProfile` = 1, `weeklyProfile` = 2, `monthlyProfile` = 3,
`yearlyProfile` = 4) and recomputes+stores strictly bottom-up, so by
the time any node is computed every node below it that this same
cascade touches - however many separate branches led there - has
already been written. Re-verified live after the fix: the same edit
now correctly produces the Week Profile's own `max_watts: 93.5`,
`plant_wh: 82.79244` (`(96.361946*6 + 1.3754166*1)/7`, hand-checked),
`total_wh: 358.38177`. Also live-verified the monthly/yearly day-span
weighting separately (a 2-period Month Profile, days 1-19 vs 20-31,
weighted 19:12 - matched a hand-computed weighted average, then
reverted back to its original single-period state).

Also updated `AquariumLightControlPanel.jsx`'s own `computeMaxPlant` -
the `weeklyProfile`/`monthlyProfile`/`yearlyProfile` branch that
previously always returned "-" (step 6's own note: "no live
computation exists anywhere yet for these three") now reads the
just-cascaded `max_watts`/`plant_wh` straight off the already-fetched
list row for whichever template is selected, closing the gap step 6
left open. `dailyCurve`/`lightProfile`/`dailyProfile` keep their own
existing live client-side computation unchanged (still correct, now
simply redundant with the same value also being persisted - not worth
touching something already verified working).

Live-verified end to end via the real UI (not just curl): switched
Control tab's own type/template selectors to Week Profile / Default -
confirmed `Max: 93.5W`, `Plant: 83Wh` displayed (rounded), matching
the freshly-cascaded stored value exactly. No console errors. Reverted
the selection back to `dailyProfile`/1 via the same UI and confirmed
via a fresh `GET /processes` that `config.activeProfileType`/
`activeProfileId`/`whDay` are back to their exact pre-test values.

**Seasons/profile-hierarchy - step 8, real `computeDmctw()` + AUTO-mode
wiring (last step, 2026-09-13).** Two scope decisions confirmed with
the user before writing any of this:

1. **Smooth/Raw** (the 2026-09-12 spec's own selector, never actually
   built in steps 1-7 - no DB column, no UI) - build it now, not defer
   it. New `calc_method text not null default 'raw'` column
   (migrations/017_add_calc_method.sql) on `power_curves`/
   `light_programs`/`weekly_profiles`/`monthly_profiles`/
   `yearly_profiles` - NOT `light_templates` (lightProfile is constant
   power all day, no curve to interpolate). Wired through all 10
   POST/PATCH handlers across those 5 tables in `api.ts` the same way
   `calcMethod` already flows for MPT.
2. **Real hardware.** The physical light-control node isn't wired up
   yet (radio components still on order) - the user's own words: "я
   хочу бачити роботу з віртуальними пристроями. Програма має
   працювати і керувати ними" (wants it working against the virtual/
   simulated devices now, finish the real-hardware side later). Given
   that, flipping AUTO mode from its permanent 0W stub to real DMCTW
   output was approved to go live for real this step, not stay
   config-only the way step 6 did.

**`plugins/aquarium-light-control/dmctw.ts`** - full rewrite of the
stub. `computeDmctw(pool, mainChannels, calcMethod, params)` resolves
`activeProfileType`/`activeProfileId` down to one of three leaf shapes
for the given `today: Date`:
- `dailyCurve` -> "flat" - Node Aquarium Light.txt's own formula,
  `channelMaxWatts / numEnabledChannels * (curvePowerAtCell /
  totalEnabledMaxWatts)`. Verified against the spec's own worked
  example (120W total allowed, 5 active, one channel's own max 10W,
  curve at 60W -> `10 * (60/120) / 5 = 1W`).
- `lightProfile` -> "constant" - `(channel_spectrum[i]/100) *
  base_power_watts`, same for all 1440 minutes (no curve).
- `dailyProfile` -> "spectrum" - the curve's own raw Watts at each
  minute combined with whichever period's `lightProfileId` covers that
  minute (`periodAtMinute`/spectrum-share, same formula `mpt.ts`'s own
  `computeDailyProfileMpt` already uses, just resampled at 1-minute
  resolution here instead of at the curve's own point granularity).
- `weeklyProfile`/`monthlyProfile`/`yearlyProfile` recurse one level
  down using `today`'s own weekday/day-of-month/real mm/dd (via
  `dayOfYear`) to pick the covering period, then resolve THAT period's
  own `{type, templateId}` the same way - bottoming out at one of the
  three leaves above however many hops it takes.

Builds a 1440-row (one per minute) table regardless of the underlying
curve's own coarser `step_minutes` - `calcMethod` decides how a curve's
own points get resampled up to that resolution: `raw` holds each
point's value until the next (step function, same "find the covering
entry" shape as every other per-minute lookup already in this
codebase); `smooth` linearly interpolates between the two bracketing
points. (Superseded 2026-10-05 - both methods now come from
`curveShape.ts`, see "Curve model - one shared definition" below.)
`calcMethod` is read ONCE from whichever row is the TOP-level
active one (not inherited from whatever it resolves down to - the
2026-09-12 spec's own wording: "цей селектор вибирає метод розрахунку
DMCTW на поточний стан, ЯКЩО ЗАРАЗ АКТИВНИЙ САМЕ ЦЕЙ type/template").

WHDAY scaling: sums the resolved table's own native (unscaled) Wh/day,
divides WHDAY by it for a single coefficient applied uniformly across
every minute/channel (preserves shape/spectrum ratios exactly, per the
2026-09-12 Q&A). Every value is then clamped to that channel's own
`maxPowerWatts` - a hardware safety floor, not optional, which means
WHDAY is a best-effort target, not a guarantee (documented in the
file's own header comment with a live-verified example: a test profile
whose spectrum implied ~35W on a 25W-capped channel at the curve's own
peak delivered ~341 Wh against a requested/native 416 Wh - correct
behavior, not a bug, caught and confirmed live before moving on).

**`GET /dmctw`** (new route, `api.ts`) - reads
`activeProfileType`/`activeProfileId`/`whDay`/`mainChannels` straight
off the `aquarium-light-control` process's own config (same `SELECT
config FROM processes WHERE kind = ...` pattern `mpt.ts`'s own
`getMainChannels` already uses), looks up the active row's own
`calc_method` (skipped for `lightProfile`, which has none), and calls
`computeDmctw` with `today: new Date()`. No request body/params needed
at all - recomputed fresh on every call rather than cached (see the
file's own header comment: at this project's actual scale - one
aquarium, 1 tick/sec - a handful of small queries plus O(1440) array
math is cheap enough that a cache-with-invalidation layer would only
add bug surface across every profile-edit code path, for no measurable
benefit; reconsider only if that scale assumption ever changes).
`TABLE_BY_TYPE`/`ProfileType` promoted to exported from `mpt.ts` so
`dmctw.ts`/`api.ts` share the exact same type<->table mapping instead
of a third hand-copied version drifting out of sync.

**`process.ts`'s own AUTO branch** - previously a permanent stub
(`let targetW = mode === "manual" && activeTemplate ? ... : 0`, item 5
of the tick handler). Now: when `mode === "auto"`, fetches `/dmctw`
fresh every tick via the same `apiClient.request()` escape hatch
already used for `/light-templates` (this file runs in the
orchestrator's own process/container, can't import `dmctw.ts`
directly), picks the row for the current minute-of-day
(`getHours()*60+getMinutes()`), and reads `row.channelWatts[i]` as that
channel's own target - same downstream tolerance/grace-period/error-
reporting logic as before, completely untouched. A failed `/dmctw`
fetch is caught and logged (`logger.warn`), not thrown - AUTO mode
falls back to `dmctwRow` staying `undefined`, i.e. 0W, the same safe
default as before this step existed.

**Live-verified end to end, not just by inspection:**
- `computeDmctw`'s own "flat"/"spectrum" math cross-checked against
  hand computation via `/dmctw` + `curl` (exact float matches, both
  `raw` and `smooth` calc methods - the smooth-mode check specifically
  verified linear interpolation between two curve points with
  genuinely different values, `39.5`/`0` -> `38`, not two identical
  ones, which would have hidden an interpolation bug).
- Discovered mid-verification: the aquarium-light-control NODE's own
  `simulated` flag (Rasbora core's Dual Devices Model, unrelated to
  this feature) was `false` - AUTO mode was correctly writing non-zero
  targets, but the "actual" readings never moved because nothing was
  simulating them. Not a Step 8 bug - a pre-existing environment/test-
  fixture state. Turned it on via the Nodes page (`PATCH /nodes/:id/
  simulated`) - confirmed via a fresh `GET /nodes/45` that
  `simulated: true`, and that the process's own error state (target
  vs. actual power mismatch) cleared once the simulated actuator
  caught up.
- Set WHDAY to 200 via the Control tab's own stepper (a genuine value
  now, not a throwaway test one - per the user's own request to see
  this actually working against virtual devices) - confirmed
  `metrics.totalPowerW`/`plantPowerW`/`nonPlantPowerW` on a fresh `GET
  /processes` moved from a permanent `0` to real non-zero values that
  match `/dmctw`'s own current-minute row exactly, and that the
  process's own status returned to `OK` once the simulated actuator
  caught up to target. **This is the new standing/resting state** -
  left running, not reverted, since the user explicitly asked to see
  Seasons actually driving the (virtual) lights, not sit at an inert
  0W baseline.
- Rebuilt/restarted all three affected containers (api, ui,
  orchestrator) across the round; no console errors, no stray
  `ERR_MODULE_NOT_FOUND`/import issues at any point.
- Updated the Control tab's own now-stale "not yet applied to AUTO
  output (pending DMCTW implementation)" note and the surrounding code
  comment (step 6's own text) to reflect that this is live now.

This completes the entire 8-step Seasons/profile-hierarchy execution
plan. Remaining follow-up work is the already-logged separate backlog
item (shared chart component for Month/Year Profiles' own "coming
soon" stubs) and, whenever the physical light-control hardware is
actually wired up, re-confirming AUTO mode's real-world behavior
against real devices instead of the simulation.

**Control tab redesign - one unified row** (2026-09-14 fix). The user
pointed out three problems with the previous layout: (1) it was two
visually-separate rows (live metrics, then an `<hr>`, then the Seasons
selector) when it's really one coherent concept; (2) alignment was
inconsistent - Mode/Template were left, Plant/Total/Non-plant were
centered, for no principled reason; (3) the `<hr>` divider itself made
the two halves look unrelated. Merged into a single `CRow`: Mode, Type
<select>, Template<select>, Max/Plant (the selected profile's own
native/unscaled summary, combined into one non-bold cell -
`"85.0W/654Wh"` - instead of two separate bold-looking columns),
Total/Day (renamed from "Total (WHDAY)", same stepper), then the
trailing live Plant/Total columns (bold, matching the same weight the
old separate live-metrics row used) showing the REAL current output
straight from `process.ts`'s own `setMetrics`. "Non-plant power" was
dropped - not in the requested column list, and derivable as Total
minus Plant if ever needed again. Every column left-aligned now
(`CCol xs="auto"` with no `text-center`), consistent with the
Resource Monitor/Control Node style convention already established
elsewhere in this app. General rule going forward, not just this tab:
don't split an expand-row's own content with a divider line - if two
groups of fields are related enough to share one expand row, they
render as one visually continuous block, not two.

**Shared chart component - phase 1 (2026-09-14).** The previously-
logged backlog item (unify the three chart components that grew
independently) turned out to be exactly what the user wanted next, and
in a stronger form than originally scoped: not just something new for
Month/Year Profiles, but a genuine REPLACEMENT for `CurveViewer`/
`EqualizerEditor` (`AquariumLightControlPowerCurvesTab.jsx`) and
`ProgramDiagram` (`AquariumLightControlProgramsTab.jsx`) too, once its
own rendering is approved. The user's own reasoning: "Дві різні
компоненти підтримувати складно... зараз додаємо як мінімум третю...
одна компонента - один стиль - обслуговування і покращення - в одному
місці."

New `AquariumProfileChart.jsx` - the generalization the user's own
clarification made explicit: every chart in this plugin is some number
of discrete UNITS (1440 minutes for a daily chart, up to 366 days for
a Year Profile) grouped into fixed-width CELLS, each carrying a
`totalW` (red line) and optional `plantW` (green line, `showPlantLine`
- the Plant-line half of the original 2026-09-12 spec that was never
built until now). "Адаптувати X вісь" turned out to mean exactly one
thing per the user's own words - "розрахунок точок Y" - compute a
different Y value per cell, not a different rendering algorithm; Y
axis (fixed system ceiling, never auto-scaled - same reasoning
`CurveViewer`/`ProgramDiagram` each already had independently) and the
whole rendering algorithm (zero-aware anchors, Smooth quadratic-bezier
vs Raw step-function paths, adaptive gridline density, period hover-
highlight, optional color band) stay identical regardless of what a
"unit" means to the caller.

One deliberate departure from both existing components: FIXED pixel
height (`CHART_TOTAL_HEIGHT = 196`, matching `CurveViewer`'s own
convention), not `ProgramDiagram`'s own container-width-scaled height
(`plotHeightUnits * pxPerUnit`) - the two already disagreed with each
other before this unification, fixed height is simpler and already
proven not to visibly jump on a container-width change.

Phase 1 consumers - Month/Year Profiles' own "Chart coming soon" 196px
stubs, now real. Both compute one cell per calendar day (31 or 366),
resolving each day to whichever period covers it and reading THAT
period's own template's already-cascaded MPT (step 7) - `total_wh/24`
and `plant_wh/24` (average Watts over the day), deliberately NOT
`max_watts` (a peak): averages are the only day-level quantity that
stays dimensionally meaningful next to each other on one shared axis,
and pairs correctly with a day-to-day Smooth interpolation the way an
instantaneous peak wouldn't. Both tabs gained the `process` prop they
never needed before (for `mainChannels`/`maxPower`/`hasPlantChannels`)
and their own period-row hover state (`onMouseEnter`/`onMouseLeave`,
same pattern `AquariumLightControlProgramsTab.jsx`'s own period table
already used).

Live-verified: both charts render (flat red/green lines for the single
seeded "Default" period spanning the whole range, correct axis labels
- day numbers 1/6/11.../31 for Month, real mm/dd for Year). Temporarily
added a second test period with a different template (never saved) -
confirmed the RAW step-function correctly shows a distinct level per
period with a blue divider line at the boundary, and that hovering a
period row highlights exactly its own day-range on the chart (a
`- none -` second period highlighted correctly as "days 2-31," a
`fillOpacity: 0.3` warning-color tint that we mistook for stray orange
fill before realizing it was working exactly as designed). Reverted via
Cancel, confirmed via a fresh `GET /monthly-profiles` that nothing was
persisted. No console errors.

**Explicitly paused here for the user's own visual approval** before
touching `AquariumLightControlPowerCurvesTab.jsx`/
`AquariumLightControlProgramsTab.jsx` - per their own two-phase
request ("Додавай нову компоненту. Я погоджую, що відмальовує добре.
Замінюємо старі."). Phase 2 (pending approval): retrofit
`AquariumProfileChart` into Day Curves (needs an EDITOR mode this
component doesn't have yet - drag-to-edit points, `EqualizerEditor`'s
own job today) and Day Profiles (viewer-only, straightforward swap for
`ProgramDiagram`), then delete the three old components once nothing
references them.

**Shared chart component - phase 2, replacing the old ones (2026-09-14).**
Approved after phase 1's Month/Year Profiles rendering - `CurveViewer`/
`EqualizerEditor` (`AquariumLightControlPowerCurvesTab.jsx`) and
`ProgramDiagram` (`AquariumLightControlProgramsTab.jsx`) are gone,
replaced by `AquariumProfileChart` everywhere. Both files' own list-row
preview thumbnails (`AquariumPowerCurvePreview.jsx`/
`AquariumProgramPreview.jsx`) are untouched - genuinely separate,
already self-contained small widgets per this plugin's own established
convention, not one of the three components the user asked to unify.

**Editor mode**, new capability added to `AquariumProfileChart` for
this phase - a transparent, vertically-draggable rect per cell layered
on top of the SAME red-line/fill rendering the viewer already uses,
rather than switching to `EqualizerEditor`'s own separate bar-per-cell
visualization. Dragging reshapes the live curve/line directly (the
caller's own `cells` state updates on every `onCellChange`, same "dumb
renderer" split as the rest of this component) - arguably a clearer
live preview than discrete bars, since it shows the actual
interpolated shape while editing. Y-to-Watts math and 0.5W snap
precision are a direct port of `EqualizerEditor`'s own
`powerFromClientY`; `onDragChange({ unit, totalW } | null)` mirrors its
"Editing HH:MM: 45.0W" caption hook exactly, so
`AquariumLightControlPowerCurvesTab.jsx`'s own `dragInfo` state and
caption UI needed no changes at all beyond a one-line prop-shape
adapter.

**Day Curves** (`AquariumLightControlPowerCurvesTab.jsx`) - the
Viewer/Editor toggle buttons stay, only what they render changed:
`cells = draft.points.map(p => ({ unit: p.minute, totalW: p.powerWatts
}))`, no `cellColor`/`showPlantLine` (a bare curve has no channel/
spectrum context to compute a Plant share from - same reasoning
`mpt.ts`'s own `power_curves.plant_wh` staying `NULL` already
established). `mode={draft.mode}`, `onCellChange` converts the chart's
own `unit` (a minute) back to `updatePointPower`'s own array index
(`unit / draft.stepMinutes`, always exact since points are a fixed
even grid). Axis: `majorUnits` at the quarter-day marks (0/6/12/18/24h
in minutes), `minorCandidates=[15,30,60,120]` - an upgrade from
`CurveViewer`'s own old FIXED 2-hour minor ticks (it never had zoom, so
never needed to adapt) to the same width-adaptive selection
`ProgramDiagram` already used, at no cost since this tab's own zoom
stays fixed at 1 (no zoom control was added here - out of scope for
this pass).

**Day Profiles** (`AquariumLightControlProgramsTab.jsx`) - the bigger
win: `showPlantLine={hasPlantChannels}` finally renders the green
Plant line the original 2026-09-12 spec asked for and nothing had
ever built, computed per-cell from the exact same `periodAtMinute`/
`channelWattsAtCell` this file already used for its own Max/Plant/
Total metrics (`{ unit: point.minute, totalW, plantW, color:
mixCellColor(watts, mainChannels) }` - `color` piggybacks on the same
per-cell loop so `cellColor` is a trivial `(c) => c.color` instead of
recomputing `channelWattsAtCell` a second time). `periods` passes
straight through (`{start, end, lightProfileId}` already matches the
chart's own expected `{start, end}` shape, the extra field is simply
ignored) - no conversion needed, unlike Month/Year Profiles' own
`startDay`/`startMonth+startDay` period shapes which needed mapping to
`{start, end}` in phase 1. `zoom`/`smooth`/`hoveredIndex` pass straight
through from existing state, unchanged.

Live-verified all of it, not just by inspection: Day Curves viewer
(Raw and Smooth both render correctly, matching the old look);
switched to Editor and dragged a real point via `left_click_drag` -
confirmed a genuine notch appears in the live curve and `Total: Wh`
recalculates, reverted via Cancel and confirmed via a fresh `GET
/power-curves` that the underlying `points` array was untouched. Day
Profiles: confirmed the new green Plant line renders distinctly under
the red Total line with its own fill; hovering a period row correctly
highlights exactly that period's own stretch (the yellow tint reads as
"orange" over the color band underneath it, which briefly looked like
a rendering bug before realizing it was the highlight compositing
correctly); zoomed to 4x and confirmed horizontal scroll/panning still
works. Also created a brand-new (never-saved) Day Curve via "Create" to
confirm the empty/all-zero draft state renders without error. No
console errors at any point, nothing left mutated in the database.

**Phase 2 bug fixes (2026-09-15).** Two issues reported after phase 2
landed, plus a suspicion of a wider pattern - all three tracked down.

1. **Day Profiles' red line distorted vs. Day Curves' own Viewer for
   the identical underlying curve.** Root cause:
   `AquariumLightControlProgramsTab.jsx`'s cell construction used a
   per-channel-weighted sum (`channelWattsAtCell` summed across
   `mainChannels`) as the chart's `totalW`, instead of the curve's own
   raw `point.powerWatts` - the value the original (now-deleted)
   `ProgramDiagram` always drew its red line from, channel computation
   being color-band-only there. The weighted sum silently flatlines to
   0 for any period with `lightProfileId: null` (a period the curve
   itself still has real power at) and otherwise diverges whenever a
   Light Profile's `channel_spectrum` doesn't sum to exactly 100% -
   both visibly reshape the curve away from what Day Curves shows for
   the same data. Fix: `totalW: point.powerWatts` directly; `plantW`
   correctly stays the per-channel Plant sum (a genuinely different
   metric with no "raw" equivalent to fall back to). Live-verified: the
   "Default" program's diagram now reproduces the exact peak/dip/bump
   shape the "Default" curve's own Viewer shows.

2. **Day Curves' Editor mode "stopped activating."** Not actually
   broken - `mode="editor"` was wiring through correctly and dragging
   genuinely reshaped the curve the whole time (confirmed via
   `left_click_drag`, `Total: Wh` recalculating live). The real gap:
   editor mode intentionally renders IDENTICAL to viewer mode (same
   red-line/fill, editable rects are `fill="transparent"`, only cue is
   `cursor: ns-resize` on hover) - with no persistent visual marker,
   clicking "Editor" produced no visible change at all until a drag was
   already in progress, reading as "nothing happened." Fixed by adding
   a `2px solid` warning-colored border around the chart's own
   container whenever `mode === 'editor'` (transparent otherwise) -
   `AquariumProfileChart.jsx`'s outer `<div>`. Purely a missing
   affordance, not a functional regression.

3. **Audited every other `channelWattsAtCell`/chart-line consumer** for
   the same raw-vs-weighted-sum pattern per the user's own suspicion
   ("Підозоюю в інших місцях теж"): `AquariumProgramPreview.jsx`'s
   row-thumbnail already used raw `p.powerWatts` for its own line
   (`channelWattsAtCell` there feeds only the gradient color band,
   exactly the correct split) - never touched by phase 2, not affected.
   `AquariumLightControlPanel.jsx`'s Control tab Max/Plant computation
   for a `dailyProfile` uses `channelWattsAtCell` too, but only to
   accumulate a scalar `plantWh` total (`maxW` already comes from the
   curve's own raw max) - not a chart line, nothing to distort. Month/
   Year Profiles' own `dayCells()` use `total_wh/24` (an average Watts
   derived from each covering period's already-cascaded MPT) - a
   structurally different aggregate metric with no single underlying
   curve to compare against, not an instance of this bug. No other
   occurrences found.

**Target device value: unrounded float noise + apparent blink
(2026-09-15).** A follow-up report on the same "rounding/blinking"
theme, this time about `light-power-target` device rows in the generic
Devices table - not a UI display bug at all this time, the underlying
stored `value` itself was noisy. `process.ts`'s per-channel target
computation - `targetW = (spectrumPercent / 100) * basePower` (manual
mode) and `dmctwRow.channelWatts[i]` (auto mode, `dmctw.ts`'s own
ratio-based `flatDistribute`/`spectrumDistribute`) - is plain
floating-point division/multiplication with no rounding anywhere in
either path, so an unremarkable spectrum percentage could write a
device's `value` as a genuine 16-digit float (e.g.
`0.9259259259259031`, confirmed live). The paired `light-power-actual`
device looked fine by comparison (`0.926`) only because the simulation
ramp that drives it happens to converge to visually-shorter floats,
not because anything actually rounds it either - a coincidence, not a
fix. Every OTHER Watts display in this plugin already normalizes to
one decimal for people to read (`.toFixed(1)`); this was the one WRITE
path that never did, so the raw noise round-tripped straight into the
Devices table's own unformatted Value column (`ValueCell`,
`DevicesList.jsx`, core) - and shifted by float epsilon on every tick
even when the real target hadn't meaningfully changed, reading as
"long and blinking" simultaneously. Fixed with a single
`targetW = Math.round(targetW * 10) / 10` right after the existing
`maxPowerWatts` clamp, before both the write (`setDeviceAuto`) and the
grace-period "did it actually change" comparison - the latter also
means that comparison now fires only on real 0.1W-or-more changes,
not on unmeasurable noise. Live-verified: "2 - WHITE Warm (target)"
went from `0.9259259259259031` to a stable `0.9`, unchanged across
repeated observations a few seconds apart.

**Day Profiles zoom: minor gridline density stuck one candidate too
coarse at 2x/4x/8x (2026-09-15).** User praised "Fit"'s own minor-
gridline density as the reference and asked for it to be doubled at
2x/4x/8x (leaving 16x untouched). Live-measured (reading the rendered
`<text>` labels directly) that "Fit" showed 2h spacing as intended, but
2x/4x/8x ALL showed that exact same spacing progression one candidate
coarser than the design clearly intends (2x still 2h instead of 1h, 4x
still 1h instead of 30m, 8x still 30m instead of 15m) - only 16x
reached its intended 15m. Root cause: `AquariumProfileChart.jsx`'s own
`minorInterval` selection (`(candidate/totalUnits)*width >=
minLabelSpacingPx`) is a floating-point EQUALITY test in disguise -
`minorCandidates` (15/30/60/120) and `ProgramsTab.jsx`'s own
`ZOOM_OPTIONS` (1/2/4/8/16) are both powers of 2 apart specifically so
each candidate's pixel spacing lands exactly on the threshold at one
particular zoom level, but `candidate/totalUnits` doesn't have an
exact binary floating-point representation, so the "exact" case landed
a hair under the threshold in every case except 1x (masked by the
`?? last candidate` fallback happening to already agree with the
correct answer) and 16x (not a boundary case - the finest candidate,
15, cleared the threshold with real margin at that zoom). Fixed with a
`- 1e-6` tolerance on the comparison, resolving every boundary tie in
favor of the finer candidate the design already intended, with no
effect on any genuinely-non-boundary comparison. Live-verified by
reading the actual rendered labels at each zoom level: 2x now 1h, 4x
now 30m, 8x now 15m (each exactly double its prior density), 16x still
15m (unchanged, as asked), Fit still 2h (unchanged).

**Day Curves: added the same zoom selector Day Profiles already had
(2026-09-15).** User's own words: "незручно редагувати малі інтервали
(хв). Потрібно додати тут селектор масштабу, як в Day Profiles" - a 1-
or 5-minute step packs up to 1440 cells into one fixed-width chart, too
narrow to grab/drag individually in Editor mode. `AquariumProfileChart`
already supported this (`width = containerWidth * zoom`, the same
mechanism Day Profiles' own zoom already used) - Day Curves just never
exposed a control for it. Added verbatim from
`AquariumLightControlProgramsTab.jsx`: `ZOOM_OPTIONS = [1, 2, 4, 8,
16]`, a `zoom` field on the draft (`emptyDraft`/`draftFromRow`,
defaulting to `1`/Fit, stripped before `save()` alongside the existing
`mode` field - UI-only, never persisted, same precedent that field
already set), and the same `CFormSelect` next to Calc/before the
Viewer/Editor toggle. Live-verified: switched a curve to 1min step,
zoomed to 16x, and dragged a single minute-cell in Editor mode - the
resulting notch landed exactly on the intended minute with no drift
onto a neighboring cell (confirmed via a fresh `GET /power-curves`
after Cancel that nothing was actually persisted from the test drag).

**Day Curves: removed the Viewer/Editor toggle, Editor is now the only
mode (2026-09-15).** User's own words, immediately after the zoom fix
above: "я бачу, що viewer і editor мають однаковий вигляд :о)" - a
direct consequence of Editor's own design (this file's earlier
"Editor mode" entry above): it overlays draggable rects on the exact
same red-line/fill rendering Viewer already used, so the two modes
never looked different beyond the button state and (since the zoom-
selector round) the border - a Viewer mode that costs an extra click
before every edit and buys nothing visually. Removed from
`AquariumLightControlPowerCurvesTab.jsx`: the `mode` field from
`emptyDraft`/`draftFromRow` and the `save()` destructure (only `zoom`
still gets stripped there), the Viewer/Editor `btn-group`, and
`draft.mode`'s own usages - `AquariumProfileChart` now always gets a
literal `mode="editor"`. The component itself is untouched (Day
Profiles never passes `mode` at all, still defaults to `'viewer'` -
this was a caller-side simplification, not a capability the shared
chart needed to lose). Live-verified: expanding a curve goes straight
to the always-editable chart with its border already showing, no
button to click first; dragged a cell to confirm editing still works
identically, Cancelled, and confirmed via a fresh `GET /power-curves`
that the row's own total was unchanged.

**Templates library reorganization pass, before the big Year/Month/
Week/Day content-population task (2026-09-15, AGENTS_TO_DO.md line
1746).** User's own words: "Реорганізувати структуру шаблонів у
бібліотеці перед тим, як заповнювати їх даними... Почни з дочірніх
ентіті. Паренти останні. Додай до старших ентіті списки періодів, які
би виглядали натурально." Scoped down (user picked "structure/cleanup
only" over creating new child rows) to: fix cosmetic disorder at the
leaf/child levels first, then give the parent levels (which currently
had only one degenerate "Default" row each, single period covering the
whole container) a properly structured, hierarchy-respecting shape -
entirely via the REST API (not raw SQL), so `recalcAndReturn`'s own MPT
cascade and the route layer's own referential-integrity checks stayed
in effect throughout, per the earlier research pass's own explicit
warning about raw SQL leaving stale `max_watts`/`plant_wh`/`total_wh`
behind.

Children (`light_templates`/`power_curves`) - `is_default` had drifted
onto a `TEST`-named row (`Daytime TEST`) and a leftover 1-minute-step
scratch curve (`Custom Day`) neither of which represents anything a
real default should - reassigned to `Blue Sky` (the process's own
actually-active Spectrum Profile right now) and `Default` (id 1, the
power curve the actually-active Day Profile's own `power_curve_id`
already points to). Purely cosmetic/ordering - `is_default` only
governs list sort order (`ORDER BY is_default DESC, name`) and delete
protection, confirmed by grep before touching it, never anything DMCTW/
live-output-affecting.

Parents (`weekly_profiles`/`monthly_profiles`/`yearly_profiles`) - two
distinct problems fixed:
1. `weekly_profiles` "Default" had a stray `dailyProfileId: 3` (the
   `test` Day Profile) sitting on Tuesday for no real reason (an
   artifact of earlier ad-hoc UI testing) - reset to uniform `1`
   (Default) across all 7 days, since a coherent "Default" week
   shouldn't leak a scratch/test reference into its own baseline.
2. `monthly_profiles`/`yearly_profiles` "Default" each had their one
   period pointing `type: 'dailyProfile'` straight at the Day Profile,
   completely bypassing the Week/Month layer beneath them - the
   middle levels existed as rows but did no actual hierarchical work.
   Re-pointed Month's period to `type: 'weeklyProfile'` (→ week id 1)
   and Year's to `type: 'monthlyProfile'` (→ month id 1), so the full
   chain (Year → Month → Week → Day) is now genuinely exercised end to
   end for the very first time - confirmed via the API response that
   every level's own cascaded `max_watts`/`plant_wh`/`total_wh`
   (93.5W / 96.36Wh / 416.375Wh) stayed byte-identical through the
   re-pointing, proving the cascade recomputes correctly regardless of
   which layer a period resolves through.

Also added a `TEST` row at each of Week/Month/Year - the three levels
below (Spectrum Profiles/Day Curves/Day Profiles) already each carry
one per the project's own "every template list gets a TEST entry for
exercising functionality" convention (AGENTS_TO_DO.md line 1778, from
the very next task this pass is preparing for); Week/Month/Year had
none until now. Each new `TEST` row deliberately mixes reference types
and both existing Day Profiles rather than repeating one flat value,
specifically to give the UI something non-trivial to exercise before
real named content exists: Week TEST = Mon-Fri `Default`, Sat-Sun
`test`; Month TEST = 3 periods mixing `dailyProfile`/`weeklyProfile`
(days 1/15/25); Year TEST = 4 periods cycling through all three
delegation types plus a `dailyProfile` reference to `test` (Jan/Apr/
Jul/Oct starts) - genuinely exercises every `type` value the schema
supports in one row.

Live-verified every change in the browser after a hard reload (the tab
had cached stale pre-change list ordering once, resolved by a forced
reload - not a real bug, just a stale client fetch): Day Curves/
Spectrum Profiles show the new default star on the right row; Week
Profiles' `TEST` row's own expanded editor shows the intended Mon-Fri/
Sat-Sun split; Year Profiles' `TEST` row's own chart renders a
coherent 4-period year with the right Day/Week/Month/Day type sequence
and no console errors. No code changes this round - a pure data-layer
reorganization via existing CRUD routes, so nothing to commit in git.

**Content population - Year/Month/Week/Day templates, per
AGENTS_TO_DO.md line 1746's spec (2026-09-15).** Same approach as the
reorg pass above - everything via the REST API (never raw SQL), bottom-
up, so `recalcAndReturn`'s own cascade stayed correct at every step
and every reference could be validated against something that already
existed by the time it was pointed at.

**Day Curves fix + addition.** `Aquarium Day`'s own points were
reshaped to a real Siesta profile matching the spec's exact schedule
(dawn 8:00, period 1 max 11:00-14:00, quick dip to 25% by 15:00 and
back by 16:30, period 2 max 17:00-20:00, decline to ~0 by sunset
22:30) - the OLD points had a Siesta-shaped dip already but at the
wrong times (peaked 10:00/16:00, dipped 13:00) - never matching what
the spec called for, just coincidentally similar-looking. Added
`Slow Siesta Day` (id in the low 500s - sequence had already advanced
past the visible id range from this project's own earlier testing) as
a second, gentler Siesta curve (60W peak/15W dip vs `Aquarium Day`'s
100W/25W) - one clean `Math` computation in Python generated both
point arrays at once (same shape, 0.6x scale) rather than hand-typing
a second 48-point array. The rest of the existing Day Curves (`Natural
Day`, `Tropical Day`, `Summer Day`, `Long Day`, `Short Day`, `Winter
Day`, `Plant Growth`) were reviewed and left untouched - already
distinct, already smooth-enough bell shapes, good raw material to pair
with the new Day Profiles below without needing their own rework.

**Day Profiles (9 new).** Two period-schedule shapes, shared across
every non-Siesta/Siesta Day Profile respectively (both 5 periods,
`calcMethod: 'smooth'`): standard = Moonlight(0-8h) / dawn(8-12h) /
daytime(12-20h) / dusk(20-22:30h) / Moonlight(22:30-24h); Siesta =
same but dawn/dusk shifted to 8-11h/21-22:30h and daytime spanning
11-21h as ONE period (the Siesta dip itself comes entirely from the
paired curve's own shape, not from splitting the spectrum period -
periods assign COLOR, curves assign INTENSITY, and only the intensity
needs to dip). The 7 named profiles pair a curve + daytime Spectrum
Profile: `Regular`→Natural Day curve/Blue Sky, `Tropic`→Tropical Day/
Tropical Sun, `Sunny`→Summer Day/Sunny Day, `Rainy`→Low Light/Rainy Day
(dawn+dusk use Overcast instead of Sunrise/Sunset - the one
intentional deviation from the shared schedule, for mood), `Fast
grow`→Long Day/Partly Cloudy, `Regular grow`→Plant Growth/Blue Sky,
`Slow grow`→Short Day/Misty - growth PACE is expressed through which
curve backs the profile (Long/Short Day's own already-different
photoperiod length and peak), not through inventing new spectra, since
that's a more botanically honest signal than color would be. Two more
cover the Siesta pattern the spec's own line 1789 asked for but never
named a Day Profile for: `Regular Siesta Grow` (Aquarium Day curve,
Blue Sky daytime) and `Slow Siesta Grow` (Slow Siesta Day curve, Misty
daytime) - needed because Year's own "___ Siesta Grow" variants (see
below) have nothing else to resolve to.

**Week Profiles (6 new).** Each uniform across all 7 weekdays with one
of the new Day Profiles (`Regular`/`Sunny`/`Rainy`/`Fast grow`/
`Regular grow`/`Slow grow`) - deliberately NOT inventing weekday-to-
weekday variation on top of already-invented day-to-day content with
no real distinguishing data behind it yet; the reorg pass above
already established "don't leak arbitrary noise into a baseline" as
the house rule here (that's literally what got cleaned out of Week
`Default`).

**Month Profiles (12, one per named month).** Each a single period
delegating (`type: 'weeklyProfile'`) to whichever new Week Profile
matches its own Northern-hemisphere season: Jan/Feb/Dec→Slow grow,
Mar/Apr/Nov→Regular grow, May/Sep→Regular, Jun→Sunny, Jul/Aug→Fast
grow, Oct→Rainy. No hemisphere was specified anywhere in the spec -
Northern was picked as the unremarked default, worth flagging if this
aquarium is meant to track the opposite hemisphere's own seasons.

**Year Profiles (7).** `Regular` composes all 12 Month Profiles into
one real annual cycle (`type: 'monthlyProfile'` x12, Jan1 through
Dec1) - the first time this level's own child rows actually get used
for something, rather than a single pass-through period.
`Active/Regular/Slow Grow` are each a single year-round
`weeklyProfile` period (Fast grow/Regular grow/Slow grow week
respectively) - deliberately flat, no seasonal variation, matching
"Active"/"Slow" reading as a PACE choice, not a calendar one.
`Active/Regular/Slow Siesta Grow` needed real differentiation to avoid
three variants resolving to the same handful of Day Profiles and
looking identical: `Active` is year-round `Regular Siesta Grow` (day),
`Slow` is year-round `Slow Siesta Grow` (day, the dimmer curve),
`Regular` sits between them structurally rather than in intensity - 3
periods, `Slow grow` week Jan-Feb, `Regular Siesta Grow` day Mar-Oct
(the actual growing season), `Slow grow` week again Nov-Dec - genuine
seasonal siesta with an off-season rest, not just a third intensity
level.

Live-verified every layer in the browser after a hard reload: Day
Curves list shows both Siesta curves with a visibly correct two-hump-
with-dip preview; Day Profiles' `Regular Siesta Grow` row's own
expanded chart shows the dawn ramp, plateau, quick natural dip
centered right around 15:00, second plateau, and smooth decline to
sunset - matching the spec closely with no sharp cliffs; Week/Month
tabs render all 6/12 new rows without errors; Year Profile `Regular`'s
own chart shows a genuinely natural-looking annual cycle (low in Jan/
Feb, rising through spring, peak in Jul/Aug, tapering through autumn)
built entirely from the Month layer; `Regular Siesta Grow` (Year) shows
the intended seasonal step - low/low/high plateau/low, distinctly
different from both `Active`'s flat-high and `Slow`'s flat-low
Siesta variants. No code changes - pure data population via the
existing CRUD routes, nothing to commit in git.

**Editor-mode border removed from Day Curves; Preview/Max/Plant/Total
added to Week/Month/Year Profiles (2026-09-15).** Two small UI fixes
requested right after seeing the populated data live.

1. Day Curves' chart showed a persistent amber border - the same
   border added earlier to distinguish Editor mode from Viewer mode,
   now permanently visible because Day Curves dropped its Viewer mode
   entirely (this file's own "Editor is now the only mode" entry
   above). With no Viewer left to contrast against, the border no
   longer communicated anything - just visual noise the user flagged
   ("з'явився якийсь жовтуватий бордер... потрібно прибрати"). Removed
   the `mode === 'editor'` border styling from
   `AquariumProfileChart.jsx`'s own outer `<div>` entirely, rather than
   just disabling it for this one caller - no other consumer
   (Day Profiles, Month, Year) ever passes `mode="editor"`, so nothing
   else was relying on it.

2. Week/Month/Year Profiles' own list tables had no `Preview`/`Max`/
   `Plant`/`Total` columns at all, unlike Day Curves/Day Profiles -
   asked for explicitly ("як в Day Profiles"). Added a new shared
   `AquariumHierarchyPreview.jsx` (200x30 thumbnail, same visual
   convention as `AquariumPowerCurvePreview.jsx`/
   `AquariumProgramPreview.jsx`) rather than a third bespoke component -
   it takes generic pre-resolved `{unit, totalW, plantW}` cells instead
   of raw curve points, since Week/Month/Year have no per-channel
   spectrum of their own to draw a color band from anyway (unlike the
   Day-level previews), so there was nothing band-specific left to
   duplicate per level. Month/Year already had a `dayCells()`-shaped
   helper for their own big chart (`AquariumLightControlMonthProfilesTab
   .jsx`/`...YearProfilesTab.jsx`) - reused directly for the new row
   preview, no new cell-resolution logic needed there. Week had no such
   helper yet (its own periods reference a `dailyProfileId` directly,
   no covering-period lookup needed) - added a small `weekCells()` (7
   fixed slots, Monday first). `Max`/`Plant`/`Total` columns read
   straight from each row's own already-cascaded `max_watts`/
   `plant_wh`/`total_wh` API fields - no client-side recomputation
   needed, unlike Day Profiles' own `rowMax` (which deliberately reads
   the raw curve peak instead of the channel-weighted field, for
   reasons specific to that level - Week/Month/Year's own `max_watts`
   is already a plain max with no such distortion to work around).
   `Plant` column only renders when `hasPlantChannels` (matching Day
   Profiles' own convention), so `columnCount` is computed once per
   tab and reused for every `colSpan`.

   Week Profiles tab had never received the `process` prop at all
   (`AquariumLightControlPanel.jsx` rendered it with no props, unlike
   every other tab) - it had no need for `mainChannels`/`maxPower`
   before this, having no chart of its own. Added `process={process}`
   at the call site and the same `mainChannels`/`maxPower`/
   `hasPlantChannels` derivation Month/Year already had.

   Live-verified all three tabs: Day Curves' chart has no border in
   either state; Week/Month/Year each show a correctly-shaped
   thumbnail per row (uniform weeks/months render as a flat line, the
   `Regular` Year row's own preview visibly shows the same seasonal
   step shape its big chart does); every expanded editor still renders
   at the correct column span with no layout break.

**Week Profiles' own expanded editor had no big chart at all
(2026-09-15 follow-up).** Missed in the round above - "Preview/Max/
Plant/Total in the LIST table" and "the big chart in the EXPANDED
editor" are two separate things, and only the former was in scope for
Week Profiles per the user's own literal wording ("в табличках" - "in
the [list] tables"). Month/Year's own expanded editors already had
`AquariumProfileChart`; Week's never did, and the user noticed
("Не бачу діаграми-графіка в розгортці Week Profiles"). Added it,
mirroring Month/Year's own placement (between the description
textarea and the weekday list): `totalUnits={7}`, `cellUnits={1}`,
`cells={weekCells(draft.periods, dailyProfiles)}`,
`formatUnitLabel={(u) => WEEKDAY_SHORT[WEEKDAYS[u % 7]]}` (cyclic mod
so the wrap-around edge label reads "Mo" again, same convention a
day chart's own midnight-wrap edge already uses), `majorUnits={[0..7]}`
(every day boundary - at only 7 units there's no need for the minor-
tick adaptive selection the day-granularity charts use). Live-verified:
expanding any week now shows the diagram, correctly rendering each
weekday's own assigned Day Profile as a step/line across the week.

**Found in the same verification pass, NOT fixed - flagging for the
user**: `Regular grow` (weekly_profiles id 9)'s periods no longer match
its own seed-time uniform assignment (`total_wh` now 1760Wh vs the
1893Wh every other tab/doc entry so far has recorded) - its own
`updated_at` is ~2.5 hours after creation, with Mon/Fri = Regular grow
but Tue/Wed/Thu/Sat/Sun scattered across Slow Siesta Grow/Rainy/
Tropic/Sunny. Not something this session's own tool calls did (no
Save was ever clicked on that row from here) - most likely someone
swapped days via the UI's own swap-arrows while exploring the new
Preview columns, then saved. Left untouched pending confirmation this
wasn't intentional, rather than silently reverting a possibly-real
edit.

**Removed Week Profiles' own "Days" column (2026-09-15).** The 7 small
circle badges it showed (one per weekday, filled if assigned) were
already fully redundant with the new `Preview` thumbnail right next to
it - user's own words: "Вона не несе змісту" (it carries no meaning).
Removed the header cell and the whole badge-rendering block from
`AquariumLightControlWeekProfilesTab.jsx`, and cleaned up what that
removal made dead rather than leaving it behind: the `dailyProfileName`
helper (only ever called from inside that block's own `title`
attribute) and the `BORDER_GREY` import (only used for the badges' own
circle border) both had no other callers left, so both are gone too.
`columnCount` dropped from 8/7 to 7/6 (with/without a Plant column) to
match one fewer header. Live-verified: the list goes straight from
Description to Preview now, and the expanded editor still spans the
full (now one-narrower) row with no layout break.

**Control tab: fixed Plant/Total column styling, added a live "today's
diagram" (2026-09-15).** Two asks in one message.

1. The trailing `Plant`/`Total` columns (the row's own REAL live
   output, `process.ts`'s own `setMetrics`) had `fontSize: '1.5rem'` +
   `lineHeight: 1.6`, visibly taller/more padded than every other value
   in the same row (`Max/Plant` next to them uses `1.25rem`, no
   `lineHeight` override) - user's own words: "вибиваються з стилів
   попередніх. Паддінги, висота." Normalized to `1.25rem` with no
   `lineHeight` override, keeping `fontWeight: 600` (the deliberate
   bold-for-live/regular-for-static distinction this row's own header
   comment already documents - only the SIZE/height was the actual
   inconsistency, not the weight).

2. Added the day diagram itself below the row, reusing
   `AquariumProfileChart` "exactly like Day Profiles, with the spectral
   band on top" (user's own words) - but driven by `GET /dmctw` rather
   than a Day Profile's own periods+curve, since whatever
   `activeType`/`activeId` actually is (could be any of the 6 levels)
   needs to first resolve down to a concrete per-minute per-channel
   output for TODAY specifically - `/dmctw` already does exactly that
   server-side (the same route `process.ts`'s own AUTO mode reads every
   tick), so this reuses it rather than re-implementing the
   Year->Month->Week->Day resolution client-side a second time. Cells
   are built straight from each `channelWatts` row: `totalW`/`plantW`
   are plain per-channel sums (no `channelWattsAtCell` needed - dmctw's
   own output already IS the per-channel breakdown, not a curve+period
   pair to resolve), and `mixCellColor`/`hexToRgb` were duplicated from
   `AquariumLightControlProgramsTab.jsx` for the color band, same
   "self-contained per-file widget" convention this file's own
   `periodAtMinute`/`channelWattsAtCell` duplication already
   established a few lines above. `smooth` reads `/dmctw`'s own
   returned `calcMethod` (the resolved level's real setting, not a
   guess). Refetched on mount and after either `commitProfile`/
   `commitWhDay` succeeds - the whole day's plan doesn't otherwise
   change tick to tick, unlike `metrics` (which already updates live
   over the WS `process` domain).

   Added a new `nowUnit` prop to `AquariumProfileChart.jsx` itself (not
   Control-tab-specific data massaging) - a single unit position drawn
   as a bold yellow (`#ffeb3b`) vertical line, `strokeWidth={3}`, full
   plot height including the band, on top of everything else. "Try
   3px" (user's own words) works out exactly right without any zoom-
   aware scaling the way the grid/period lines need (`pxPerUnit`) - the
   component's own `width = containerWidth * zoom` convention (its top-
   of-file comment) already guarantees 1 viewBox unit = 1 real CSS
   pixel at every zoom level, so a literal `strokeWidth={3}` is always
   exactly 3 real screen pixels. Fed from the process's live metrics
   `serverMinute` (2026-09-26 - was the browser's `useNow(60000)`,
   which drifted from the plotted power by the browser/server timezone
   difference; `process.ts` now publishes the exact minute it picked
   the `/dmctw` row with, plus `serverDate`, which also triggers a
   `/dmctw` refetch at the server's midnight). The same minute is shown
   as `HH:MM` left of the power numbers ("Server Time"). Server "now"
   depends on `.env` `TZ` - CORE AGENTS.md §84.

   **Control frame (2026-09-27).** Above the chart: one `.aq-control-
   frame` (2px border, 5px radius, `overflow: hidden`) wrapping a new
   control block + the chart's band + curve as one unit (the chart's own
   `mb-1` is zeroed inside it). Border/background are CSS variables
   (`--aq-frame-border`, `--aq-control-bg`) in the panel's `<style>`,
   left for the user to tune. The block is `data-coreui-theme="dark"` so
   CoreUI controls stay legible on it in either page theme. Two flex
   groups (2026-09-27): `.aq-control-left` (content width, hugs the left
   padding) and `.aq-control-right` (the rest, live power centered);
   grow factors 1 vs 1000 give the right group all spare width on a
   shared line, and when it wraps below on a narrow page both groups
   stretch to full width, contents centered. Content: `ModeBadge`, enlarged `NumericStepper` (CSS
   override via `.aq-control-stepper`, no CORE change) + "Wh/D", "Max
   plant/commonW", server clock with a blinking colon (regular weight),
   then the only bold values - plant/common power with a small "W" and
   dynamic 10-step icons (`AquariumPowerLevelIcons.jsx`: bulb filling
   with yellow, rays at full; sprout ring filling green bottom-to-top
   over a grey base). Level = `powerLevel(value, ceiling)`, ceiling =
   today's live peak shown in the same row (`liveMax.plant`/`.common`,
   "Max plant/commonW") - 100% = the most this day's plan actually
   reaches (user's choice, 2026-09-27); any non-zero power shows at
   least one step. Mode here is `ModeText` (bold text in the mode's
   color), not the badge; "Max ..." value uses the same muted label
   color as "Wh/D"/"Max" (so does the clock). Frame border set by the
   user: `2px solid #000000`, radius 7px. No sideways jitter in the
   centered row: `ModeText` is an inline-grid of all labels (width = the
   longest), the block uses `tabular-nums`, and each power number has
   `min-width: 4ch` (right-aligned) - otherwise 9.2 -> 12.5 W changed the
   row width and, being centered, shifted every item. Above the frame is now a single
   row, "Active Template: <Type+Template+Smooth group>  Fast Test:
   <duration+Test/Stop group>" (inline labels) - the old Mode/Total-Day/
   Max/clock/power cells were removed from it, their only home is the
   frame. `ModeText` is left-aligned in its fixed-width cell (width = MANUAL,
   the longest of AUTO/MANUAL/TEST/OFF) with tighter letter-spacing and
   `marginRight: -1.25rem`, so AUTO has no empty space on its left and
   little on its right.

   **Light power switch (2026-09-27).** A power-icon button, first in
   the Active Template input group (title "Power On/Off"; green = on,
   grey = off), toggles persisted
   `process.config.lightOn` (absent = on). Off silences AUTO only:
   `process.ts` skips the `/dmctw` fetch, all AUTO targets are 0, mode is
   reported as `"off"` (metrics + panel display line "OFF"). MANUAL (panel
   Button 2) and Test/Stop work in both states. Verified live: lightOn
   false -> mode "off", 0W; removed -> "auto", 55.8W. Power numbers' tooltips
   carry the share of today's peak: "Plant Power, 43%" / "Light Power,
   75%" (`powerTitle`, same 100% as the icons).

   **Period dividers (2026-09-27).** `/dmctw` now also returns
   `periods` (`{start,end}` minutes) of today's resolved Day Profile
   (empty for a bare Day Curve / Light Profile leaf); the Control tab
   passes them to `AquariumProfileChart`'s `periods`, which draws the
   same blue boundary lines as the Day Profiles tab.

   **Colors swapped globally (2026-09-27).** `ui/theme.js`:
   `TOTAL_POWER_COLOR` (sun yellow `#ffeb3b` - total power curve, the
   fill under it at `TOTAL_POWER_FILL_OPACITY`, and the Control tab's
   Light Power value), `NOW_LINE_COLOR` (red - the now / accelerated-test
   marker). Used by `AquariumProfileChart` and both row previews
   (`AquariumPowerCurvePreview`, `AquariumProgramPreview`) - change them
   there, not per component. `AquariumProfileChart`'s `topSeam` prop
   draws the band/curve seam line also along its top edge (Control tab:
   separates the control block from the band).

   Live-verified: with the actually-active profile (a constant
   `lightProfile`, WHDAY-scaled down to ~8.4W) the diagram correctly
   showed a flat near-baseline line - genuinely correct, not a bug,
   for a constant-type profile under a tight WHDAY budget. Temporarily
   switched Type/Template to `dailyProfile`/"Regular Siesta Grow" to
   confirm the interesting case: the two-hump Siesta shape, the color
   band, the green Plant line, and the yellow now-line all rendered
   together correctly, with the line's own position matching the
   system clock (~20:08 at verification time). Reverted the selection
   back to the original `lightProfile`/"Sunrise" afterward via the same
   UI controls, confirmed via a fresh screenshot that Max/Plant (35.0W/
   148Wh) and Total (8.4W) matched the pre-test values exactly.

**Split the shared chart into two independent-height blocks: curve and
band (2026-09-19).** `AquariumProfileChart`'s own band+curve used to
share one fixed total height (`CHART_TOTAL_HEIGHT`, then 196), split
proportionally - band got ~24%+2%gap, curve got the rest, ONLY when a
band existed at all. That meant a band-less chart (Day Curves, Week/
Month/Year Profiles) got a visibly taller curve than a banded one (Day
Profiles, Control tab), since the banded ones gave up part of the same
196px to the band - user's own words: "вони розділені процентним
відношенням по висоті... [зроби] одною висотою (в константі)".

Replaced with two genuinely separate `<svg>` elements stacked in the
same wrapper `<div>`, each its own fixed-height constant:
`CURVE_HEIGHT = 196` (unchanged value, now used by every consumer
unconditionally - the value that was already the band-less default, so
Day Curves/Week/Month/Year Profiles render byte-identical to before)
and `BAND_HEIGHT = 47` (its own constant, close to the old ~24%-of-196
proportional value, no longer computed as a fraction of anything).
`curveTop`/`curveHeight`/`bandGap` are gone entirely rather than kept
as vestigial always-zero variables - every internal Y coordinate that
used to be offset by `curveTop` is just `0` now, since the curve's own
`<svg>` starts fresh at its own top; the "gap" between band and curve
doesn't need to exist as internal spacing anymore since they're two
already-separate elements meeting at a literal `border-bottom` on the
band `<svg>` (the "invisible seam... just a border" the user asked
for). The band `<svg>` only renders at all when `cellColor` is passed
(`hasBand`), same as before - a curve-only consumer gets no second
element, not an empty one.

`hoveredIndex`'s own yellow period highlight and the `nowUnit` yellow
marker line used to be one shape each, spanning band+curve because
they lived in one shared canvas - now genuinely two separate elements,
so both needed their own copy in each `<svg>` for the visual effect (a
highlight/line reading as one continuous shape through the whole
chart) to survive the split unchanged ("жовтою заливкою при
наведенні... продублювати в обох графіках"). Factored into two small
render-helper closures (`hoverHighlight(blockHeight)`/
`nowLine(blockHeight)`) taking just the caller's own block height,
called once per `<svg>` rather than duplicating the JSX twice.

Editor mode (`mode="editor"`, Day Curves' own always-on mode) needed
one real logic change, not just a coordinate offset removal:
`wattsFromClientY`'s `rect = svgRef.current.getBoundingClientRect()`
now measures the CURVE svg specifically (the band, if any, is a
separate element `svgRef` was never attached to) - its own `rect.top`
is already the curve's local y=0, so the clamp bounds simplified from
`(curveTop, plotHeight)` to `(0, plotHeight)` and the denominator from
`curveHeight` to `plotHeight` (identical value now, but named for what
it actually is post-split).

`CHART_TOTAL_HEIGHT` was renamed `CURVE_HEIGHT` in the module's own
named export (`export { hexToRgb, CURVE_HEIGHT, BAND_HEIGHT }`) -
confirmed via grep first that no consumer across the plugin ever
imported it (all 6 tabs only import the default export), so the rename
carried zero risk to anything outside this one file.

Live-verified across every consumer with zero prop-API changes needed
(pure internal restructure): Control tab's banded diagram shows a
crisp border exactly at the band/curve seam (zoomed screenshot
confirmed the pixel row); hovering a Day Profile's own period row
lights up the SAME period in both the band strip and the curve below
it simultaneously; Day Curves (no band, editor mode always on) still
drags correctly - a clean single-cell spike appeared exactly where
dragged, Total recalculated live, reverted via Cancel and confirmed
via a fresh `GET /power-curves` that nothing was actually persisted;
Month/Week Profiles' own band-less big charts render unchanged at the
same full `CURVE_HEIGHT`.

**Two bugs from the split above, one root cause (2026-09-20).** User's
own reports right after using the split charts: (1) the yellow hover-
highlight in the band and curve diverged rightward across the day
axis instead of lining up, (2) the band/curve seam read visibly
lighter than the curve's own other divider lines. Both traced to the
same line: the seam had been implemented as a CSS `border-bottom` on
the band `<svg>`, not the SVG `<line>` the original single-canvas
divider always was. Under the app-wide `* { box-sizing: border-box }`
reset, a CSS border shrinks the element's own rendered content area
without shrinking `viewBox` - throwing off the 1-viewBox-unit = 1-CSS-
pixel mapping every coordinate in this component depends on, band-only,
by an amount that grows toward the right edge (exactly the divergence
reported) - and a solid CSS border has no `strokeOpacity` to match the
curve's own 0.3-opacity grid lines, reading solid/lighter by
comparison. `AquariumPowerCurvePreview.jsx` already hit this exact bug
class once (its own doc comment: "user found this by toggling the
[border-box] reset in devtools and watching the gap disappear") -
same fix here: replaced the CSS border with a real `<line>` at
`y={BAND_HEIGHT}`, same `stroke`/`strokeWidth={pxPerUnit}`/
`strokeOpacity={0.3}` as every other divider in the curve below it,
and added `boxSizing: 'content-box'` to both `<svg>`s defensively (the
same precedent) even though neither carries a border going forward.
Live-verified: zoomed on the hover-highlight's own right edge (21:00-
22:30 period, the far end of the day - worst case for a growing
divergence) and confirmed band/curve highlight edges land on the exact
same pixel column; the seam now visually matches the curve's own other
grid lines.

**Smooth/Raw indicators + "Max Total Wh" safety ceiling (2026-09-19).**
Three requests bundled into one round: a read-only Smooth/Raw badge in
more places (no new logic - `calc_method` already existed), a new
per-profile "Max Total Wh" computed/cascaded value shown alongside the
existing MPT triple, and Control tab behavior for when the active
template can't reach the current WHDAY.

*Smooth/Raw indicator* - a plain `CBadge` (`info` for `smooth`,
`secondary` for `raw`) reading each row's own already-existing
`calc_method`, added to: Control tab (right after Template), and each
of the 5 list tables (Year/Month/Week/Day Profiles, Day Curves) right
after Preview. `lightProfile` (Spectrum Profiles) has no `calc_method`
column at all (constant, not a curve) - Control tab's own badge slot
renders `-` for that type, and Spectrum Profiles' own table gets no
Smooth/Raw column.

*"Max Total Wh"* - migrations/018_add_max_total_wh.sql adds a nullable
`max_total_wh real` to all 6 profile tables, computed/cascaded by
`mpt.ts` using the exact same bottom-up two-phase convention as the
existing Max/Plant/Total triple (`Mpt` interface gained a 4th field;
`recalcAndCascade`/`storeMpt`/`loadMptById` all extended in lockstep -
no separate parallel mechanism). Semantics: the largest WHDAY a
profile could absorb via UNIFORM scaling before any one enabled
channel would clip against its own `maxPowerWatts` and distort the
relative spectrum - i.e. the same hardware clamp `process.ts`'s own
AUTO/MANUAL branches already silently apply per channel
(`Math.min(targetW, channel.maxPowerWatts)`), solved in reverse for
"how far can the whole profile scale up together". Three genuinely
different computations depending on the level (`AGENTS_TO_DO.md`
2026-09-19's own words: "рахуємо незалежно, чи є спектральний
темплейт, чи немає, просто інший розрахунок"):
- `lightProfile`/`dailyProfile` - both have a real per-channel
  spectrum, so the binding constraint is whichever (channel, minute)
  sits closest to its own `maxPowerWatts` ceiling: minimum of
  `channel.maxPowerWatts / channelWatts` across every enabled channel
  (and, for `dailyProfile`, every minute of the curve) with nonzero
  watts. `lightProfile` is a constant profile, so this is one ratio,
  not a per-minute scan.
- `dailyCurve` - no channel/spectrum data exists at this level at all,
  so the ceiling instead comes from the process's own AGGREGATE
  channel-max ceiling (sum of every enabled channel's own
  `maxPowerWatts`) against the curve's own raw peak Watts - `mpt.ts`'s
  `computeDailyCurveMpt` gained a `mainChannels` parameter it never
  needed before, and now also computes the curve's own raw Wh
  (Watts x hours summed, matching the UI's own pre-existing
  `computeTotalWh`) purely as an internal step - `totalWh` itself
  stays `null` at this level as before (no Plant-aware breakdown
  exists here), only `maxTotalWh` is new.
- `weeklyProfile`/`monthlyProfile`/`yearlyProfile` - `aggregateMpt`
  gained a 4th reduction alongside the existing max/day-weighted-
  average ones: a plain MINIMUM across children's own `maxTotalWh`
  (nulls skipped, not treated as 0), NOT a day-weighted average like
  Plant/Total. WHDAY is one persistent process-config dial, not reset
  per day (`AGENTS.md` section on WHDAY, above) - so a container is
  only ever as safe as its single tightest child, no matter how many
  days the rest of the container spans.

Formula verified by hand against live API responses (not just eyeball-
plausible): `light_templates` "Blue Sky" (50W, spectrum
`[40,40,40,10,5,10,70,0]`, Blue channel capped at 15W) - Blue draws
35W at 70%, the tightest channel (ratio 15/35 ≈ 0.4286), native
`total_wh` 2100 → expected `max_total_wh` 900, API returned exactly
900 after a PATCH-triggered recompute. `power_curves` "Default"
(93.5W peak, no spectrum) - aggregate channel ceiling 110W, ratio
110/93.5 ≈ 1.1765 → API returned 581.32. Cascade-to-parent and the
MIN-aggregation were both confirmed live too: the Day Profile
"Regular" (references Blue Sky) picked up a reduced `max_total_wh`
after Blue Sky's own recompute; a Week Profile referencing several Day
Profiles (only some already recomputed post-migration, the rest still
`null`) correctly took the MIN of only the non-null ones rather than
treating the unset ones as a binding zero.

*Display* - Control tab's "Max/Plant" became "Max/Plant/Total" (third
value is `max_total_wh`, labeled "Total" for brevity in the compact
triple, each of the three values carries a `title` tooltip spelling
out what it actually means); the 5 list tables gained a "Max Total"
column right after their own existing "Total"; Spectrum Profiles
(which previously had neither) gained both a new "Total" and "Max
Total" column, both after "Power".

*Control tab over-budget behavior* - when the active template's own
`max_total_wh` is less than the current WHDAY: the Total/Day input is
deliberately left enabled (the user's own target value stays visible
and editable, the hardware clamp already prevents any actual harm) but
gets a color-changing CSS blink (a local `aq-overbudget-blink` class/
keyframes scoped to this one component, not the header's own opacity-
only `wem-blink-ring` - a real color change reads as "this value is
wrong", not just "this is live"); a `CAlert` appears below the diagram
explaining which template/value is the actual ceiling - deliberately
`color="warning"`, not `"danger"` (the user's own words: "пояснити
користувачу м'яко"/"explain to the user gently" - this is a soft
constraint notice, not a data error).

Live-verified end to end in the browser after rebuilding `api`+`ui`
and applying migration 018 via `migrate-extra`: Control tab with Day
Profile "Default" active and WHDAY=600 showed the "Smooth" badge,
"93.5W/96Wh/167Wh", a red-blinking Total/Day input, and a warning
`CAlert` reading "The selected template can't reach a Total/Day of
600Wh - its own maximum is 167Wh before the spectrum would shift.
Choose a different template, or lower the Total/Day target." Also
checked Day Profiles/Day Curves/Week Profiles/Month Profiles/Spectrum
Profiles tables - every new column matched the API's own values
exactly (cross-checked via direct `curl`).

**Polish round + a page-width bug traced into CORE (2026-09-19).**
Six items, two of them ("Total 494Wh vs Max Total 89Wh looks wrong",
"Control tab's lines don't match the Day Profile") turned out to be
correct-by-construction rather than bugs - documented here so the next
person (or session) doesn't re-litigate the same math:

- The "Default" Day Profile assigns Light Profile "Moonlight" (spectrum
  88.89% on the Blue channel, capped at 15W) to the period 0:00-8:45,
  which happens to cover its own curve's actual peak (93.5W at 8:00).
  At that minute Blue alone would need ~83W - the single tightest
  (channel, minute) all day (ratio 15/83≈0.18), which is exactly what
  `max_total_wh`'s own formula is defined to surface (item 5 from the
  prior round's own worked example - "короткочасний максимум... не
  можемо піднімати наш total"). Verified the exact number (89.18) by
  hand against the raw curve/spectrum data independently of the code.
- Control tab's red/green lines are `/dmctw`'s own real, WHDAY-scaled,
  per-channel-clamped output (by design - AGENTS_TO_DO.md 2026-09-15's
  own spec for this diagram), not a copy of the reference curve shape
  Day Profiles' own preview shows. Confirmed live: at WHDAY=50 (within
  the template's own 89Wh ceiling) the rendered shape's own proportions
  matched the native curve exactly (checked two sampled minutes' own
  ratio, 8:00 vs 17:15, 1.73:1 both places); only at WHDAY=600 (6.7x
  over budget) do per-channel clamps distort relative peak heights -
  a real consequence of hardware clamping, not a rendering bug, and the
  exact scenario item 7's own warning banner already exists to explain.
  Not the same bug as 2026-09-15's ProgramsTab fix (that one summed
  weighted channel Watts instead of using the curve's own raw value for
  a REFERENCE line; Control tab's line is deliberately the real,
  clamp-affected value).

The other four were real, smaller UI items:
- "Smooth/Raw" column header shortened to "Smooth" everywhere (Control
  tab + the 5 list tables) - `calc_method`'s own two values were never
  ambiguous once there's a colored badge either way.
- Day Curves (the only one of the 6 profile tables with its own
  `step_minutes`) gained a "Step" column right after "Smooth".
- Month Profiles' own "Periods" column was a full comma-joined summary
  (`1: Regular grow, 2: Fast grow, ...`) - now just `m.periods.length`,
  full detail moved to the cell's own `title` tooltip instead of being
  removed outright.
- A real page-width bug, traced to `rasbora` CORE (not this
  project): `ProcessesTable.jsx`'s own expanded-row cell had no width
  ceiling on whatever Panel it renders, so this project's own widened
  Month/Year Profiles tables (10 columns after this week's "Max Total"
  work) could inflate the whole Processes page - identical root cause
  to this file's own "Power Curves polish: Editor width/scroll fix"
  (2026-09-04) entry above, just one level further out (CORE's own
  table, not this project's). Fixed in `rasbora`'s own AGENTS.md
  (section 78) and repo, not here - see that entry for the full
  writeup; only noted here because the SYMPTOM was reported against
  this project's own Month Profiles tab.

Rebuilt `ui` (bundles both repos' source via `additional_contexts`)
after each of the two rounds of changes above. Live-verified all four
UI items in the browser (Control tab, Day Curves, Month Profiles, Week
Profiles) and the CORE fix via a before/after `body.scrollWidth`
check (see `rasbora` AGENTS.md section 78 for the numbers).

Committed separately in both repositories (this one and `rasbora`),
neither pushed.

**"Common vs Plant" split for Max and Max Total (2026-09-19).** User's
own realization after living with the previous two rounds' Max/Total/
Max Total additions: `total_wh`/`plant_wh` (native energy, Wh/day)
were already split common-vs-Plant since migration 013, but `max_watts`
and `max_total_wh` never were - a Plant-heavy setup could see its own
overall peak/ceiling but never its own Plant-only peak/ceiling
specifically, "ми губимося" (we lose track).

*Backend* - migrations/019_add_plant_max_columns.sql adds
`plant_max_watts`/`plant_max_total_wh` (nullable, same "computed and
cascaded on save" idiom as every MPT column before it) to all 6
profile tables. `mpt.ts`'s `Mpt` interface gained both fields:
- `plantMaxWatts` mirrors `maxWatts` but for Plant-flagged channels
  alone - a constant profile's own single instantaneous value
  (`maxWatts * plantSpectrum/100`) for `lightProfile`, or a running
  max of per-minute Plant-channel-watts-sum for `dailyProfile`
  (tracked in the SAME per-minute loop that already computes
  `plantWh`/`scaleHeadroom`, no second pass). `dailyCurve` has no
  spectrum awareness at all, so it stays `null` (matches `plantWh`'s
  own existing convention there). Aggregates the same way as
  `maxWatts` (plain MAX across children).
- `plantMaxTotalWh` is NOT an independently-solved ceiling - WHDAY is
  one single global dial, there's no separate "Plant-only" scale
  factor to compute - so this is just the SAME `scaleHeadroom` ratio
  `maxTotalWh` already uses, applied to `plantWh` instead of `totalWh`
  (`plantWh * scaleHeadroom`). Aggregates like `maxTotalWh` (MIN across
  children, not a weighted average - same "WHDAY isn't reset per day"
  reasoning).

Verified independently by hand for "Blue Sky" (87.5W,
`[22.857,40,22.857,5.714,2.857,5.714,40,0]`% spectrum, only channel 0
- Plant 1, 25W cap - is Plant-flagged and enabled): plant channel watts
= 87.5*0.22857 = 20.0W exactly, matching the API's own
`plant_max_watts: 20`; `plantWh` (480) * `scaleHeadroom` (0.42857, the
same Blue-channel constraint `max_total_wh` already used) = 205.71,
matching `plant_max_total_wh: 205.71428` exactly.

*Tables* (5 list tables + Spectrum Profiles) - the standalone "Plant"
column is gone; Max/Total/Max Total cells now show `common/plant` when
the process has an enabled Plant channel AND the row's own plant value
isn't `null` (Day Curves' own plant fields are always `null` - no
spectrum awareness at that level - so its own cells fall back to a
single value automatically, no special-casing needed). A tiny
`formatSplit(common, plant, hasPlantChannels, unit, digits)` helper is
duplicated per file (this plugin's own established "self-contained
widget" convention - every list tab already duplicates its own small
render helpers rather than sharing an import).

*Control tab* - the old "Max/Plant/Total" triple (added two rounds
ago) is gone, replaced by a genuinely different value: confirmed
directly with the user (AskUserQuestion) that "Max" here should be the
LIVE peak Watts today - i.e. read straight off the already-fetched
`/dmctw` rows (WHDAY-scaled AND hardware-clamped), not the static
per-template ceiling the tables show. `liveMax` (`useMemo`, derived
from the existing `dayCells`) is just `Math.max` over the day's own
`totalW`/`plantW` arrays - no new fetch, no backend change needed here
at all. Shows as a single "Max" stat when the process has no Plant
channel, or "Max Plant"/"Max Common" side by side when it does. The
old `computeMaxPlant()`/`maxPlant` (native, unscaled Max/Plant/
maxTotalWh) stays exactly as it was - it's still the thing the over-
budget blink/warning check (`overBudget = whDay > maxPlant.maxTotalWh`)
reads, just no longer rendered as its own header value.

Verified live: `liveMax` (11.6W Plant / 31.4W Common at the process's
own current WHDAY=200) matched a fully independent Python recompute
from raw `/dmctw` JSON to the third decimal. Existing rows not yet
re-saved since migration 019 correctly show a single value (their own
new `plant_max_watts`/`plant_max_total_wh` are still `null`, same
"nullable until next save" convention as every prior MPT migration);
already-cascaded rows (e.g. "Regular", touched earlier this session)
show the full split immediately, and the split survives aggregation up
through Week Profiles too (confirmed live).

Rebuilt `api` (migration + row-type changes) then `ui` (table +
Control tab changes) separately, live-verified each. Committed in
`rasbora-aquarium` only this round (no CORE changes needed), not
pushed.

**Total was an idealized ceiling, not what actually gets delivered -
`Total <= Max Total` wasn't structurally guaranteed (2026-09-19).**
Live report right after the round above: "Total - кількість світла за
день в темплейті" (Total = the amount of light per day, full stop) /
"Total не може бути більшим за Max Total... або рівним, якщо в
темплейті є макс пік = 100%" - a real invariant, not a preference. The
previous rounds' own `totalWh`/`plantWh` were computed by summing each
channel's *native, unclamped* Watts (`spectrum% * curvePower`, no
`Math.min` against that channel's own `maxPowerWatts`) - if a channel's
own native demand already exceeded its own cap at some (channel,
minute), `totalWh` silently counted more energy than that channel
could ever really deliver, while `maxTotalWh` (computed from the
SAME clamp-aware `scaleHeadroom` ratio) came out lower - an idealized
number compared against a realistic one, so the "ceiling" could read
below the "current amount," backwards from how a ceiling should work.

Fix: `totalWh`/`plantWh` (and the new `plantMaxWatts`) are now built
from each channel's own Watts CLAMPED to its own `maxPowerWatts`
first, in `computeLightProfileMpt`/`computeDailyProfileMpt` - this is
the REAL deliverable energy at native scale, matching what
`process.ts`'s own AUTO/MANUAL clamp would actually put out. Once
`totalWh` is itself clamp-aware, `scaleHeadroom` (`cap / clampedWatts`)
is ALGEBRAICALLY guaranteed >= 1 for every channel (a clamped channel
has `clampedWatts === cap`, giving exactly 1; an unclamped one has
`clampedWatts < cap`, giving > 1) - `maxTotalWh`/`plantMaxTotalWh`
(`totalWh * scaleHeadroom`) can therefore never come out below their
own native totalWh/plantWh again, satisfying the invariant by
construction rather than by a floor/clamp bolted onto the OUTPUT.
`computeDailyCurveMpt` got the same treatment against the process's
own aggregate channel-max ceiling (clamp each curve point to that
aggregate BEFORE integrating) for full consistency, even though this
level's own ceiling is generous enough in practice that it was already
reported as "looking correct."

One place needed a SEPARATE fix: `AquariumLightControlProgramsTab.jsx`
(Day Profiles) computes its own row-level `totalWh`/`plantWh`
CLIENT-SIDE (`computeProgramMetrics`) instead of reading the server's
already-fixed `total_wh`/`plant_wh` - deliberately so, since the same
function also drives the still-unsaved draft editor's own live preview
(AGENTS_TO_DO.md's own "Sum of every channel's own Watts... 'Total' now
means the REAL commanded total" comment, 2026-09-15/2026-09-01), which
has no saved row to read from yet. This client-side twin needed the
identical clamp added by hand to stay consistent with its own server
counterpart - caught live (the table showed a stale, still-unclamped
Total next to an already-fixed Max Total from `mpt.ts`, the exact
"ceiling below current" symptom this whole round exists to fix) before
committing.

Verified for three distinct cases, hand-checked and live in the
browser: exact equality when a channel is precisely at its own cap
("Default" 335.36/335.36, "Regular" 755.34/755.34 - Blue Sky's own
Blue channel is the binding constraint in both), and a genuine `<`
with real headroom otherwise ("Misty" 792/1508.57). Existing rows not
yet re-saved since this fix correctly still show their own pre-fix
value until their next save (e.g. "Fast grow" showed 1012/397 - stale
- until resaved, then 1012.09/1012.09) - same "nullable/stale until
next save" convention every MPT-column migration in this project has
used from the start, not a new gap. Not addressed: a day-weighted
AVERAGE of children's own totalWh isn't guaranteed to stay under a
plain MINIMUM of their own maxTotalWh at the three container levels
(weekly/monthly/yearly) in every possible mix of children - the
leaf-level invariant doesn't automatically lift through those two
different aggregation rules; flagged in `mpt.ts`'s own header comment,
not fixed here since it wasn't what was reported.

Rebuilt `api` then `ui`, live-verified. Committed in
`rasbora-aquarium` only, not pushed.

**The flagged gap above got flagged again, immediately, with a concrete
repro (2026-09-19, fourth "Total <= Max Total" round) - fixed for
real this time.** User audited Total/Max Total across all six tables
with worked examples and caught two genuinely different things tangled
together, which is exactly why "systematize, unify, fix" was the ask
rather than another one-off patch:

1. Day/Week/Year Profile rows showing EXACT EQUALITY (e.g. "Default"
   335.36/335.36) with no channel visibly "at 100%" in the constituent
   Spectrum Profile's own row - not a bug: the "Default" Day Profile
   pairs the low-power "Moonlight" Light Profile (tiny own
   `base_power_watts`) with the "Default" curve's own daytime peak: a
   channel's REAL Watts at any moment is `spectrum% * CURVE power`, not
   `spectrum% * that profile's OWN base_power_watts` - so a profile
   that looks perfectly safe checked alone (as a bare `lightProfile`)
   can still clip a channel once paired with a much higher-power curve
   in a `dailyProfile`. This constraint is structurally invisible from
   the Spectrum Profile's own row - confirmed by hand-recomputing
   "Default"'s own tightest (channel, minute) independently of the
   code, landing on the exact same 335.36. Week "Default" and Year
   "Active Grow" merely propagated this one child unchanged - not
   separate instances of anything.
2. Month "April" showing genuine `Total > Max Total` (957.86 > 408.21,
   the "flagged but not fixed" gap from the entry above) - this WAS
   the real bug. Traced to its own single child, Week "Regular grow",
   which mixes 7 different Day Profiles of very different tightness:
   `totalWh` aggregated as a day-weighted AVERAGE across those 7 while
   `maxTotalWh` aggregated as a plain MINIMUM - two rules that don't
   compose. `aggregateMpt` now aggregates `totalWh`/`plantWh` the same
   way `maxTotalWh`/`plantMaxTotalWh` already do (plain MIN, no day-
   weighting) at all three container levels. This is provably safe for
   ANY mix of children, not just the ones tested: every child `i`
   already satisfies `total_i <= maxTotal_i` (the same invariant one
   level down); let `j = argmin(maxTotal)`; then `min(total) <=
   total_j <= maxTotal_j = min(maxTotal)` - unconditionally. Confirmed
   live: resaving the 7 underlying Day Profiles (2 of them, "Tropic"/
   "Sunny", were themselves stale from 2026-09-13, predating even last
   round's leaf-level fix) brought Week "Regular grow" into compliance
   (957.86/408.21 -> 187/436.33), which cascaded automatically into
   Month "April" (957.86/408.21 -> 187/436.33) with no separate fix
   needed there. Also found and fixed the same staleness in Month
   "December" (own 3 mixed periods, another pre-existing stale row).

No new code for case 1 (it was already correct); `aggregateMpt`'s own
MIN-not-average change is the complete, structural fix for case 2 -
covers every container row in the dataset, not just the one reported,
since the proof holds for any child mix. A few more rows in the demo
dataset are still stale from before ANY of today's rounds (e.g. Month
"TEST", untouched since 2026-09-13) and will self-correct on their own
next save, same as every prior MPT-column migration.

Rebuilt `api` then `ui`, live-verified end to end across Month/Week/
Day Profiles. Committed in `rasbora-aquarium` only, not pushed.

**Control tab diagram shape mismatch, real root cause found (2026-09-19,
fifth round on this feature area) - the user had reported this exact
symptom twice before ("Total 494/Max Total 89Wh" round, then the
six-table audit round) and both times it was dismissed as "just WHDAY
clamping, not a bug" - wrong both times.** Selecting Day Profile
"Default" in the Control tab rendered visibly jagged/angular red-green
lines, while the same "Default" row's own diagram in the Day Profiles
tab renders smooth, rounded bell-shaped humps for the identical curve.

Root cause: two DIFFERENT smoothing pipelines were feeding
`AquariumProfileChart.jsx`'s identical bezier-smoothing code with
data at wildly different granularity. Every leaf tab (Day Curves/Day
Profiles) feeds it one cell per RAW CURVE POINT (`cellUnits =
curve.step_minutes`, e.g. every 15/30/60 minutes) - few, widely-spaced
anchors, so the component's own quadratic-bezier-through-midpoints
smoothing has real corners to round, producing the rounded bell shape.
The Control tab instead fed it `dmctw.rows` - a dense 1440-per-minute
grid, ALREADY piecewise-LINEAR (`sampleCurveAtMinute`'s own "smooth"
mode is plain linear interpolation between the curve's raw
breakpoints) - into the SAME bezier smoother. With anchors only 1
minute apart, a bezier curve spanning 1-2 minutes can't undo a sharp
turn that the earlier linear pass already baked in at the ORIGINAL,
much-wider-spaced breakpoint; the visual result faithfully retraces
the linear polyline's own sharp corners instead of the rounded shape
the same curve gets everywhere else. Confirmed side by side with
screenshots of both tabs before touching any code.

(Superseded 2026-10-05: `chartCells` are now the cells `rows` are
sampled FROM, clamped, and the chart draws the identical curve - see
"Curve model - one shared definition" below. History follows.)

Fix: `dmctw.ts`'s `computeDmctw()` now returns a SECOND representation
alongside `rows` - `chartCells`/`chartCellUnits` (new `DmctwChartCell`
type), built by a new `chartCellsFor()` helper directly from the
already-resolved leaf shape (`ResolvedDay`), at that leaf's own native
breakpoint granularity: a curve's own `points` (`cellUnits =
curve.step_minutes`) for `flat`/`spectrum` kinds, or a single
whole-day cell (`cellUnits = 1440`) for `constant` (a Light Profile
selected directly - genuinely flat all day, no shape to distort).
Values are WHDAY-scaled (`* whCoefficient`, same coefficient `rows`
already uses) but deliberately left UNCLAMPED - mirroring the leaf
tabs' own long-established convention (`AquariumLightControlProgramsTab.jsx`'s
"totalW is the curve's own raw value... NOT a per-channel-weighted
sum", 2026-09-15) of showing the intended shape rather than a
hardware-clamped one. `rows` itself is untouched and stays the correct
source for actual hardware output (`process.ts`'s AUTO branch) and for
`liveMax`'s own real-achievable-clamped-peak numbers (Max Plant/Max
Common) - those two needs are genuinely different from the diagram's
own, which is why they now have two separate representations instead
of one being stretched to serve both. `AquariumLightControlPanel.jsx`
gained a `chartCells` memo (mapping `dmctw.chartCells` through the
same `mixCellColor` the old `dayCells` used, for the band) and now
passes `cellUnits={dmctw.chartCellUnits}`/`cells={chartCells}` to
`AquariumProfileChart` instead of the old `cellUnits={1}`/`cells=
{dayCells}` - `dayCells`/`liveMax` themselves are unchanged.

Verified live for both requests in the original ask: (1) shape now
matches Day Profiles tab's own "Default" diagram exactly (rounded
three-hump bell curve, not jagged); (2) confirmed WHDAY-responsiveness
by typing 200 into Total/Day - Max Plant 25.0W->11.6W, Max Common
55.0W->31.4W, chart peak visibly shrank in lockstep, same rounded
shape preserved; also confirmed for a Week Profile ("Default", which
happens to resolve every weekday to the same underlying Day Profile) -
identical numbers at the same WHDAY, and the diagram correctly
switched to a staircase (`buildRawPaths`) since that particular
resolved day's own `calc_method` is "raw", proving `chartCellsFor`
correctly follows whichever leaf the container resolves to, not a
fixed shape.

**Item 3 - "why doesn't the peak touch exactly 100% when Total/Day is
set to the template's own maximum" - analyzed, NOT fixed (a design
tradeoff, not a bug), with a live-proven root cause going one level
deeper than the user's own hypothesis.** The user suspected this was a
PARENT/CONTAINER-aggregation problem (Week/Month/Year's own
`max_total_wh` being a MIN across all children, not specifically
today's own child). That effect is real (see the MIN-aggregation round
above) but testing proved a MORE FUNDAMENTAL mismatch exists even for a
bare LEAF Day Profile with no container involved at all: setting
Total/Day to "Default"'s own reported `max_total_wh` (335Wh) produced
Max Common = 49.5W, not the chart's own 55W ceiling (`maxPower`, the
Y-axis 100% line) - a 90%, not 100%, fill. Repeating the identical test
through a Week Profile that resolves to the same "Default" day for
today produced the identical 49.5W - confirming the container-
aggregation effect wasn't even the active cause in this particular
case; the leaf-level mismatch alone fully explains the gap.

Why: `scaleHeadroom` (the ratio `max_total_wh` is built from,
`mpt.ts`) is defined as `min` over every (channel, minute) pair of
`channel.maxPowerWatts / clampedWatts` - it finds the SINGLE tightest
channel at its own tightest minute and scales the WHOLE DAY uniformly
until THAT ONE channel just touches ITS OWN individual cap. The
chart's Y-axis ceiling (`maxPower` in `AquariumLightControlPanel.jsx`)
is the SUM of every enabled channel's own cap instead - a different
number entirely. These two ceilings only coincide in the special case
where the profile's own spectrum happens to drive EVERY channel to its
own cap AT THE SAME MINUTE - not true for "Default" (its channels peak
at different times/proportions per the curve+spectrum combination) and
not generally true for any realistic multi-channel spectrum design.
Setting WHDAY any higher than `max_total_wh` doesn't fix this either -
it just starts clamping the tightest channel below what
`whCoefficient` intended, at which point Max Common CAN reach the full
55W (observed at WHDAY=450, well past 335) - but by then the shape
itself is already distorted (over-budget), which is the state the
warning banner exists to flag, not a state to target for "100%."

Two genuinely different fixes exist, not layered - a choice between
them, not a bug to close by picking one:
1. Redefine the chart's Y-axis ceiling to be a LIVE "today's own peak
   achievable Total" instead of the fixed system-wide `maxPower` sum -
   would make the peak touch 100% by construction at the right WHDAY,
   but directly contradicts `AquariumProfileChart.jsx`'s own deliberate
   design choice ("Y axis: fixed system ceiling... never auto-scaled to
   the data's own peak... comparing REAL levels between templates only
   works if the ceiling never moves") - every other tab's own chart
   would need the identical trade-off applied consistently, or Control
   tab's diagram would stop being visually comparable to theirs (the
   very thing this round's item 1 fix was about preserving).
2. Leave `maxPower` as the fixed system ceiling and treat "100% fill"
   as achievable only for profiles whose spectrum design happens to
   balance every channel's own load simultaneously - not generally true,
   and not something `mpt.ts`'s `max_total_wh` was ever designed to
   guarantee (it guarantees per-channel safety, not aggregate-ceiling
   attainment). For containers specifically, ALSO surface a second,
   informational LIVE number - "today's own achievable ceiling" -
   computed via the identical `scaleHeadroom` logic but restricted to
   whichever single child `/dmctw` actually resolves for today, shown
   alongside the container's own persisted (MIN-across-all-children,
   day-agnostic) "Max Total" - would explain the CONTAINER-specific
   layer of the gap without touching the persisted number's own safety
   guarantee (WHDAY is one persistent slider, not reset per day, so the
   persisted ceiling must stay the safe minimum across every child it
   could ever apply to).

Not implemented pending a decision - option 1 is a one-line
`maxPower` change with a real regression risk to cross-template
comparability; option 2 is additive (a new read-only number, no
existing behavior changes) but doesn't make the peak touch 100% either,
just explains why it doesn't for containers specifically. Left as
documented analysis per the user's own request ("розпиши, що нам
заважає це зробити і як це можна фіксати" - describe what's blocking
this and how it could be fixed) rather than picking one unilaterally.

Rebuilt `api` (no image rebuild needed - `plugins/` is a `:ro` bind
mount into the api container, `docker restart` alone picks up `.ts`
changes) then `ui`, live-verified end to end. Committed in
`rasbora-aquarium` only, not pushed.

**Round 7 (2026-09-20) - proactive conflict detection, four-part plan
agreed with the user, step 1 implemented.** Following the item-3
analysis above, the user proposed catching the underlying "invisible
clipping" problem at EDIT time instead of only seeing its effect
postfactum in a smaller Max Total: (1) live per-period validation in
Day Profile's editor, blocking Save and blinking the offending
selector; (2) cascading that check up through `mpt.ts`'s existing
`recalcAndCascade`/`findParents` machinery so parent Week/Month/Year
templates and their own periods surface the same warning, with row-
level table highlighting and a per-tab error-count badge; (3) the
Processes list's own Status column showing Warning when the ACTIVE
template resolves to a conflict today (not for conflicts elsewhere in
the library - confirmed with the user: "Турбуємо користувача тільки
тоді, коли він такий темплейт застосовує"); (4) a dynamic Y-axis
ceiling for Control tab's own diagram ONLY (`referenceCeiling =
nativePeak × (maxTotalWh / totalWh)` - the native channel-sum peak since
2026-10-19, see "recalcAll" below; i.e. the native curve peak
scaled by `scaleHeadroom` - touches 100% by construction at WHDAY =
the ACTIVE leaf's own `max_total_wh`, computed from whichever specific
leaf `/dmctw` resolves for today, not a container's own MIN-aggregated
number). The user also confirmed period-editing forms (which have a
ceiling that shifts every time a period is added/removed) should NOT
dynamically rescale - a static dashed reference line instead, to avoid
jarring redraws; only Control tab's own diagram rescales.

Step 1 (Day Profile period validation) implemented and live-verified:
`AquariumLightControlProgramsTab.jsx` gained `findClippingPeriods`
(periods, curve, mainChannels, profilesById) - for each period, checks
every enabled channel against every curve point inside `[start, end)`
at NATIVE (pre-WHDAY) scale: `spectrum%/100 * curve.powerWatts >
channel.maxPowerWatts` flags that period as clipping. Only the curve's
own points need checking (not a full 1440-minute scan) since period
boundaries are always rounded to a multiple of the curve's own
`step_minutes` (`moveBoundary`/`PeriodStartInput`'s `roundToStep`) -
they land exactly on a breakpoint, and linear/raw interpolation
between two breakpoints never exceeds the greater of its two endpoints.
`renderEditor` computes `clippingPeriods` (a `Set` of period indices)
alongside the existing `metrics`; `renderPeriodRow` wraps the period's
Light Profile `<CFormSelect>` in a `div` carrying a new `aq-clip-blink`
class (same real color-changing box-shadow keyframe animation as
Control tab's own `aq-overbudget-blink`, just a second, identically-
patterned local `<style>` block - no shared CSS module) whenever its
own index is in the set; the Save button gets `disabled={... ||
clippingPeriods.size > 0}` plus an explanatory `title`.

Live-verified by deliberately constructing a clipping combination:
switched "Default" Day Profile's curve to "High Light" (peak 120W) and
its first three periods' Light Profile to ones with a high Blue-channel
spectrum (e.g. "Blue Sky", 40% on the 15W-capped Blue channel - clips
at any curve value above 37.5W, and "High Light" crosses that at
minute 420 already) - the three affected periods' selectors showed the
red ring (confirmed both visually and via
`getComputedStyle(el).boxShadow` mid-animation, since a static
screenshot can catch the keyframe's transparent phase and look like
nothing happened), the two evening periods (curve near zero there)
correctly showed no ring, and the Save button's `disabled`/`title`
reflected the block. Cancelled without saving - "Default"'s own stored
values (335Wh/91Wh) confirmed unchanged afterward.

Steps 2-4 (cascade+migration+UI highlighting, Process Status, dynamic
Control-tab ceiling) not yet implemented - next up per the agreed
sequence (2 depends on 1; 4 is independent; 3 depends on 1-2).

Rebuilt `ui` only (pure frontend change, no `api`/migration involved
yet), live-verified. Committed in `rasbora-aquarium` only, not
pushed.

**Round 7 step 2 (2026-09-20) - cascaded conflict propagation +
migrations run through a SEPARATE one-off container, not
`node-pg-migrate`.** Live-verifying step 1 surfaced a mechanical detail
worth recording: this project's own `migrations/*.sql` are NOT run by
`node-pg-migrate` (that's core's own `apps/api/migrations`, a different
directory) - they're applied by the `migrate-extra` one-off container
(`docker-compose.yml`), plain `psql -f` over every `.sql` file in
order, EVERY time it runs (no tracking table - "fine for a handful of
seed files", relies on every migration being idempotent, e.g. `ADD
COLUMN IF NOT EXISTS`). It only runs when explicitly invoked (`docker
compose up migrate-extra`), NOT on every `api` container restart like
`node-pg-migrate` is - a new aquarium migration needs that explicit
step, restarting `api` alone (enough for a `.ts` change, since
`plugins/` is bind-mounted) does nothing for schema changes.

Migration 020 (`has_conflict boolean`, `conflict_periods jsonb`) added
to `light_programs`/`weekly_profiles`/`monthly_profiles`/
`yearly_profiles` (not `power_curves`/`light_templates` - see below).
`mpt.ts` gained a parallel `Conflict` computation, wired into the SAME
`recalcAndCascade` loop that already recomputes MPT on every save
(`computeConflict`/`storeConflict` alongside `computeMpt`/`storeMpt`,
same bottom-up `LEVEL_INDEX` ordering already guaranteeing a child's
own fresh value exists before its parent reads it):
- `computeDailyProfileConflict` - server-side twin of
  `AquariumLightControlProgramsTab.jsx`'s own `findClippingPeriods`
  (identical criterion, identical "only the curve's own points need
  checking" reasoning).
- `computeWeeklyProfileConflict`/`computeContainerConflict` - containers
  don't recompute anything of their own, a period simply INHERITS
  whichever conflict status its referenced child already has stored.
- `dailyCurve`/`lightProfile` never get a `has_conflict` column at all
  (`CONFLICT_CAPABLE` - only the four period-bearing types) - they have
  no periods of their own to violate, only ever a period's *reference*,
  and a bare reference to one of those two types (monthly/yearly
  periods can point directly at either) never itself flags a conflict -
  same scope `mptForPeriod`'s own `ContainerPeriod["type"]` already has
  (dailyProfile/weeklyProfile/monthlyProfile only), not a new gap this
  widens.

Live-verified via direct PATCH against `/light-programs/1` ("Default"):
swapping in "High Light" (peak 120W) + "Blue Sky" (40% Blue-channel
spectrum, clips above 37.5W on the 15W-capped Blue channel) flagged
`has_conflict: true, conflict_periods: [0,1,2,3,4]` immediately, and
cascaded correctly through Week "Default" (all 7 weekdays), Month
"Default" (its own period 0), Year "Default" (its own period 0) in one
request. Reverting the PATCH back to the ORIGINAL curve/periods kept
`has_conflict: true` - not a bug: "Default"'s own real, unmodified
design already has a genuine native-scale clip on all 5 periods (same
`total_wh === max_total_wh` exact-equality case the "channel's REAL
Watts is spectrum% x CURVE power" trap has documented since the very
first "Total <= Max Total" round - this feature simply makes that
long-standing, previously-invisible characteristic visible for the
first time instead of leaving it to only show up as a smaller Max
Total).

UI: all four list tables (`AquariumLightControlProgramsTab`/
`WeekProfilesTab`/`MonthProfilesTab`/`YearProfilesTab`) get
`<CTableRow color={row.has_conflict ? 'warning' : undefined}>` (same
convention core's own Devices table uses for its overdue-row
highlight). Week/Month/Year editors' own period-template `<CFormSelect>`
gets a static danger ring (`boxShadow: '0 0 0 2px var(--cui-danger)'`,
NOT the `aq-clip-blink` animation Day Profiles' own live check uses -
first attempt used a plain `backgroundColor` on the wrapping `div`,
which sits BEHIND the `<select>`'s own opaque background and never
shows at all, caught live via `getComputedStyle`/screenshot before
committing) when the referenced child already has `has_conflict: true`
- reporting an INHERITED conflict, not catching one being introduced
live, hence no blink. `AquariumLightControlPanel.jsx`'s own tab bar
gained a `conflictCounts` map (fetched fresh on every tab switch, same
"a handful of profiles" no-caching philosophy `dmctw.ts`'s own header
comment already uses) rendering a red `CBadge` count next to whichever
of the four period-bearing tabs' icon+label has any conflicted rows -
confirmed live matching the API's own per-table conflict counts exactly
(Year 2/Month 2/Week 2/Day 1).

Rebuilt `api` then `ui`, live-verified end to end (including running
`migrate-extra` explicitly for the new columns). Committed in
`rasbora-aquarium` only, not pushed.

**Round 7 step 4 (2026-09-20) - Control tab's dynamic Y-axis ceiling,
independent of steps 2-3.** `resolveDay` (`dmctw.ts`) now carries
`leafType`/`leafId` through every recursive weekly/monthly/yearly hop
unchanged (each level just returns its own recursive call's result,
already reaching the leaf) - which SPECIFIC dailyCurve/lightProfile/
dailyProfile row today's own resolution bottomed out at. A new
`referenceCeilingFor()` reads that ONE leaf's own already-cached native
`max_watts`/`total_wh`/`max_total_wh`/`plant_*` columns and computes
`maxWatts * (maxTotalWh / totalWh)` (the native peak scaled by the
exact same `scaleHeadroom` ratio `max_total_wh` is built from - uniform
scaling preserves proportions, so the new peak is exactly that product)
- deliberately NOT the container's own persisted MIN-aggregated-across-
ALL-children number, a different, more conservative quantity per the
"Item 3" analysis two rounds up. Exposed as `DmctwResult.referenceCeiling
{ common, plant }`. `AquariumLightControlPanel.jsx`'s Control tab chart
uses `dmctw.referenceCeiling.common ?? maxPower` (falling back to the
fixed system aggregate only when unresolved) as its own `maxPower` -
scoped to Control tab ONLY, every other tab keeps the fixed ceiling for
cross-template comparability, per the user's own explicit choice.

Live-verified: at Total/Day = "Default" Day Profile's own reported
Max Total (335.36Wh), Max Common read exactly 49.5W with the curve's
own peak touching the very top pixel of the chart - confirmed at 200Wh
(well under) the same peak sat visibly lower against the SAME fixed
ceiling, proving it doesn't just self-normalize. `mpt.ts`'s own
`TABLE_BY_TYPE` (already exported) reused directly, no new export
needed for this step.

**Round 7 step 3 (2026-09-20) - Processes list Status shows Warning for
the ACTIVE template specifically, not the library.** User's own
resolution of the pending design question: "Турбуємо користувача тільки
тоді, коли він такий темплейт застосовує" (only bother the user when
they actually apply such a template) - library-wide conflicts stay
visible only via the tab badges/row highlights from step 2, never
promoted to this process's own Status.

`/dmctw`'s route handler (api.ts) extended to also look up the ACTIVE
`(activeProfileType, activeProfileId)` row's own `max_total_wh`/
`has_conflict` (a DIFFERENT lookup than step 4's `referenceCeiling` -
this is whichever row the user actually selected, container or leaf
alike, not necessarily today's resolved leaf) and returns `overBudget`/
`activeHasConflict`/`warning = overBudget || activeHasConflict`.
`dailyCurve`/`lightProfile` never have `has_conflict` (`CONFLICT_CAPABLE`,
now exported from `mpt.ts` for this reuse) - selecting one of those two
directly can never itself be "a conflicting template" in this sense.

`process.ts`'s existing AUTO-mode `/dmctw` fetch (already there for the
real per-minute channel targets) now also reads `warning` and calls
`apiClient.setWarning(process.id, profileWarning)` right alongside the
existing `apiClient.setCritical(...)` call - the SAME generic Status-
column mechanism (`processes.warning` column, `RowStatusBadge`'s own
`rowColor` reading straight off it) every other process kind already
uses, no new registry needed. Deliberately gated to AUTO mode only -
MANUAL mode drives channels from a flat `activeTemplate` lightProfile
selection entirely outside the Season hierarchy/WHDAY concept this
warning is about, so it clears there instead of showing a stale value.

Control tab UI: a NEW `activeHasConflict` (client-side, reading
straight off whichever list `listForType(activeType)` already fetched -
no extra request) drives its own independent blink (Template selector,
reusing `aq-overbudget-blink`) and its own `CAlert`, DISTINCT from the
existing `overBudget`/Total-Day pair - the two conditions are unrelated
(a conflict exists at native scale regardless of WHDAY) and can be true
independently or together.

Live-verified via the running UI (no synthetic PATCH needed once
`process.ts` was wired up): switching Control tab's active template to
"Default" (dailyProfile, `has_conflict: true`) flipped the Processes
list's own Status badge to "Warning" (row tinted) even with Total/Day
at 100Wh (nowhere near the 335Wh over-budget threshold) - confirming
the two conditions are genuinely independent - and the Template
selector blinked with its own dedicated alert message underneath.
Reverting to "Active Grow" (no conflict) brought Status back to "OK"
within one orchestrator tick. Caught one process-order mistake before
this: restarted `api`+`orchestrator` for the backend change but forgot
`ui` still needed its own rebuild for the frontend half - the blink/
alert silently did nothing until that rebuild ran, worth remembering
for any future step split across containers again.

All four steps of the proactive-conflict-detection plan (AGENTS_TO_DO.md
2026-09-20 analysis + user's own two comments) are now complete,
committed separately, and live-verified.

**Round 8 (2026-09-20) - five cosmetic polish items, all UI-only (no
new backend fields, everything reuses data already fetched).**

1. Editor footers (all four period-bearing tabs) - a red, single-line
   conflict summary (period start-end times for Day Profiles, weekday/
   day/mm-dd labels for Week/Month/Year) sits LEFT of Save/Cancel,
   CSS-truncated (`text-truncate`, `flex: 1 1 auto`/`minWidth: 0`) - "if
   it doesn't fit, only show the first few" turned out to need no JS
   logic at all, plain CSS text-overflow does exactly that. Required
   restructuring each footer's outer flex row from `justify-content-
   end` to a two-group layout (message first, then an `ms-auto`-pushed
   group holding the existing Plant/Total/Save/Cancel cluster) so the
   message can grow/truncate while the button group stays pinned right
   regardless of whether the message is even present.
2. Removed the Periods count column from Month/Year Profiles list
   tables (Week never had one - always exactly 7 fixed weekday slots,
   nothing to count; Day Profiles doesn't either) - `summary` (the
   existing hover tooltip listing every period) moved onto the Preview
   cell instead of being deleted outright. `columnCount` (colSpan for
   the placeholder/editor rows) decremented from 9 to 8 in both files.
3. Small row-preview thumbnails - `AquariumProgramPreview.jsx` (Day
   Profiles) and `AquariumHierarchyPreview.jsx` (Week/Month/Year,
   shared) now draw 1px blue period-boundary lines FIRST (so the red/
   green curve lines layer on top, matching the big
   `AquariumProfileChart`'s own z-order), skipping the very first
   boundary (always sits at unit 0) - same convention as the big
   chart's own `periods.slice(1)`. Boundary units differ per level:
   Day Profiles reuses its own already-sorted `sortedPeriods` directly
   (curve's own `start` minute); Week is simply `[1,2,3,4,5,6]` (one
   cell per weekday, fixed); Month/Year needed a new `periodStartUnits`
   helper converting each period's own `startDay`/`dayOfYear` into the
   SAME 0-based `unit` space `dayCells()` already uses for the curve
   itself, so the lines land exactly on the real boundaries even though
   `cells` is a per-DAY expansion (many cells can share one period).
4. Week/Month/Year editors' own periods tables now use the identical
   two-column split Day Profiles' own editor already had (`colSize =
   ceil((N[+1])/2)`, column-major, no header row - self-evident from
   the inputs themselves). Month/Year keep the "+1 for the trailing Add
   Period slot, landing as column 2's own last item" version (variable-
   length lists); Week uses the plain half-split with no +1 (always
   exactly 7 periods, no add/remove UI exists for it).
5. Every Max/Total/Max Total (or "Power" for Spectrum Profiles, that
   level's own different label for the same `base_power_watts`
   concept) cell across all SIX list tables (Day Curves/Spectrum
   Profiles/Day/Week/Month/Year Profiles) gained an explanatory
   `title` tooltip - leaf-level wording ("this profile's/curve's own
   native power/energy") vs. container-level wording ("the tightest
   child... a minimum across children, not an average") to match each
   level's own real MPT semantics (mpt.ts's own header comment), not a
   single generic string copy-pasted six times.

Rebuilt `ui` only (pure frontend, no `api`/migration/process.ts
involved). Live-verified all five items in the browser, including a
direct `document.querySelectorAll` check of `<line>` counts per small
preview (Day: 4 for a 5-period row; Week: 6 for every row, fixed;
Month/Year: 0 for single-period rows, matching counts for multi-period
ones) rather than eyeballing 1px lines at thumbnail scale. Committed in
`rasbora-aquarium` only, not pushed.

**Round 9 (2026-09-20) - six more cosmetic items, again UI-only.**

1. Every Max/Total/Max Total (or "Power") cell's `title` (Round 8 item
   5) covered the WHOLE cell with one combined string describing both
   the common and plant values together. Now `formatSplit(common,
   plant, hasPlantChannels, unit, digits, commonTitle, plantTitle)` (all
   six files' own copy) returns JSX - two independent `<span
   title=...>` elements, one per value, joined by a bare `/` - instead
   of a formatted string, so hovering "25.0W" only ever shows that
   value's own explanation, never the "80.0W" next to it. No `cursor`
   CSS added anywhere - `title` alone never changes it, and the user
   was explicit the column must stay the plain default/pointer cursor.
2. Year Profiles' 366-unit (day-of-year) axis had `minorCandidates=
   [1,5,10,30]` - at this chart's own fixed, non-zoomable width, 30-day
   minor gridlines get picked, landing at flat multiples of 30 (day 30,
   60, 90...) which do NOT correspond to real calendar month boundaries
   (months are 28-31 days), so the gray gridlines drifted further from
   the diagram's own blue period-boundary lines (built from real
   `dayOfYear(...)`, not a flat interval) every month - by December,
   several days apart. Root-caused via live A/B: expanded "Regular" (12
   real months) and "TEST" (mixed Day/Week/Month periods) and
   screenshotted the axis labels directly, confirming they read things
   like "01/01, 01/31, 03/01, 04/30..." - NOT real month starts. Fixed
   by replacing the quarterly-only `majorUnits` with a new
   `MONTH_START_UNITS = Array.from({length:12}, (_,m) => dayOfYear(m+1,
   1)-1)` (all 12 REAL month starts, always) and narrowing
   `minorCandidates` to `[1,5,10]` so 30 can never be picked again -
   `majorUnits` is a plain explicit array (not an interval to scan),
   so every major gridline is now a real month start BY CONSTRUCTION,
   at any width. Month Profiles' own chart was checked and confirmed
   immune (its axis unit IS one real day over 31 units - no interval
   ambiguity possible), so the fix is scoped to Year Profiles only.
3. Week Profiles' own big chart had no `periods` prop at all (unlike
   Day/Month/Year's own big diagrams) - added
   `periods={draft.periods.map((p,i) => ({start: i, end: i+1}))}` (one
   weekday per unit slot, no real-calendar conversion needed here) so
   it now draws the same 1px blue divider lines between weekdays.
4. Turned out to be the SAME symptom as item 2, not a separate bug -
   Month/Year period widths were already correctly proportional to
   real start-to-start duration (`AquariumProfileChart`'s own `x =
   unit/totalUnits * width` linear mapping); the "all equal width"
   impression was the misleading 30-day-flat gray gridlines suggesting
   uneven periods were secretly uniform. Confirmed resolved by item 2's
   fix without any separate width-computation change - re-verified live
   post-rebuild on both "Regular" (12 near-equal ~30-day months, blue
   lines now land exactly on the gray month gridlines) and "TEST" (4
   quarterly periods of genuinely different Day/Week/Month duration,
   ~90-92 real days each - also now aligned).
5. Week Profiles' own periods form (plain flex-row `<div>`s, not a
   `<CTable>` like Month/Year/Day) had no `hoveredPeriod` state at all
   (confirmed via grep before starting - zero matches, unlike the other
   three tabs). Added the identical `{id, index}`-shaped state +
   `onMouseEnter`/`onMouseLeave` pattern, wired `hoveredIndex` into the
   big chart. A plain background-color highlight alone turned out
   invisible in practice - the row's own `<CFormSelect>` has an OPAQUE
   background covering most of the row's width (the exact same reason
   `referencedConflict`, just above it in the same file, already uses a
   box-shadow ring instead of a plain background) - so the highlight is
   background-color PLUS a 3px left accent border (`var(--cui-info)`,
   matching the diagram's own boundary-line color), always reserving
   the 3px (transparent when off) so hovering never shifts row width.
6. Month/Year's own two-column periods tables used `<CTable hover>`,
   which applies hover-highlight to EVERY `<CTableRow>` in the body
   uniformly with no per-row opt-out - since the trailing "Add Period"
   button lives in a real `<CTableRow>` in the same `<CTableBody>` as
   the actual period rows, it lit up on hover too, which reads as a
   loose/broken button rather than a period row. Fixed by removing the
   blanket `hover` prop from both `<CTable>`s in each file and instead
   driving each REAL period row's own `active={hoveredPeriod?.id ===
   id && hoveredPeriod?.index === i}` off the SAME `hoveredPeriod`
   state that already drives the diagram's highlight (`active` is an
   established convention already in this codebase - e.g. the "New
   program" placeholder row's own bare `<CTableRow active>`). The Add
   Period row has no `onMouseEnter` setting `hoveredPeriod`, so it can
   never receive `active`, by construction - no special-casing needed.

Rebuilt `ui` only. Live-verified all six items in the browser (Year
Profiles' "Regular" and "TEST" gridline alignment via `zoom`
screenshots pre/post rebuild; item 1's per-span titles + `cursor: auto`
via a direct DOM query on a Month Profiles row rather than eyeballing
tooltips; items 5/6 via hover screenshots on Week/Month/Year). Caught
and fixed one thing live that the initial code read alone hadn't
surfaced: Week Profiles' first hover-highlight attempt (plain
background only) was genuinely invisible on screen despite being
correctly wired - only found by actually hovering and zooming into the
row, not by re-reading the diff.

**ДОДАТКОВО (2026-09-20) - two more small items, appended by the user
straight into this file's own `!!! ДОДАТКОВО` block right after Round
9's six-item list, both live-verified after the SAME rebuild.**

1. The periods-form hover highlight (item 5/6 above, Week's own new
   background+border pair and Month/Year's `active`→inline-style swap)
   used a plain gray (`--cui-tertiary-bg`/CoreUI's own `active` gray) -
   switched all three files to `rgba(255, 193, 7, 0.18)` background +
   `var(--cui-warning, #ffc107)` left-border-accent (Week only - Month/
   Year's own `<CTableRow>` background swap didn't need a matching
   border, cell padding alone was already visible), the SAME token
   `AquariumProfileChart.jsx`'s own diagram highlight uses (`fill=
   "var(--cui-warning, #ffc107)"` at 0.3 opacity over a BLACK
   background) - a much lower 0.18 alpha here keeps it a legible pale
   wash rather than a near-opaque block against these tables' WHITE
   background, so the two read as "the same yellow" despite the
   different backing color.
2. `AquariumProfileChart.jsx`'s outer scroll container had a hardcoded
   `title="Scroll to pan"` regardless of whether panning was actually
   possible - only true when `zoom` (default 1 for every consumer
   except Day Curves/Day Profiles, which offer a zoom selector) makes
   `width = containerWidth * zoom` wider than the container itself.
   Changed to `title={zoom > 1 ? 'Scroll to pan' : undefined}` -
   Week/Month/Year Profiles (never pass `zoom` at all) now never show
   it; Day Curves/Day Profiles only show it once the user has actually
   zoomed in past 1x.

Rebuilt `ui` only. Live-verified via a direct
`document.querySelectorAll('[title="Scroll to pan"]').length === 0` at
default zoom, plus hover screenshots confirming the amber wash on
Week/Month/Year period rows. Committed in `rasbora-aquarium` only,
not pushed.

**Round 9 correction (2026-09-20) - the user rejected the commit above
("жахливий коміт. Хоч видаляй") after re-testing: items 2/4 (gridline
alignment) were NOT actually fixed, item 4's own width-by-type claim
was never real, and two of the round's OWN new features (yellow row
highlight, "Scroll to pan" removal) had their own bugs. Seven items,
all root-caused via live DOM measurement this time (`elementFromPoint`,
computed styles, exact `x1` coordinates) instead of eyeballing
screenshots - the earlier round's mistake, twice: once trusting a
screenshot where the diagram's OWN hover state had already expired
between actions, once concluding "width already proportional" from a
demo template that happened to have near-equal real gaps rather than
constructing a deliberately UNEQUAL one.**

1. Year Profiles gridline "fix" from the previous round only changed
   `majorUnits` (12 real month starts, each getting a text label) -
   `minorCandidates=[1,5,10]` was still there, drawing its OWN flat-10-
   day-interval gridlines that still don't correspond to real months
   AND still gaining a text label each - so the axis now had 12 real
   month labels PLUS ~36 flat-interval ones overlapping into the
   unreadable mess the user saw, and the 10-day lines were the ones
   still visibly misaligned. Root-caused this time via a real DOM
   measurement (`document.querySelectorAll('line[stroke=...]')`,
   comparing exact `x1` floats) rather than a screenshot glance.
   Fixed by SEPARATING the two roles `majorUnits` used to conflate:
   `AquariumProfileChart.jsx` gained a new `unlabeledUnits` prop (plain
   gridlines, no `<text>`, excluded from the `minorUnits` scan same as
   `majorUnits` already was) - Year Profiles now passes the ORIGINAL
   sparse quarterly array back into `majorUnits` (4 readable labels,
   unchanged from before Round 9) and all 12 real month starts into
   `unlabeledUnits` (unlabeled ticks, exactly where the blue period
   lines are), and drops `minorCandidates` entirely - there is no flat
   interval that means anything on a real calendar, so this axis has
   none anymore. Re-verified via the same DOM measurement: all 11
   period-boundary `x1` values now equal their corresponding gridline
   `x1` exactly (not approximately - identical floats), December
   included.
2. "Періоди мають однакову ширину" (Year AND, newly reported this
   round, also Month) turned out to be a REAL bug this time, not a
   perception issue - previous round's live test used the "TEST" demo
   template's own quarterly-spaced periods (~90 days apart regardless
   of type) and wrongly concluded from that alone that width-by-type
   already worked. Root cause, found by constructing a genuinely
   UNEQUAL test case (a 1-day period immediately followed by a
   7-day one) and reading the rendered `<line>` `x1` values directly:
   `x = unit/totalUnits * width` was ALWAYS correct (confirmed: a
   1-day and a 7-day period DID render at a 1:7 pixel ratio when their
   real start-day gap was actually 1:7) - the bug was entirely in
   `addPeriod()`'s own DEFAULT for the new period's start, a flat `+1`
   day regardless of the PREVIOUS period's own `type`. Since a period's
   end is always implicitly the next period's own start (documented,
   intentional), picking "Week" (or Year's own "Month") for a period
   never had any visible effect UNLESS the day number was ALSO hand-
   edited after clicking Add Period - which nothing in the UI hints at
   needing. Fixed in both `AquariumLightControlMonthProfilesTab.jsx`
   and `AquariumLightControlYearProfilesTab.jsx`: `addPeriod()` now
   advances by the PREVIOUS period's own type-implied span (Day: +1,
   Week: +7, Year's own Month: jumps to the 1st of the NEXT real
   calendar month via `dayOfYear`, not a nominal +30) instead of a
   flat +1 - still just a smarter DEFAULT, direct day-number edits
   after the fact still override it same as before. Verified live via
   `HTMLSelectElement`'s native setter + `dispatchEvent` (clicking a
   real `<select>` via automated pixel coordinates proved unreliable -
   two clicks landed on "Add Period" instead of the dropdown) - setting
   a period's type to Week then adding the next period correctly
   jumped 7 real days (10/01 → 10/08).
3. Week Profiles' new hover highlight had a visible "shadow" artifact
   on its left edge - traced to the `rounded` class (border-radius on
   all 4 corners) forcing the browser to blend the straight `borderLeft`
   color INTO the curved corner, rendering as a soft gradient smear
   rather than a clean edge. Dropped `rounded` - no rounding was doing
   anything useful on a plain borderless flex row anyway.
4. Day AND Month Profiles' own yellow highlight (Round 9 items 5/6's
   own fix) turned out completely invisible in practice, despite the
   underlying state/logic being genuinely correct - confirmed via
   `getComputedStyle`: the `<tr>` DID have the correct
   `rgba(255,193,7,0.18)` background, but every `<CTableDataCell>`
   inside it painted its OWN opaque white background on top, a plain
   HTML table rendering quirk (row backgrounds only show through where
   cells don't have their own). The FIRST live check of this session
   (an early zoom screenshot) had actually shown a genuine, if faint,
   difference - but that was CoreUI's own `active` prop, which the
   Round 9 commit had already replaced with the (invisible) custom
   background before this correction round started. Fixed by moving
   `backgroundColor` onto every individual `<CTableDataCell>` in each
   period row instead of the parent `<CTableRow>`, in
   `AquariumLightControlMonthProfilesTab.jsx`,
   `AquariumLightControlYearProfilesTab.jsx`, and - never touched by
   the original item 6 fix at all, this round found it missing there
   too - `AquariumLightControlProgramsTab.jsx` (Day Profiles), which
   still had the blanket `<CTable hover>` (highlighting its own Add
   Period row) AND no visible highlight of its own on real rows either.
   All three now use the identical per-cell-background pattern.
5. The conflict-period footer messages across all four tabs ("Day
   Curves" has none - single-value cells, nothing to conflict) read
   "Conflicting periods: day 1" with zero explanation of what was
   actually wrong. Reworded per level: Day Profiles (the only level
   with a REAL native clip check, `findClippingPeriods`) now reads
   "Templates can't deliver requested power at: ..."; Week/Month/Year
   (which only ever INHERIT a conflict from whichever child template a
   period references) now read "Referenced templates/profiles can't
   deliver requested power on/at: ...".
6. `AquariumProfileChart.jsx`'s own `containerWidth` state defaulted to
   a hardcoded `900` and only got corrected inside a plain `useEffect`,
   which fires AFTER the browser's first paint - any container that
   isn't ~900px wide visibly snapped to its real width one frame later
   on every expand, the "малюється, потім підганяється FIT" jump.
   Swapped to `useLayoutEffect`, which runs synchronously after DOM
   mutations but BEFORE that paint - the correct width is already in
   place by the time anything reaches the screen.

Rebuilt `ui` only. Live-verified every item via direct DOM
measurement/computed-style checks rather than screenshot eyeballing
this time, specifically because that was the failure mode of the
rejected commit - exact `x1` coordinate comparisons for item 1 (all 11
period boundaries now match their gridlines exactly, not
approximately), a deliberately unequal 1-day/7-day test case for item
2 (not the demo template's own near-equal quarterly spacing),
`getComputedStyle` on both the `<tr>` and its `<td>` children for item
4 (caught the row-vs-cell painting quirk that a screenshot alone read
as "still broken"), and native `HTMLSelectElement` setter +
`dispatchEvent` instead of pixel-coordinate clicks for the dropdown
interactions that kept missing their target. Committed in
`rasbora-aquarium` only, not pushed.

**Round 9 correction 2 (2026-09-20) - two more items from the same
correction round, found after the commit above: the border accent
added for Week Profiles' own row highlight was itself the wrong fix
(not just visually rough - the user wanted it gone entirely, matching
Day/Month Profiles' plain background-only look), and a genuinely new
bug: changing the diagram zoom selector was shifting OTHER elements on
the page.**

1. Week Profiles' hover highlight still had a 3px left border after
   the previous correction (added specifically because a plain
   background alone didn't show through `<CFormSelect>`'s own opaque
   one) - removed entirely per the user's explicit ask ("має бути так,
   як в Day/Month Profiles формі"). Replaced with the SAME per-element
   approach Day/Month/Year already use for their own table cells: the
   weekday label `<span>` and the select's own wrapper `<div>` each
   get the amber background directly (the wrapper also gained a small
   permanent `p-1` - without it, zero padding around the select left
   nothing for the background to show through, mirroring exactly why
   CoreUI's own table cells already have padding that makes THEIR
   highlight visible without needing a border).
2. Changing the diagram zoom selector (Day Curves/Day Profiles' own
   `Fit`/`2x`/`4x`/`8x`/`16x`) was shifting OTHER columns in the SAME
   list table by a few pixels every time. Root cause: every consumer
   embeds `AquariumProfileChart` inside a `<CTableDataCell
   colSpan={...}>`, and that `<CTable>` uses the browser's default
   `table-layout: auto` - even though the chart's own `overflow-x:
   auto` correctly CLIPS its wide zoomed `<svg width={...}>` at paint
   time, the table's auto-layout algorithm still uses that SVG's full
   intrinsic width as a signal when computing how much of the table's
   (unchanged) total width each OTHER column should get - so the
   "Total"/"Max Total"/etc. headers visibly shifted despite the table
   itself never changing width. `contain: 'layout'` (CSS Containment)
   was tried first and measured, via `getBoundingClientRect`
   before/after a zoom change, to have LITERALLY NO effect - table
   auto-layout's own sizing algorithm doesn't appear to honor CSS
   containment for this. What worked (also measured: the same column's
   `left` delta went from ~-4.8px to exactly `0`): `width: '1px'` +
   `minWidth: '100%'` on the chart's own container, the well-known
   "make a box ignore its own content's intrinsic size for an
   ancestor's layout purposes, while still rendering full-width"
   trick - explicit `width` overrides the box's reported preferred
   size (now ~1px regardless of how wide the SVG inside actually is),
   `minWidth: 100%` re-stretches it to the real available width at
   paint time.

Rebuilt `ui` only. Verified item 2 via `getBoundingClientRect` on the
"Total" table header before/after a scripted zoom-selector change
(exact px deltas, not a screenshot glance) - `contain: layout`'s own
failure was caught the same way, before it got committed as a false
fix. Committed in `rasbora-aquarium` only, not pushed.

**Round 9 correction 3 (2026-09-20) - Week Profiles' own periods table
still didn't match Month/Year after two rounds of hand-tuning (border
removed, but a bloated conflict-ring "shadow" and a different row
height remained) - the user's own instruction this time was direct:
stop approximating, reuse Month/Year's ACTUAL styles wholesale.**

Two prior attempts had built Week's own periods list as plain flex
`<div>`s, manually reproducing padding/background/box-shadow to LOOK
like Month/Year's own `<CTable small borderless>`/`<CTableRow>`/
`<CTableDataCell>` rows - each attempt introduced its own new
divergence (a border accent, then a bloated conflict ring from added
padding interacting with the box-shadow ring, plus a different overall
row height from CoreUI's own table-cell padding never being exactly
reproduced by hand). Converted `renderWeekdayRow` in
`AquariumLightControlWeekProfilesTab.jsx` to use the literal same
`<CTable small borderless>`/`<CTableRow>`/`<CTableDataCell>` structure
Month/Year's own `renderMonthPeriodRow`/`renderYearPeriodRow` use,
cell-by-cell (weekday label cell, Day Profile select cell with the
SAME unpadded conflict-ring wrapper `<div>`, swap-up/down button cell)
- not a lookalike copy, the actual same DOM nodes and CSS classes, so
row height and the conflict ring's own proportions are now identical
BY CONSTRUCTION rather than by careful hand-matching. `IconButton`
usage also switched from `center` (a Week-specific vertical-centering
prop, unnecessary once the buttons sit in normal table-cell flow) to
plain `variant="ghost"`, matching Month/Year's own icon buttons
exactly.

Rebuilt `ui` only. Live-verified via direct DOM measurement - a
zoomed screenshot of the conflict ring around a hovered "Regular"
Week Profile's Monday-Sunday rows shows the ring hugging the select
tightly (no bloat), and `getBoundingClientRect().height` on a Week
period row vs. a Month period row both measured exactly `39` (px) -
genuinely identical, not just visually close. Committed in
`rasbora-aquarium` only, not pushed.

**Round 10 (2026-09-21) - Week/Month/Year Profiles' own big diagram
and small row Preview were drawing a red/green "curve" that never
meant anything at that level, per the user's own AGENTS_TO_DO.md
write-up ("Криві потужності тут не мають змісту, так як прив'язані
до Day Profiles, які тут змінюються в періодах") - removed the curve
entirely and, freed of the label-width constraint that curve's own
per-cell resolution used to justify, switched Year/Month to dense
1-per-unit gridline labels matching Day Profiles' own convention.**

1. **`AquariumProfileChart.jsx` gained a `showCurve = true` prop.**
   When `false`: `totalAnchors`/`totalPaths`/`plantAnchors`/
   `plantPaths` all collapse to empty/no-op (skipping the `cells`-
   driven anchor math entirely) and the JSX `<g clipPath>` block that
   draws the red Total / green Plant paths is omitted outright - every
   axis/gridline/period-line feature is untouched, only the curve
   itself disappears. `cells`/`maxPower`/`showPlantLine` become
   meaningless when `showCurve={false}` and callers now omit them.
2. **`AquariumHierarchyPreview.jsx`** (the Week/Month/Year small
   200x30 row-preview from Round 8 item 3) had its own local
   `buildPaths()` curve-drawing logic deleted entirely - it now takes
   only `{totalUnits, periodStarts}` and renders nothing but the blue
   period-boundary `<line>`s on a black background.
3. **Root cause the curve was actively misleading, not just
   redundant:** at Week/Month/Year level, a "cell" was never a real
   time-of-day sample - `dayCells()`/`weekCells()`/`yearCells()` (one
   per tab) each resolved a day/weekday/month slot to its covering
   period's child template and read ONE flat `total_wh / 24` average
   for that whole slot. The result only ever changed value at a
   period's own boundary (the same boundary the blue line already
   marks) while LOOKING exactly like Day Profiles' own genuine
   per-minute shape. All three `*Cells()` functions - their only
   caller - were deleted from `AquariumLightControlMonthProfilesTab
   .jsx`, `AquariumLightControlYearProfilesTab.jsx`, and
   `AquariumLightControlWeekProfilesTab.jsx`; each tab's big-diagram
   `<AquariumProfileChart>` call dropped `cells`/`maxPower`/
   `showPlantLine`/`cellUnits`/`smooth` and added `showCurve={false}`.
   `maxPower` (the curve's own Y-axis ceiling) was confirmed dead
   everywhere it was removed - `hasPlantChannels` was confirmed still
   genuinely used (Max/Total/Max Total column titles) and kept as-is.
4. **Year Profiles' dense month labels.** Previously split into a
   sparse `majorUnits` (4 quarterly `mm/dd`-format labels) plus an
   `unlabeledUnits` (8 unlabeled real month-start ticks, Round 9
   correction's own fix) specifically because `mm/dd` labels ("01/01")
   were too wide to fit 12-across without overlapping. Switching
   `formatUnitLabel` to return the bare month number (`1`-`12`,
   matching Month Profiles' own pre-existing `${u + 1}` convention)
   removes the width problem, so all 12 real month-start units merge
   back into one labeled `majorUnits` array and `unlabeledUnits` goes
   unused by this caller (the prop itself stays in
   `AquariumProfileChart.jsx` as a generic, still-reusable capability).
5. **Month Profiles' dense day labels.** `majorUnits` changed from a
   sparse `[0, 10, 20, 30]` to a full `MONTH_DAY_UNITS = Array.from(
   {length: 31}, (_, i) => i)`, `formatUnitLabel` unchanged
   (`${u + 1}`) - all 31 real day-start units get their own label now,
   same "look like Day Profiles" bar the user set for Year.
6. Week Profiles' own diagram needed no width-driven change (`Mo`-`Su`
   short labels never had an overlap problem) - only `showCurve=
   {false}` and the now-unneeded `cells`/`maxPower`/`showPlantLine`/
   `cellUnits`/`smooth` props were dropped from its call.

Rebuilt `ui` only. Live-verified via direct DOM measurement per this
project's own established convention (not screenshot-only, the
specific failure mode behind an earlier rejected commit this round):
scripted `document.querySelectorAll` against each tab's expanded big
diagram confirmed (a) Month Profiles' December row - 31 `<text>`
labels reading exactly `"1"`..`"31"`, zero pairwise
`getBoundingClientRect()` overlaps, zero `<path>` elements (no curve
drawn); (b) Week Profiles' Regular row - labels unchanged (`Mo`..`Su`
..`Mo`), zero `<path>` elements. Year Profiles' Regular row was
likewise confirmed via zoomed screenshot showing labels `2`-`12`
cleanly spaced with no overlap. All three tabs' small row Previews
were also visually confirmed (list-view screenshots) to show only
blue divider lines, no curve. Committed in `rasbora-aquarium`
only, not pushed.

**Unrelated data anomaly found during this round's live-testing, not
caused by and not fixed as part of it:** the Year Profiles "Regular"
template's stored `periods` (queried directly via `psql`) has 13
entries instead of a clean 12-real-calendar-months set - a second
`February` period starting `startDay: 12` (not `1`), a second
`December` period at `startDay: 22`, and a 13th trailing period
(`startDay: 27`, `startMonth: 12`, `type: "dailyProfile"`,
`templateId: null`). Almost certainly leftover test-data from earlier
live-testing in this project's history; exact origin unconfirmed. Not
modified - only viewed, then the editor was closed via Cancel (not
Save) specifically to avoid touching it. Flagged here for whoever
next edits that template, since the anomaly doesn't affect this
round's own gridline/label correctness (which is entirely period-data
independent) but WILL look wrong the next time someone opens it
expecting a clean 12-month year.

**Round 10 correction (2026-09-21) - Month/Year's new dense labels
were one off from every Day-based diagram's own convention.** The
user's own report: "Бачимо 1 там, де у нас зазвичай 0. А замість 1
бачимо два" - Control tab/Power Curves/Programs all label their axis
ORIGIN "0" (`minuteToHHMM(0)` = "00:00"), but Month/Year's new dense
labels (this same Round 10, above) put "1" at that same origin
instead (Month's own pre-existing `${u+1}` convention, carried over
unexamined when `majorUnits` went dense; Year's new bare-number
`formatUnitLabel` copied it). Fixed by dropping the `+1`: Month's
`formatUnitLabel` now returns `${u}` (0-30, was 1-31); Year's now
returns `${fromDayOfYear(u + 1).startMonth - 1}` (0-11, was 1-12).
Week needed no change - its own `formatUnitLabel` was already
0-indexed (`WEEKDAYS[u % 7]` with `u=0` → `WEEKDAYS[0]` = Monday, "Mo"
already sits at the origin).

Rebuilt `ui` only. Live-verified via DOM script (`document
.querySelectorAll` against the SVG `<text>` nodes) on the Year
Profiles "Regular" row (the same 13-period anomaly noted above,
Cancelled again without saving) - confirmed labels read exactly `0`
through `11`, zero pairwise overlaps; Month Profiles' December row
confirmed via screenshot to read `0` through `30`. One incidental
mishap during this verification pass, caught and undone before it
reached the database: a mis-clicked coordinate (stale from an earlier
screenshot, before this template's own periods table had grown to 13
rows) landed on a period row's own delete icon instead of the form's
`Cancel` button, removing the "September" period from the in-browser
DRAFT only - caught immediately via screenshot, `Cancel` (not `Save`)
discarded it, and `psql` confirmed the stored row still has all 13
periods (`jsonb_array_length` unchanged) - nothing was ever
persisted. Committed in `rasbora-aquarium` only, not pushed.

**Round 10 correction 2 (2026-09-21) - Week Profiles' own diagram
needed the SAME shift, but by rotation rather than subtraction: "На
нулі має бути Su. На першій роздільній лінії - Mo."** The Day-style
"axis origin is 0" convention translates differently here since a
weekday is a name, not a number - the user's own ask was for the
diagram's axis to start on SUNDAY (mirroring the common Sunday-first
week convention, JS `Date.getDay()`'s own `0 = Sunday`), Monday
landing on the first real divider line instead of the origin.

The data model/editor form stay untouched - `WEEKDAYS` (Monday-first,
migration `014_create_weekly_profiles.sql`'s own fixed slot order)
still drives the periods table rows, `swapDays`, everything below the
diagram. Only the diagram's own read of that data changes: a new
`DIAGRAM_WEEKDAYS` (Sunday-first) feeds `formatUnitLabel` instead of
`WEEKDAYS`, and `hoveredIndex` gets `(hoveredPeriod.index + 1) % 7`
instead of the bare row index - rotating which axis UNIT a given
weekday's hover-highlight box lands on. The `periods` prop passed to
the chart itself needed NO change at all: each period is already a
plain `{start: i, end: i+1}` (`i` = row-list position 0-6) - since
every period is exactly 1 unit wide, the full SET of divider-line
positions is always `{0..6}` regardless of which real weekday sits at
which position, so the divider lines were already correct; only the
LABEL text at each position and which position the highlight box
targets needed the rotation.

Rebuilt `ui` only. Live-verified: DOM script against the SVG `<text>`
nodes read exactly `Su, Mo, Tu, We, Th, Fr, Sa, Su` in x-order (Sunday
at both the origin and the wrapped end, Monday at the first divider).
Hover verified by dispatching a real `mouseenter` on the Monday row
(rather than trying to position the mouse pixel-exactly) and reading
the resulting highlight `<rect>`'s own `x`/`width` attributes:
`172.29`/`172.29` against a `1206`px chart width - `1206 / 7 =
172.29`, i.e. exactly unit `[1, 2)`, the "Mo"-labeled segment, not
`[0, 1)` ("Su"). Committed in `rasbora-aquarium` only, not pushed.

**Test/Stop playback epic (2026-09-21) - a shared "play this live for N
seconds, then auto-revert" button wired into every profile-hierarchy
tab, plus a formal 3-tier ramp-speed contract for the node's own CAN
command.** Full request/analysis/implementation trail lives in
`../AGENTS_TO_DO.md`; this entry is the durable reference for the
resulting architecture.

*Node command contract.* The main-channel CAN target frame
(`plugins/nodes/aquarium-light-control/docs/wiring.md`'s own wiring
spec) gained an optional 5th byte, "ramp tier": `0 = instant` (snap,
used for RAW templates), `1 = fast` (200ms, accelerated Test
playback), `2 = slow` (2000ms, the pre-existing default - regular
Smooth templates keep their old behavior unchanged if the byte is
omitted). Firmware (`firmware/src/config.h`/`main.cpp`/`can_bus.cpp`)
implements all three tiers - NOT build/flash-verified, no hardware
attached yet (same "waits for real hardware" status as the rest of
this node's firmware). Devices on this project are all `backend:
virtual` today, so nothing downstream actually depends on the real
byte reaching real silicon yet; device-service's own CAN encoder was
confirmed unable to emit the 5th byte at all (out of scope to fix -
irrelevant until real hardware exists).

*Two structurally different playback engines, not one.* The original
request read as a single "Test/Stop" feature, but the two things it
actually asks for need different mechanisms in `process.ts`:

- **Spectrum Profiles Test** (`kind: 'liveSpectrum'`/`'template'`) - a
  static spectrum, no time axis. This is just MANUAL mode's own
  existing per-channel-spectrum computation, given a config-driven
  entry point (`process.config.testRequest`) instead of MANUAL's
  original physical-button-only trigger.
- **Day Curves/Day Profiles/Control tab Test** (`kind: 'profile'`) - a
  REAL time-based curve. This needed a genuinely new third mode
  (distinct from both AUTO and MANUAL): `process.ts` walks a virtual
  clock from `00:00` to `24:00` compressed into `durationMs` real
  milliseconds, computing/writing each minute's already-resolved
  per-channel Watts (fetched once via `/dmctw`, which resolves
  WHATEVER hierarchy level `profileType`/`profileId` names - Day
  Curve, Day Profile, or any of Week/Month/Year/Spectrum Profile -
  down to the same per-minute table AUTO itself reads every tick).

*Fast timer, separate from the orchestrator's own 1Hz tick.* The
orchestrator's tick interval (`apps/orchestrator/src/tickInterval.ts`,
core repo) is a hardcoded 1000ms - too coarse to show visible motion
during a 2-30 second compressed Test. `process.ts` runs its own
`setInterval` at 50ms (`RAMP_STEP_MS`, matching the firmware's own
ramp-step granularity) scoped to the lifetime of a single active Test,
started/stopped alongside it - independent of the shared platform
tick, exactly the kind of purpose-built timer
`tickInterval.ts`'s own header comment anticipated a plugin might
someday need.

*Single server-side Test state.* One `activeTest` Map entry per
process (`kind`, real `templateId`/`profileType`/`profileId` - NOT
just a display `label`, which for `kind: 'profile'` only ever encodes
the TYPE, not which specific row), a `stopTimer` that reverts to AUTO
when `durationMs` elapses, and (for `kind: 'profile'` only) a
`fastTimer` driving the virtual clock. A new Test request always
displaces whatever Test is currently running (single Test per
process, matches `lightingMode`'s own existing single-state-per-
process convention) - multi-tab/multi-user contention is explicitly
NOT handled (single-operator system, confirmed with the user).
Written via `process.config.testRequest = {id, action, kind, ...}`
(private `POST .../test/start`/`.../test/stop` routes, `api.ts` - NOT
core's generic `/config` PATCH, keeping this plugin's own concerns out
of core), detected by `id` (`Date.now()`) changing, since a jsonb
merge can't clear fields to signal "no new request."
The "last handled id" is in-memory only, so on an orchestrator
instance's first tick per process the `testRequest` already in config
is adopted as handled, not executed - otherwise every orchestrator
restart replayed the last persisted `start` (2026-09-25). A restart
therefore just ends a running Test, same as every other in-memory Map
in `process.ts`; a Start clicked exactly during the restart is lost.

*`spectrumOverrideId`.* A bare `dailyCurve` leaf has no spectrum of
its own (`dmctw.ts`'s `resolveDay` treats it as "flat", equal split
across active channels) - Day Curves' own Test row needed a way to
preview a chosen Spectrum Profile's spectrum paired with that curve's
power shape. `computeDmctw`/`/dmctw` gained an optional
`spectrumOverrideId`, applied only when the resolved leaf is flat;
`overrideDistribute` sits alongside the pre-existing `flatDistribute`/
`spectrumDistribute`/`constantDistribute`. Control tab's own Test
deliberately does NOT offer this override - it previews exactly what
live AUTO is already configured to output for the current Type/
Template selection, flat fallback included, matching today's real
behavior rather than adding a hypothetical one.

*`triggerUrgentBroadcast`.* Live metrics normally only refresh on the
periodic ~5s broadcast timer (`useLiveProcess.js`), which could let an
entire short Test complete before the UI ever reflected it. A new core
extension point (`apps/api/src/apiPlugins.ts`, Rasbora repo) passes
`triggerUrgentBroadcast(reason)` to every plugin `api.ts` alongside the
pre-existing `pool` - same "receive dependencies as arguments" reasoning
`pool` itself already uses, since `processStateEvents.ts` isn't
resolvable from a plugin file living outside the core package. The
Test start/stop routes call it ~1.2s after writing `testRequest` (not
immediately - the orchestrator needs one tick to actually pick the
request up and compute fresh metrics first).

*UI.* One shared component, `AquariumTestStopButton.jsx` (green Play/
red Stop, fixed width, optional text label) plus `aquariumTest.js`
(`startAquariumTest`/`stopAquariumTest`/`isSameTestTarget`, and a
re-export of the duration constants - `isSameTestTarget` compares real
ids, not `label`, for the same reason `activeTest` does). The duration
options and default (10s) live ONLY in the plugin's own
`testPlayback.ts`, imported directly by both `process.ts` (server
fallback when a start request has no `durationMs`) and `aquariumTest.js`
(UI selectors) - one source of truth across both runtimes; plain data,
no imports, so it loads unchanged under Node's type stripping and Vite. Wired into all four tabs: Day Curves
and Day Profiles (list row + editor, editor duration select +
button), Spectrum Profiles (list row = `kind: 'template'` against a
saved row; editor's own button = `kind: 'liveSpectrum'` against the
current UNSAVED draft, via `draftToPayload(draft)` - no Save required
first), and Control tab (tests whatever Type/Template is currently
active, at whichever of the 6 hierarchy levels).

*Control tab layout.* Replaced with three `CCard` blocks (previously
one dense row of cells) per a layout the user sketched directly:
Active Template and Max Plant/Fast Testing stacked in a left column;
a narrow GLOBAL sidebar card (Mode badge + big Plant/Total numbers) on
the right, which drops below the left column on narrow screens for
free via ordinary Bootstrap column wrap - no extra responsive CSS
needed, since it's simply the second `CCol` in the row. The Template
`<select>`'s own `<option>` text now reads `"${name},
${maxTotalWh.toFixed(0)}Wh/day"`. The Mode badge gained a third color
(`info`) for the new `"test"` metrics value, previously indistinguishable
from `"auto"` (both fell into the same `!== 'manual'` bucket).

*Known limitation, not fixed.* A real (non-`virtual`) light-control
node would ramp every target change over its own fixed hardware
duration regardless of which tier the software requests, until the
firmware's new tier support above actually reaches real silicon -
Test playback against real hardware would visibly stutter/blur
between compressed-time steps today. Also noted: the accelerated Test
clock can momentarily outrun the process's own power-mismatch
watchdog (`powerErrorGraceSeconds`/`powerCheckIntervalSeconds`),
tripping a one-tick, self-clearing "Error" row highlight on the
Processes table during a Test's very first tick - `critical`/
`warning` never actually persist `true`, nothing is corrupted, not
investigated further (pre-existing watchdog mechanics, orthogonal to
this epic). Also pre-existing, flagged but not touched:
`commandLog.ts` (core) throws on audit-logging any STRING-valued
device write (affects the existing `"AUTO"` label too, not just the
new `"TEST"` one) - the actual device write always succeeds, only the
audit-log side effect fails.

Live-verified end to end on every tab (list-row and editor buttons
where applicable): Play → real Watts change on the underlying virtual
devices → button flips to Stop within ~2-3s (not up to 5s, thanks to
`triggerUrgentBroadcast`) → Test completes on its own after
`durationMs` → button reverts to Play → device output and
`process.mode`/`metrics.test` return to normal AUTO. Committed across
`rasbora` (`f841f5e`, core's `apiPlugins.ts` extension point) and
`rasbora-aquarium` (`401fe80` firmware+docs, `1b896bb` backend
architecture, `ca46819` shared button+client, `9f70ba2` Day Curves,
`62b0b5c` Day Profiles, `14a3bda` Spectrum Profiles, `58f7360` Control
tab redesign).

## Curve model - one shared definition (2026-10-05)

Problem (AGENTS_TO_DO.md 2026-10-05, l-1/l-2): the Control tab chart
reached a plateau ~30 min after the live power did. Three different
curves existed for one day: the charts drew a quadratic B-spline through
cell CENTERS; the process (`dmctw.ts` `sampleCurveAtMinute`, now gone)
ramped linearly from cell STARTS; every Wh total (mpt.ts, tables, the
Day Curves editor) was a plain `watts * step` cell sum. The user chose
"output follows the chart": the chart's rounded curve, unchanged, is now
what the channels physically get.

`plugins/aquarium-light-control/curveShape.ts` is the single definition,
imported by the server (`dmctw.ts`, `mpt.ts`, `api.ts` for `CalcMethod`)
and by the UI (`../curveShape.ts`, same convention as `testPlayback.ts`):
- Cell model = the Day Curves editor's: a cell covers
  `[unit, unit + cellUnits)`. `raw` = step function; `smooth` = the
  B-spline through cell centers, cyclic over midnight, zero cells
  anchored at their start AND end (true 0W gaps). Never exceeds its
  largest cell, so cell-level cap/conflict checks stay valid.
- Built once as WEIGHTS over cells (`buildCurveShape` ->
  `shapeWeightsAt`), so the same geometry serves every series. Series
  of the same cells (channels, plant, total) share the TOTAL's zero
  flags as geometry - channel curves sum to exactly the total curve.
- Energy: `cellEnergyHours(shape)` - hours each cell contributes,
  integrated per minute at the minute's middle (`m + 0.5`), exactly how
  `dmctw.ts` samples `rows`. Every Wh figure (mpt.ts Total/Plant/Max
  Total, Day Curves Total, Day Profiles metrics) uses it. A smooth cell
  next to a 0W stretch gives part of its area to the ramp, so a cell
  sum overstated spiky curves (the "Test" curve by 9.6%).
- `resampleToGrid` (moved here from the Day Curves editor) normalizes
  any stored point set to one cell per step before use.

Server: `dmctw.ts` builds native per-channel cells (`nativeCellsFor`),
computes `whCoefficient` from their sampled curve, scales and CLAMPS
the cells per channel, returns them as `chartCells`, and samples `rows`
from them (`sampleRows`). Chart and output are therefore the same curve
by construction (verified: max |rows - chart| = 0.0000 W). `mpt.ts`
integrates with `cellEnergyHours` for each row's own `calc_method`;
`recalcAll()` restores every stored MPT/conflict bottom-up once at API
start (stored values otherwise refresh only on save) and again after the
project migrations applied some (Rasbora `onProjectMigrationsApplied` -
they run after the api's start, so a project built on this one, e.g. the
demo, may seed profiles the start-time pass predated; on a fresh database
the start pass finds no tables yet and is skipped quietly).

2026-10-19 - the Control tab's ceiling (`referenceCeilingFor`) is now
today's native channel-sum peak (each channel clamped to its max, as the
MPT totals are) x `max_total_wh / total_wh`, no longer the leaf's stored
`max_watts` x that ratio: `max_watts` is the curve's DECLARED ceiling,
equal to the channels' sum only when a period's spectrum adds up to
exactly 100% - the seeded templates don't (Sunny Day 305%, Moonlight
45%), and the chart's peak overshot its 100% line (drawn as a cut-off
plateau). `plant` - the same, from the Plant channels.

2026-10-19 - the AI Assistant's `light.plan` tool (`api.ts`, Rasbora
`registerAiTool`): today's plan of a light process - the active profile
(type, name), Total/Day and its max, the peak (time, W), the energy, the
power hour by hour, the Day Profile's periods with their spectrum
templates, the over-budget / conflict flags. `GET /dmctw` and the tool
share one computation (`dmctwFor`). Before it the assistant had no view of
the plan (config only) and answered "the schedule is not available".

2026-11-04 - the AI Assistant's tests and calibrations (`plugins/aquarium/api.ts`;
Rasbora `registerAiTool` / `registerAiAction`): `aquarium.records` (read)
- an aquarium's latest manual test of each parameter with its age, the
recent tests (`days`, `parameter`), the latest calibration per probe with its
age (what is due - `process.metrics` maintenance); `aquarium.test.propose`
(Control) - one or more drop-test results measured at once (`results`
[{parameter, value}], `testedAt`, `note`; each parameter once, pH 0 - 14, not
in the future); `aquarium.calibration.propose` (Control) - a calibration a
person did (`probe`, `deviceId` - one of the aquarium's, `calibratedAt`,
`data` - the procedure's). Applied as the deciding person (the record's
author) or `ai-agent` on Auto; over MCP too - so an external agent (Claude
Code) records what the owner reports.

UI: `ui/curvePaths.js` `buildCurvePaths()` turns cells into SVG
stroke/fill (smooth via `shapeSegmentsFor`, raw staircase) - used by
`AquariumProfileChart.jsx` and both table previews, which now also
respect the row's own Smooth/Raw (they always drew smooth before). The
editor's cells, drag zones and look are unchanged (fill paths identical
to the pixel for every curve below the chart ceiling). Two visible
differences, both deliberate: the line now follows the fill on a ramp
into 0W (it used to cut a straight chord there), and the plant line
uses the total's geometry (as the real plant output does).

Known limits: `calc_method` is the ACTIVE row's - a container whose
method differs from a child's stores MPT computed with the child's own
method (the Control tab's live chart/Max always show the real one).
WHDAY is still best-effort under channel caps (clamp, see `dmctw.ts`):
measured 595.9 Wh delivered for 600 requested on the active profile.

## AI Analyzing Camera instance (2026-09-26)

Node `ai-camera-01` - the Library's `ai-camera` node type (Rasbora
`devices/nodes/ai-camera`), MQTT, seeded `simulated = true` while the
hardware is being built (`migrations/021_seed_ai_camera.sql`). Devices:
`ai-camera-01-image-caster` / `-result-receiver` (physical, MQTT transport,
Rasbora AGENTS.md section 79) with `-sim` virtual twins
(`extra-res/devices/ai-camera-devices.yaml`) that the Devices page's Media
tab upload feeds. Process "AI Analyzer" (Library kind `ai-analyzer`,
Rasbora AGENTS.md section 82) with `imageDeviceId`/`resultDeviceId`
pointing at them. `OPENAI_API_KEY` lives in this project's local `.env`
(git-ignored) . Flip the node's Simulated
switch off once the camera is on the network.

Note: `plugins/example-threshold-monitor/` is an unrenamed copy of the
Library template - since the Library's process kinds are loaded
everywhere, this copy now overrides the Library one (warning at
orchestrator startup). Harmless; delete the copy or rename its kind when
convenient.

## Aquarium info panel (Dashboard) - temporary template

(Since 2026-10-09 the dashboard runs on live data - see "Dashboard on
live data, gauges, history, simulation controls" below. What follows still
describes the scene, the gauges and the demo mode.)

Added 2026-09-29 (AGENTS_TO_DO.md). `plugins/aquarium-dashboard/ui/`
(UI-only plugin) registers the Dashboard page through Rasbora's
`dashboardRegistry` (core AGENTS.md section 85). Design first - wiring to
real devices/processes comes later; values come from `demoElements.js`
and the "Element states" table under the panel edits them in memory
(nothing saved).

**Files.**
- `AquariumInfoPanel.jsx` - one scalable SVG scene (1600 x 1000 units):
  tank (walls 23 thick), water gradient + wavy surface, every element in
  place, gas/water lines, the CSS animations (`.aq-flip-axis`,
  `.aq-rain-a/-b`, `.aq-spin`, `.aq-flicker`). Layout (2026-10-04) after
  the user's images/REFACTORING.png, measured and converted (scene =
  mockup x ~0.91); every position/scale lives in `GAUGES` + `LAYOUT` at
  the top. Gauges: three sizes on four levels - small r 63 (filter y 298,
  bottom row y 740), medium r 92 (Temp, Salinity y 366), big r 120 (O2,
  pH y 407). Gauge -> device connectors in one style (`CONNECTOR`, dark
  grey 4): Temp -> heater, Flow -> pump, Clogging -> bio-filter (two, symmetric
  on the shared axis x 400 of gauge, adapter and filter),
  CO2 days -> cylinder, Filter days -> water filter, and each dosing pump
  -> its bottle (light grey when neither of the two is added). The right-hand group
  (waterfall, filter gauge, water filter, fertilizer channels) shares one
  vertical axis `GROUP_AXIS`; the tap is placed so its stream falls on it.
  Elements whose mockup proportions differ from their drawing are scaled
  by a wrapper transform (filter, pump, bio-filter, compressor 0.575 x
  0.907, dosing pumps) or take scale props that keep text unscaled
  (lamp `LAMP_SCALE`, bottle `sx`/`sy`, UV `glassLen`).
- `panelIcons.jsx` - weather, lamp, tap, compressor, CO2 cylinder,
  bubbles, the shared `StateLook` filter.
- `panelEquipment.jsx` - bio-filter, water pump, spiral heater, UV
  sterilizer, fertilizer dosing pump + bottle, three-stage water filter.
- `SimpleRoundGauge.jsx` - every gauge. `panelTheme.js` - colors, line
  weights, `solidColor`. `demoElements.js` - demo data.
- `demoScenario.js` (2026-10-04; 60 s since 2026-10-06) - a looping demo for a short
  portfolio video, played by the "Play demo" button on the panel card
  (`useDemoFrame` in `AquariumDashboard.jsx`, frames chosen by wall-clock
  time). `buildDemoFrames(base)` precomputes one elements array per 50 ms,
  deterministic. Stages: 0-8 s devices appear one by one (inactive), in
  order of importance; 8-50 s simulation with control loops - temperature
  / heater, O2 / compressor, CO2 / CO2 supply (each on in the red zone, off
  in the right-hand yellow zone), salinity / fresh-water tap (rises by
  evaporation, the tap opens in its yellow zone and the refill dilutes it;
  the water filter runs with the tap), light 0..100 %, UV on/off, dosing
  pumps emptying the bottles unevenly (P and Fe run out -> error), filter
  service days to 0, flow and clogging swinging between green and red, pH
  against CO2, rain with lightning flashes (time-based swings slowed by
  `SLOW` to the longer run); meanwhile the gauges switch views one after
  another as if clicked (`VIEW_STEPS`: digital where offered at 20 s, graph
  at 28 s with the temperature graph's period clicked 1w/1m/1y, analog
  again at 38 s) - carried on the frame as `view: { mode, period }`, which
  `PanelGauge` shows instead of the saved cookie view without writing it;
  50-60 s every device turns to error one after another. In the demo the
  "CO2" gauge shows the dissolved
  CO2 level (mg/l) - the normal demo data's CO2 days-left has no upper
  warning zone and would not grow while CO2 is supplied.


**Dashboard tabs** (2026-10-06, `ui/tabs/`, under the scene in the same
card; only the open tab is mounted; the open one kept in the cookie
`<AQUARIUM_ID>.dashboard.tab`). Interface first - stubs / demo data where
the real source is not wired yet:
- Service - newest aquarium photo (for now the bundled
  `assets/aquarium-image.jpg`; later the newest of the periodic photos the
  AI analysis uses) and, as tall as the photo and scrolling, the upcoming
  maintenance soonest first: water filter, CO2, bio-filter (from clogging),
  each fertilizer, plus demo stubs (water change, glass, UV lamp, pump).
- Logs - REAL WEM log via core `GET /log-messages` (`api.listProcessMessages`)
  with the core notification center's pieces: type buttons, New/All,
  process + text filters, pagination, "X" = mark as read (`hideMessage`).
- History - device list with checkboxes (fertilizer levels, salinity,
  clogging off by default); sensor curves on top, each on its own gauge
  range (0-100 %) with a hover readout of real values; activity strips
  below (heater, compressor, CO2 supply, pump speed, UV, dosing pumps);
  periods today / 2d / week / month / 3 months / year / custom range;
  round time ticks. History is `demoSeries.js` (explicit range supported).
- Main Light - the Light Control process's own Control tab, exported as
  `AquariumLightControlTab` from `AquariumLightControlPanel.jsx` (same
  component, real process data).
- Statistic - consumption (water, CO2, each fertilizer, electricity per
  device, filter cartridges) today / this month / this year from demo
  daily rates.
- Configuration - per gauge value: target, limits (the same state as the
  gear popup - `patchValue` in `AquariumDashboard.jsx`), WEM level for
  leaving green (warning) / yellow (error), levels from core
  `GET /message-levels`; kept in demo state, not acted on yet.

**States.** Every element takes `state`: `absent` (not added / not
configured), `inactive`, `active`, `error`. Two drawing schemes:
- Contour elements (`panelTheme.line()`, one stroke width `STROKE` 4.5,
  non-scaling; none left in the scene since the water filter was
  redrawn) are colored by state: light grey / dark grey / green / red
  (`STATE_COLORS`).
- Illustrations and the user's raster images keep natural colors when
  active or inactive (activity is shown by their own effect - bubbles,
  spinning rotor, glow), light greys when not added, reds on error -
  per-element palettes, or the `StateLook` SVG filter for rasters.

**Elements.**
- Weather: the cloud is the user's `images/cloud-thunder.jpg` cut out
  (`weather-cloud.png`: background flood-filled from the border, the
  bolt's yellow and the drop pieces removed, largest piece kept,
  lightened 18 %), stretched 1.15 in width, centered on the lamp's
  level. Natural colors while raining (active), grey when not, pale grey
  not added, red-tinted on error. Vector drops in two even rows of 7,
  offset half a step, swapping places every 0.5 s while raining
  (vertical moves only - a mirror flip read as changing wind); a
  two-tone bolt on top of them only in thunder mode, its top under the
  cloud, its tip dipping into the water.
- Lamp: glass tube with a light-blue outline (`#6dbdf9`), a soft
  vertical sheen (no sharp highlight band), aluminium end caps, copper
  pins, warm-yellow rays; green fill bar = power / `limits.max` (today's
  maximum), text "W  %  Wh/D" (`whDay` - today's target energy) at size
  40 (OFF at 20); tube and caps scaled by `LAMP_SCALE`, text and rays
  laid out unscaled.
- Refill tap: the user's `images/tap.png` split into `tap-body.png`
  (white mask above the nozzle, alpha scaled so the body is solid, painted
  in the state color via an SVG `<mask>`, highlights kept lighter; the
  inlet tail - rows 45-72 only, the handle stays whole - cut at x 172
  where its straight part starts) and
  `tap-water.png` (shown only when active, mirrored every 0.2 s around
  the stream's axis x = 76, drawn 165 high and stretched 1.17 down from
  the nozzle so the splash lands on the water surface; tap.png's last row
  - a light-blue border line - is dropped from both layers). Refill pipe filter -> tap: solid, as thick
  as the tap inlet (20), rounded bends, same state color as the tap, and
  it continues the cut tail (`TAP_INLET` x 172, y 59), starting 1.5
  inside it - an exact butt joint showed a hairline anti-aliasing seam.
- Air compressor: flat illustration after `images/air-compressor.png`
  (finned block, black motor, handle, silver dome, brass outlet),
  mirrored; its air line in dark blue `#1a3a8f` (`solidColor(state,
  O2_LINE_COLOR)`).
- CO2 cylinder: the user's `images/co2.png` cut out (`co2-cylinder.png`);
  its gas line `solidColor(state)` - black / light grey / red.
- Diffusers (O2 blue, CO2 grey; `Diffuser`): small pressed-stone
  cylinders with a speckled grain texture (sides and top) at the end of
  each gas line;
  the bubbles rise from them - drawn over the diffusers, the lowest one
  centered on the diffuser's top edge.
- Bubbles (O2, CO2): only while the supply is active (none when off, not
  added or in error); blue `BUBBLE_COLOR` (#3f8fcf), 1.33 px outline, faint
  white fill, highlights; mirrored every 0.2 s around the tube's axis,
  the lowest bubble small and centered on the outlet.
- `WaterFilter` (2026-10-04): the whole shape after the user's cut-out
  images/water-filter-2.png (its chrome faucet and stickers left out),
  scaled ~0.385 and simplified - one wide white head (top bar with dark
  fittings at both ends in front of a back plate), three dome caps with a
  small skirt, straight housings with slightly rounded bottoms, evenly
  spaced; see-through, showing cartridges after images/cartrige.png:
  mechanical (white, blue net, orange end seals), softening (white
  paper accordion - grey folds spaced as on a round cartridge, wider in the
  middle, denser at the edges - and two blue end seals), carbon (dark
  grey mesh); SVG patterns for textures; outlines 3 thick (`FILTER_STROKE`)
  in darker greys. The refill line enters the back plate's right side.
- `BioFilter`: dark asphalt housing, a hose adapter on top of the lid
  (REFACTORING.png; the two Clogging connectors end on it), lid, three
  equal media sections -
  bio rings, uniform pellets, blue sponge.
- `WaterPump`: housing colored by the flow gauge's current zone
  (`housingColor`), drawn as a cylinder with a domed end; ribbed inlet
  and outlet pipes (`INLET` measured from the user's
  images/water-pump-new.png); no carrying handle; all red on error.
- `SpiralHeater`: top redrawn by the user in the UV sterilizer's style -
  a black rounded cap with a red power LED (lit while heating), the rods
  coming out from under it; grey coil
  when idle; glowing orange with a wide heat halo and one small wavy ray
  per side while active.
- `UvSterilizer`: proportions from the user's REFACTORING-2.png - two
  black cable entries (narrow over wide), the heater's black cap (same
  30 x 40, but rounded on top only) with the red LED, silver collar "UV", quartz sleeve
  (`glassLen`, the panel sets it so the UV is exactly as tall as the
  fertilizer block, top on the pumps' top), black bottom cap; a usually
  passive element that must
  catch the eye when active - strong cyan glow on both sides flickering
  hard (instant switch, 0.25 s cycle) and a red power LED in the top cap;
  placed left of the fertilizer channels.
- Fertilizer channels (2026-10-04, after the user's mockup
  images/plant-bottle-pump.png): per channel two separate elements with
  their own states/errors - `pumpN` (`DosingPump`: black head with ears
  and screws, clear cover, white three-lobed rotor that turns green and
  spins while active) and `bottleN` (`FertilizerBottle`: black outline, grey
  when not added, the whole bottle in reds on error (body, cap, rings,
  level) -, fill = level colored by its zone,
  spout and cap band in the channel's `capColor`, label = `fertilizer`
  short name + `volumeL` + `daysLeft` (body outline lighter, #6b7480,
  than the cap parts) - estimated days until empty, e.g.
  "1.27L / 57d"; bottles 66 wide, 4 apart, the 60-wide pump centered over
  each; rotor and tube outlines dark for contrast). All pumps and bottles
  look alike; the level
  never colors the pump. Default channels N, P, K (potassium/kalium),
  Fe, Micro (trace elements) - the usual separate dosing channels
  (macro N/P/K kept apart from iron/micro, phosphate binds iron).

**Gauges** - every gauge is `SimpleRoundGauge.jsx`: one continuous arc
(band 0.52-0.88 r) of zone segments following the limits - one per zone
run between min / errLow / warnLow / warnHigh / errHigh / max (unset
limits drop out, same-color neighbours merge, a 0.4-degree overlap hides
seams), each as long as its value range, over a sector wider than 180
degrees (`EXTRA_DEG` = 14.3 below the horizontal on each side, 208.6 in
total; the needle uses the same sweep and reaches two thirds into the
band); big bold value, name under it sized to its length. `limits { min,
max, errLow, warnLow, warnHigh, errHigh }` (nulls allowed). The rim shows
the reading's zone in darker shades (`RIM_COLORS`) - green in range,
yellow / red out of it; out of range the face gets a light 12 % tint of
that color and the value turns red in the red zone; muted grey when
inactive/absent. The earlier detailed gauge (40 fine ticks) is the
core's `PrecisionRoundGauge` (core AGENTS.md section 86), kept for later;
`zoneAt` comes from it.

**Gauge display modes** (2026-10-06, `gaugeModel.js`) - analog (above),
digital, graph. A click on the face cycles the modes a gauge offers
(pointer cursor when more than one); the gear (right of the value, same
spot in every mode; analog nudged by `GEAR_ANALOG_SHIFT`) opens
`GaugeConfigModal.jsx` - the limits of every value of the gauge (moved
out of the demo table; bottles/lamp keep theirs there). View state
`{ mode, period }` per gauge in the cookie
`<AQUARIUM_ID>.dashboard.<gauge id>` (core `usePersistedState`; default
analog; `AQUARIUM_ID = 'aquarium'` until there is a real aquarium id).
- Element model: main value in `value/limits/unit/decimals`, more values
  in `extra: [{ key, title, unit, decimals, value, limits, steps,
  analogTitle }]`; `modes: { analog, digital, graph }` = value keys per
  mode (`main` = main value); `graphPeriod` = default period; `title` =
  short row title (defaults to `label`).
- Analog, 2-3 values: nested bands (`BANDS`; the main value outside),
  needles black/blue/brown (`SERIES_COLORS`) layered from the longest up,
  each with a tail; a `steps` value (pump speed 1-10) is one segment per
  level. Text as centered rows title/value/unit (`ROW_LAYOUT`): sizes per
  row count, baselines derived from one visible gap (baseline to the next
  row's digit tops, `ROW_CAP` 0.72) - two rows 0.34/0.22 r (scales3.png),
  three 0.31/0.22/0.155 r (scales4.png); first row titled with the gauge
  name, shifted left when there is a gear; `analogTitle: ''` drops a
  row's title ("28.4W").
- Digital: rows short title / value / unit above a dividing line at
  0.50 r (same as the graphs' bottom, `DIGITAL.lineGap` clear of it), the
  name and the gear under it; two columns (title above value) above five
  values. Values in seven-segment digits (`SevenSegment.jsx`, SVG
  polygons, no font). Sizes from the row count (titles up to 0.19 r,
  units 0.17 r, digits 0.30 r); where a row does not fit the face's width
  at its height, titles shrink first (to 0.13 r), then digits - one size
  per gauge, so a long title in the narrow top row shrinks that whole
  gauge (why the filter puts "Left" first). Value colored only out of the
  green zone.
- Graph: up to three strips stacked inside the face, on black (light
  curve colors `GRAPH_SERIES_COLORS`), out-of-green zones as bands in the
  face's alarm-tint fill; the strips are opaque, so the face's
  out-of-range tint shows only around them. Strips end at 0.50 r, value
  and name under them (scales5.png, `GRAPH`); the curve's min..max = 90 %
  of the strip; period chip
  (top right) cycles 1d/2d/1w/1m/3m/1y; 1d/2d axes start at a midnight
  and grow through the day, 2d marks midnight with a faint line. History
  is static demo data (`demoSeries.js`, deterministic, ends at the current
  value) until the data logger is wired in.
- On/off activities: an `extra` value with `device` + `onoff`
  (`activity()` in demoElements.js) - current value from that device
  element's state (`withDeviceValues`), "On"/"Off", drawn as a thin
  filled step strip (`ACTIVITY_WEIGHT`) under the graphs, titled in the
  values line ("Heater On"); no limits, not in the popup or the table.
- Gauges and modes: Salinity analog + graph (2d); pH analog, graph + CO2
  supply activity; Temp analog, graph + heater activity; O2 analog, graph
  + compressor activity; CO2 analog days, digital cylinder pressure +
  days, graph pressure + CO2 supply activity (2d);
  Clogging analog + graph (1y); water filter - analog days + supply
  pressure, digital liters/days/pressure, graph liters (1y); circulation
  pump - flow + speed level in all three modes (2d).

## Fleet readiness pass (2026-10-09)

Stage 1 of the virtual-aquarium development (AGENTS_TO_DO.md
2026-10-09): an audit for name-based / singleton coupling before new
modules multiply it (rule: core section 87).

Fixed:
- Light `/dmctw` and `/aquarium-light-control/test/{start,stop}` read
  "the one aquarium-light-control process" (`WHERE kind = ... LIMIT 1`).
  With two lights, every light process would have computed its output
  from the first one's channels and active profile, and Test would have
  written into an arbitrary process. Now `/dmctw?processId=` is required
  (400 without it), and test start/stop take `processId` in the body
  (404 for an unknown id). `process.ts` passes its own id; the UI passes
  `process.id` (`startAquariumTest(processId, payload)`,
  `stopAquariumTest(processId)`).
- `mpt.ts getMainChannels` - the profile catalog's stored metrics (Wh,
  max W) need a light's channel limits. They are now computed against a
  deterministic reference light (oldest process, `ORDER BY id`), not
  whichever row came first.

Open, by decision or by stage:
- The profile catalog (templates, curves, programs, week/month/year) is
  one library shared by all lights. Live output is per process. If lights
  with different channel sets ever share one fleet, the catalog needs a
  per-light-model scope.
- Dashboard: `AQUARIUM_ID = 'aquarium'` placeholder (cookie keys) and
  `MainLightTab` taking the first light process. Both become
  per-aquarium (the Aquarium Control node id; the light attached to it)
  when the dashboard moves to real data.
- Existing seeds (light, control, weather nodes) use instance-less EdgeX
  device names (`aquarium-light-main-0-target`). They stay as-is (single
  instances, renaming would orphan EdgeX history); new nodes use
  `<seed_key>-<device>`.
- CAN arbitration ids are per profile, not per node instance (core
  section 87). This must be solved before a second physical node of one
  type goes on the same bus.

## Virtual aquarium - nodes, devices, simulation (2026-10-09)

Stage 2 of the virtual-aquarium development (section 2 has the product
plan). Everything is virtual except the light.

**Nodes and devices** (`plugins/nodes/*`, `plugins/devices/*`, seed
`migrations/022_seed_virtual_aquarium.sql`, EdgeX lists
`extra-res/devices/aquarium-*-devices.yaml` - generated together, keep
them in sync):
- "Planted Tank" = node `aquarium-control-01` (14 devices). Modules
  attached by `parent_id`: "Planted Tank CO2" (10), "Planted Tank Water
  Quality" (10), "Planted Tank Dosing" (20); the existing light is
  attached too.
- Each node type's `node.yaml` lists `parents:` and its device `devices:`
  roles. Each device row carries `capabilities.role`, and processes find
  devices by role.
- New device types:
  - aquarium-private: water-flow, pump-power, level-switch,
    volume-counter, gauge-pressure, do-saturation,
    do-concentration, nitrate, ammonium, bottle-level
    (raw, calibrated to ml by the process), pump-current; ph and
    conductivity were here too until 2026-11-20 - now the core's
    (`devices/standalone/sensor/{ph,conductivity}`, the same contract,
    EdgeX resources `PH` / `Conductivity`; the core's metal shop needed
    them, the two copies clashed in the device service);
  - core: `relay` (now with its EdgeX profile) and `timed-output`.
- `timed-output` semantics (fail-safe by design):
  - writing N > 0 = on for N ms from receipt;
  - writing 0 = off now;
  - the node acts on a value CHANGE only: restart = 0 then N; extend a
    lease = alternate N / N+1.
  Used for the fresh-water valve, the CO2 valve and the dosing pumps. A
  lost orchestrator can never leave them running.
- A failed sensor reports an impossible value (temperature -127, flow
  -1, pH 0, DO -1). Control processes range-check every reading.

**Simulation** - plugin `plugins/aquarium/`:
- `model.ts` - pure physics, no I/O. The module header lists what drives
  what. Rates are tuned "by eye but with sense". Offline check over 3
  days: 25 +/-0.2 C, CO2 window ~25-33 mg/L with pH 7.66 -> ~6.6,
  O2 ~105 % by day / ~99 % at night, CO2 storage ~0.33 bar/day.
- `simulation.ts` - process kind `aquarium-simulation`, one per aquarium
  (`node_id` = its Aquarium Control; seed 023 "Planted Tank
  Simulation"). Each tick it:
  - reads all actuators and plays the firmware (pump ramp, timed-output
    windows);
  - takes the attached light's measured power, or `lightSchedule` when
    no light is attached;
  - advances the model by real elapsed time (a gap is fast-forwarded,
    max 24 h);
  - writes sensors of SIMULATED nodes only, when changed (analog every
    `publishIntervalSeconds`, switches immediately), and an unchanged one
    again every `refreshIntervalSeconds` (default 60 - a real sensor
    reports at rest too; without it the bubble counter with the CO2 valve
    closed went "stale" = a failed sensor, 2026-10-19).
  Runs while ON and while at least one node of the aquarium is
  simulated. Publishes the model snapshot as process metrics.
- `config.params` = SimParams (room range, tap water, KH, CO2 injection,
  bubbles/min, dosing rates, fertilizer composition, clogging rate).
- `config.faults` = fault injection (sensor failures, pump jammed,
  heater stuck, overflow blocked, leak, no fresh water, valve leak, CO2
  valve stuck / regulator drift, biofilter crash, dosing pump jammed /
  hose clogged per channel).
- `config.actionRequest {id, action, channel?, probe?}` = one-shot
  physical acts: cleanFilter, refillCo2, refillBottle, triggerBloom,
  fishDeath, calibrateProbe, reset.
- Equipment and Biology come from the aquarium's control process config
  (`equipment`, `biology`). An empty Biology runs on DEFAULT_BIOLOGY,
  reported as `biologyDefaults: true` in the metrics.
- `context.ts` - shared by all aquarium kinds:
  - topology by id and role (the aquarium node + `parent_id` modules,
    the control and light processes by `node_id`), cached for 30 s;
  - `createWindowTracker()` for timed outputs.
- `api.ts` - `GET/PUT /aquarium-processes/:processId/state`, backed by
  table `aquarium_process_state` (migration 023). It holds the runtime
  state of any aquarium process that must survive a restart: model
  state, counters, calibration curves.

Performance note: every device read goes through EdgeX core-command
(no cached batch read in core yet). The simulation does about 11
actuator reads per second plus the light every 5 s. Fine on a PC; on a
Pi, a cached batch-read route in core is the first optimization.

## Aquarium Control process (2026-10-09)

Stage 3. Process kind `aquarium-control` (`plugins/aquarium/control.ts`),
one per aquarium, `node_id` = its Aquarium Control node. Seed 024
"Planted Tank Control" carries the user's Equipment numbers. Seed 024
also links the light process by `processes.node_id` - before, it was
linked only through `config.lightNodeId`.

- Config sections and defaults live in `controlConfig.ts` (shared by
  process and UI): `equipment`, `biology`, `heater`, `pump`,
  `aeration`, `uv`, `treatment`, `waterChange`, `optionalFilter`,
  `lowLevel`, `cartridge`. Other modules and the simulation read
  `equipment`/`biology`/`lowLevel`/`optionalFilter` from this process.
- Behavior: see the file header (heater interlocks, the stepless pump
  closed on a target flow in L/h, aeration schedule/O2 with fallback,
  water change in metered doses with its guards, UV + Treatment,
  level stops, cartridge).
- Flow calibration (O7/T5):
  - "Filter cleaned - calibrate" in the panel stops the pump until the
    flow settles, sweeps 0 -> 100 % over `pump.calibrationMinutes`
    (default 3), and stores L/h per 1 %;
  - readings are shifted by `calibrationLagSeconds` (default 4: pump
    ramp + the sensor's update interval);
  - the curve is stored per filter path: `clean`, or `optional` while
    the optional filter is in line. The person turns the bypass valve,
    then flips "put in line" in the panel;
  - clogging = 1 - flow / curve(power).
  Live check: a 1-minute test sweep gave a curve within 3-10 % of the
  simulated truth.
- Commands = `config.actionRequest {id, action}`: calibrateFlow /
  filterCleaned, cancelCalibration, cartridgeReplaced, uvLampReplaced,
  treatmentStart, treatmentStop. A request older than 10 min is ignored.
- Persistent state (curves, lamp hours, cartridge baseline, water-change
  slots done today, the running dose) goes to `aquarium_process_state`.
- WEM: errors (sensor failures, overflow/low level, dose failures, valve
  leak, overheat) set critical; warnings (heater blocked, flow
  unreachable/uncalibrated, cartridge, UV lamp, O2 fallback);
  messages (each dose, calibration done, replacements, treatment).
- UI (`plugins/aquarium/ui/`): `AquariumControlPanel` (live state +
  service buttons); `AquariumControlSettingsSection` with tabs Equipment
  / Biology / Heater & Pump / Aeration & UV / Water change / Level &
  Filter. Paired limits are validated, and an invalid pair is not staged.
  `fields.jsx` is the small form kit shared by the modules.

## CO2 Control, Water Quality, manual tests and calibration (2026-10-09)

Stages 4-5.

**CO2 Control** - kind `aquarium-co2-control` (`plugins/aquarium/co2.ts`).
One per CO2 Control node (`node_id`); it finds its aquarium by the node's
`parent_id`, and an unattached node gives a warning. Seed 025. Settings
are in `co2Config.ts`.
- Modes:
  - schedule;
  - pH target (two hysteresis fields);
  - **pH drop** (default) - target = morning baseline - 1.0. The baseline
    is the average pH of the last 10 min before the window opens, once a
    day;
  - CO2 mg/L - pH target via the latest KH manual test, with
    `khFallback` if none.
- Never in the dark. The window is the light period from the attached
  light's `/dmctw` plan (shared `createLightPeriodCache` in
  context.ts), minus/plus offsets, or a schedule without a light. The
  light period is where the plan is above 10 % of the day's maximum
  (2026-11-07): the night's moonlight (under 1 W) used to make it "all
  day", the window "23:00-23:00" never opened and dosing took midnight for
  the dawn.
- A failed pH sensor -> schedule. No baseline yet -> schedule until the
  next window.
- Fish safety: pH below minimum or O2 below minimum closes the valve
  (error). Optional interlocks: no flow, low level (warning). Emergency
  aeration below `aeration.o2Emergency` (default 70 %) is done by the
  base process in any aeration mode (T4).
- Valve = timed-output lease of `leaseSeconds` (60), renewed every third
  of it, alternating N / N+1.
- Bubbles: rate over the last minute.
  - Open and settled (`settleSeconds` 120): warning/error band -
    "adjust the CO2 regulator".
  - Closed and settled: any bubbles = valve leaks.
- Storage % between `equipment.co2MinBar` and `co2FullBar`. Daily
  pressure and bubble count are kept 60 days in the process state.
  Days left come from the pressure trend over `storage.trendDays`.
- The node's status LEDs show the worst state (`driveStatusLeds`,
  context.ts). The buzzer is not driven yet (WEM casting to nodes, R1 -
  a later signaling pass).

**Water Quality** - kind `aquarium-water-quality` (`waterQuality.ts`),
one per WQ node, seed 027.
- Each probe is optional: DO %/mg/L, EC (+ TDS = EC x 0.64), NO3, NH4.
- Zone limits in `wqConfig.ts` (O2 as agreed: red < 50, yellow 50-70,
  green 70-110, yellow 110-130, red > 130 %).
- A failed probe is an error.

**Manual tests and probe calibration** (T7/N4), aquarium-wide:
- Storage: tables `aquarium_manual_tests` and `aquarium_calibrations`
  (migration 026), keyed by the aquarium node id.
- Routes in `plugins/aquarium/api.ts`:
  - `GET/POST /aquarium-manual-tests`, `GET .../latest`,
    `DELETE .../:id`;
  - `GET /aquarium-calibrations/latest`, `POST /aquarium-calibrations`.
- The services run in the BASE process (`aquarium-control`), so the pH
  reminder works without a Water Quality module:
  - one combined "Manual tests due: ..." warning
    (`manualTests.intervalDays`);
  - one "Probe calibration due: ..." for installed probes
    (`calibration.intervalDays`);
  - "Calibrate: pH reads X, test Y" when a test < 6 h old differs from
    the probe by more than `manualTests.tolerance` - the probe's reading at
    the test's time (2026-11-13: the mean of its series `<probe>.main`
    over +-10 min around it, once per test; no history then - no
    comparison), not its reading now: in a CO2 morning the pH moves by more
    than the tolerance within hours;
  - `services` in its metrics.
- The simulation takes people's records in (`applyRecords`, model.ts):
  - a test is the truth at that moment (KH, NO3, NH4 directly; pH via
    CO2) - only one measured after the newest applied of its parameter
    and within a day of now (2026-11-06, `sync.testAt`): a test entered for
    the past (yesterday's, the demo's seeded history) is not the water now;
  - a calibration resets that probe's drift. Probes drift slowly in the
    model, so the reminders and mismatch checks have something real to
    catch.
- The base process's `metrics.services` carry the intervals too
  (`testIntervals`, `calibrationIntervals` - the installed probes'):
  a planner (the demo's service visits) does what runs out before its next
  visit, not only what is already due.
- UI: `TestsAndCalibrationCard` (in the Aquarium Control panel; meant
  for the dashboard too); "Calibrated now" records a calibration. The
  buffer-based calibration wizards are a later step.

## Nutrient Dosing (2026-10-09)

Stage 6. Kind `aquarium-nutrient-dosing` (`plugins/aquarium/dosing.ts`),
one per dosing node, attached by `parent_id`, seed 028. Settings are in
`dosingConfig.ts`.

- **Channels.** 5 channels, user-named (N, P, K, Fe, Micro), each with
  a daily norm in ml.
- **Daily dose.** One dose per channel a day before photosynthesis
  (Q2): at a set time, or `beforeLightMin` before the attached light
  comes on (falls back to the time, with a warning, without a light).
  A missed time is caught up within 2 h. Channels run sequentially with
  `pauseSeconds` between them.
- **Fail-safe dose.** Each dose = ONE timed-output window of
  `dailyMl / rate` ms, so the node ends it alone. Low water level stops
  it if the base module's `lowLevel.dosing` is set.
- **Pump current** while running must stay in `current.minMa..maxMa`
  (dry run / jammed).
- **Bottle levels.** Raw counts are turned into ml through a per-bottle
  calibration table, interpolated (`mlForRaw`). Reserve warning; days
  left = ml / daily norm.
- **Daily check (Q5).** Once a day, just before the day's dose, and
  since the last refill (a refill = the level jumps up by more than
  10 % of the bottle), the level drop is compared with the ml
  dispensed:
  - a warning once beyond `check.warnPercent` (5);
  - an error beyond `check.errorPercent` (10), which stays active until
    the next check or a refill.
  Only after `minDispensedMl` (100), because the level sensor's few-ml
  noise would dominate small volumes. Never during calibrations.
- **Batch calibrations** (answer 20), via `actionRequest`:
  - levels: `levelCalStart {channels, portionMl}` (empty bottles = point
    0) -> `levelCalStep` per poured portion -> `levelCalFinish`. Every point
    (point 0 too) is pending until its channel's reading has risen above the
    last point by more than 15 raw and settled - two readings agree, or the
    step is 10 s old (the level sensor updates once per analog interval)
    (`stepLevelCalibration`, each tick); not risen in 2 min - no
    point, with a message, but the portion counts in the next points' volume
    (`levelCal.steps`; before 2026-12-27 it was lost and the table read low); the finish waits for the pending steps. Metrics `levelCal.pending` - the UI
    holds "next" while a point is recorded. A table whose readings don't
    rise with the volume is dropped at load (`levelTableValid`, a message:
    calibrate again) - 2026-11-13: points taken before the sensor followed
    the portion bent every table, the daily check then saw +52 %;
  - pumps: `pumpCalStart {channels}` (full bottles) -> pulses of
    `pulseSeconds` (30) with `pauseSeconds` (10) until the level shows
    empty (two pulses with no raw change > 15, or ~0 ml). Rate =
    bottle volume / effective pulse time. The current is not used (Q4).
- **UI.**
  - `DosingPanel`: channel table, today, the last days, and both
    wizards. For a SIMULATED dosing node the wizard also performs the
    person's step in the model (simulation actions `emptyBottle` /
    `addToBottle {ml}` / `refillBottle`, with `channels`) and waits 7 s
    for the sensors to publish before telling the process.
  - `DosingSettingsSection`: tabs Channels / Checks & Calibration, with
    validated pairs.
- **Live check.** The level wizard for channel N (500 ml portions)
  stored a 5-point non-linear table, and a full bottle then read
  1996/2000 ml.

## Dashboard on live data, gauges, history, simulation controls (2026-10-09)

Stage 7. The dashboard draws a REAL aquarium. The 60-second demo stays
as a separate mode ("Play demo"); it is also shown when no aquarium
exists.

**One definition of the measured values** - `plugins/aquarium/gauges.ts`
(`GAUGE_DEFS`):
- What it defines: each gauge (scene or not - room temperature is
  History/Configuration only; NO3 and NH4 joined the scene on
  2026-10-10 as a small row under O2/pH, placement provisional), its values, which
  module's process metrics they come from, default limits and WEM
  levels, modes and graph period.
- `snapshotFrom(aquariumNodeId, nodes, processes)` builds the
  aquarium's live state by module, found by `parent_id`/`node_id`. It is
  used by the base process and the dashboard alike.
- A value's settings = `gaugeSettings()`: the base process config
  `gauges["<gauge>.<value>"] = {limits, target, wem}` over the defaults.
  This is the ONLY place a value's limits live:
  - the gear popup and the Configuration tab write it;
  - the base process raises the zone WEM with the configured levels;
  - the Water Quality node's LEDs read the same limits;
  - `wqConfig` keeps only the TDS factor.
- Salinity became conductivity (EC) everywhere, the demo included. The
  pump's 10 speed levels became power %, the demo included (O5).

**History** (superseded 2026-10-16 - see "Time series" below; the table
is empty, kept until it is dropped) - table `aquarium_history` (migration
029). The base process wrote one row per aquarium per minute:
- all gauge values, with activities as the share of the minute they
  were on;
- `power.<device>` W, from equipment powers: `pumpWatts`,
  `aeratorWatts`, `uvWatts`, `heaterWatts`, and the light's measured
  W;
- counters `counter.freshL`, `counter.bubbles`, `counter.dosedN` (the
  dosing process now keeps `totalMl`);
- bottle levels, dosing-pump and UV activity.

Snapshots are taken every 10 s and averaged per minute. Kept 2 years.
Routes:
- `GET /aquarium-history?aquariumNodeId&from&to&keys&points` -
  `date_bin` averages, used by the graphs and the History tab;
- `GET /aquarium-statistics` - counter growth, CO2 storage pressure
  drops (refills ignored), energy Wh per device, used by the Statistic
  tab.

**Dashboard** (`plugins/aquarium-dashboard/ui/`):
- `useAquariumLive(aquariumId)`:
  - aquariums = Aquarium Control nodes; a header select appears when
    there is more than one;
  - lists nodes and processes every 30 s, with live metrics overlaid;
  - returns the module processes, the snapshot and `elements`.
- `liveModel.js` `liveElements()` gives the same shape as
  demoElements:
  - an absent module -> its elements "absent" (grey placeholders, T1);
  - device states from the processes' on/off;
  - a `water` element with `level` normal/overflow/low;
  - bottles = dosing channels, with `percent` null until the level is
    calibrated.
- The scene's water level (answer 8): overflow raises the water to the
  top with a translucent red layer over the elements above the normal
  line; low drops it to half the depth; both are red.
- Gauge graphs and the History tab take their curves from
  `seriesSource.jsx`: the demo shapes, or `LiveSeriesProvider` (the
  history route, cached per key/range).
- The History tab's charts (2026-10-30, the user - the energy's and the
  heating's style): the curves' field and the activities' strips lightly
  tinted, two light grey lines (the top, the bottom); the black background
  and its switch dropped. A channel's `darkColor` - by CSS in the dark
  theme (`--aq-line-<id>`).
- Per-gauge views are kept in the cookie `aquarium.<nodeId>.dashboard.*`
  (the demo's: `aquarium.demo`); the tab and the chosen aquarium in
  `aquarium.dashboard`.
- Tabs on live data:
  - Service - maintenance from the base process (UV lamp hours, due
    tests and calibrations, next water change, cartridge, CO2,
    bottles, clogging) plus `TestsAndCalibrationCard`;
  - Logs - the aquarium's processes only, via core's new
    `/log-messages?processIds=`;
  - History - the plot area is black by default, with a "Black
    background" switch back to the page's own (remembered in
    `aquarium.history`); channels too dark for black have a `darkColor`;
  - Main Light - the light attached to this aquarium;
  - Statistic;
  - Configuration - persisted;
- Simulation controls (S2) are no longer a dashboard tab (2026-10-10):
  they are the `aquarium-simulation` process panel
  (`plugins/aquarium/ui/SimulationPanel.jsx`) on the Simulator page -
  the model's truth, fault toggles (dosing per channel), a person's
  physical acts, and "Take test samples" (files KH/pH/NO3/NH4 from the
  truth with a drop test's error). Its on/off is the Simulator row's own
  switch. Simulation processes are not listed on the Processes page
  (core `ProcessesList.jsx`).
- Simulated bottles hold fertilizer or water (`bottleWater`).
  Calibrations fill with water (answer 20), so they no longer dump
  "fertilizer" into the tank.
- The weather has no rain sensing yet: a present station draws its
  cloud without rain.

## Calibration wizards (2026-10-09)

Stage 8 (N3). All calibrations the user described now have a UI:
- **Flow** - Aquarium Control panel: "Filter cleaned - calibrate" (with
  progress and cancel).
- **Bottle levels and dosing pumps** - DosingPanel wizards (stage 6).
- **Probes** (pH, EC, NO3, NH4, DO) - `ProbeCalibrationWizard`, opened
  from `TestsAndCalibrationCard` ("Calibrate..."):
  - steps: intro -> each reference solution in turn (pH 7.00 / 4.01,
    EC 1413 uS/cm, NO3 10 / 100 mg/L, NH4 1 / 10 mg/L, DO 100 % in
    air) -> live reading polled every 2 s, "stable" when 5 readings
    stay within the procedure's tolerance -> Record;
  - the summary gives offset (+ slope with two points);
  - Save posts `aquarium_calibrations` with `data {points, slope,
    offset}`.
- While a probe is calibrated, the wizard sets
  `calibratingProbe {probe, until}` (30 min) on the process owning the
  probe's node:
  - CO2 Control then publishes no pH and keeps the valve closed
    ("pH probe calibration");
  - Water Quality publishes that value as null;
  - so the base process raises no zone WEM for it.
  Cancel or Save clears the flag.
- For a simulated node the wizard also does the person's part in the
  model: simulation action `probeInSolution {probe, value|null}`. The
  probe then reads the solution + its current drift - exactly what the
  calibration corrects. Saving a calibration removes the drift in the
  model (`applyRecords`).
- The correction is recorded for the future firmware (the node's probe
  interface applies it). Today's control uses the probe's reported
  value.

Live check: a pH probe "in buffer 7.00" read 6.986. The CO2 process
showed pH null, valve closed, reason "pH probe calibration".

## Node signaling - WEM cast to nodes (2026-10-09)

R1: "a node signals any WEM by configuration".
`driveNodeSignaling()` (`plugins/aquarium/context.ts`) is called by
every module process for its own node.

- **What to signal.** `config.messageGroupIds` - the core's message
  groups, the same mechanism the light panel and the annunciators use.
  Picked on the module's settings tab "Signaling" (`SignalingField`).
- **LEDs** (CO2, Water Quality, Dosing nodes) show the worst of the
  process's own state and the selected groups' state.
- **Buzzer** (all four nodes, role `buzzer`) sounds only for the
  selected groups, through the core's alarm policy: `determineAlarmPlan`
  + `driveSoundOutput`, so Message Levels decide the mode, beeps and
  repeat. It is silent with no groups selected.
- **Fail-safe** (lost orchestrator) is firmware-side: LED Alarm always;
  the buzzer only if enabled for the node, default off. See each node's
  README.

Also fixed after live fault tests:
- A jammed pump or blocked loop (almost no flow at real power) is
  reported as "No flow at X % pump power" instead of "clogging 100 %".
- The CO2 valve-leak check waits 2 x settle + 1 min after closing, with
  a threshold of 5 bubbles/min. Fading bubbles had raised a false
  alarm.
- A pump or flow calibration interrupted by a restart is cancelled with
  a message, because its result would be wrong.

Live-verified 2026-10-09 (evening):
- **Pump calibration.** Channel N measured 0.995 ml/s (model truth
  1.00). The batch run for P/K/Fe/Micro measured 1.042 / 0.952 / 0.995 /
  1.093 (truth 1.05 / 0.95 / 1.00 / 1.10), all within 0.8 %.
- **Daily dose.** All five channels dosed their norms in sequence.
- **Two false alarms found and fixed.**
  - "0 mA" on doses of a few seconds: the simulation now publishes pump
    currents immediately.
  - The level check fired every tick right after 20 ml: it now runs
    daily with a 100 ml minimum.

- **Node signaling.** With the "Aquarium" message group containing
  Planted Tank Control and selected on the Water Quality node, a
  jammed-pump error lit that node's LED Alarm. Its buzzer stayed silent
  while Message Levels had error level 1 = "off", and sounded once it
  was set to "constant". The test setup was reverted.

## Restart robustness (2026-10-10)

Found after the user stopped the system for a night (~8.5 h).

- **Simulation gap = fail-safe.** The model used to fast-forward a gap
  with the actuators as they were when the orchestrator stopped. The
  heater had been on, and the water came back at 27.4 C. Now a tick gap
  longer than 30 s (the nodes' default fail-safe timeout) is played as
  the nodes live it:
  - the last actuators for 30 s;
  - then the fail-safe states from the node docs: heater, CO2, dosing,
    fresh water and UV off, aeration ON, the pump and the light at
    their last level;
  - in 10-minute chunks with the time of day moving (room temperature).
  Logged as "aquarium model caught up a gap in fail-safe".
- **WEM debouncing** (`createMessageDebouncer`, context.ts) for every
  aquarium process. A message is raised only after its condition has
  held a while: 10 s by default, 30 s for no-flow / heater blocked /
  flow unreachable, 60 s for a value outside its zone
  (`aquariumHoldMs`). The critical/warning flags and the node LEDs
  follow the debounced lists. Protective ACTIONS (heater off, CO2
  closed...) are never delayed. Before this, the first ticks after a
  restart (readings not published yet, the pump still ramping) raised
  false "sensor failed" / "no flow" errors.
- **CO2 after a restart** starts from "valve closed" (the node went
  fail-safe). A needed valve reopens with a fresh lease, and the bubble
  checks wait their settle time again. Before, a false "bubbles 40/min
  out of band" came up while the bubbles were ramping.
- **pH drop with a missed morning.** The baseline is taken before the
  window opens. If the system was down then, the last baseline up to
  3 days old is used (with a warning) instead of the whole-day schedule
  (the valve open all day).

## Batch device reads (2026-10-10)

Every aquarium process reads all its devices in ONE call per tick:
`readValues()` in context.ts -> core `POST /devices/values` (Rasbora
AGENTS.md section 88), falling back to single reads on an older core.
- the simulation: all actuators + the light's channels;
- control: 8 sensors;
- CO2: 6;
- Water Quality: its probes;
- dosing: 11.
The light simulation and the light control's per-channel actual-power
reads are batched too. The light simulation caches its targets' static
capabilities (min/max) for an hour.

## AQUARIUM V3 layout and the three filter cartridges (2026-10-10)

The scene follows the user's `images/AQUARIUM V3.png` (scene = mockup
* 0.966, measured on the tank walls):
- Gauges in two sizes only (r 92, r 63). NO3, NH4, EC on Temp's row,
  O2 and pH on the row below, one pitch, symmetric about the center line
  between the two diffusers (`CENTER_X`, `PITCH` in
  `AquariumInfoPanel.jsx` - derived, not hand-placed).
- The CO2 group (diffuser, cylinder, gauge, lines) moved right
  (`CO2_SHIFT`); the UV moved right; the UV lamp's bend keeps the same
  gap to the glass as its legs (derived in `UvSterilizer`).
- The glass panes end in a straight cut with small ground edges.
- The CO2 gauge is dynamic: its analog face is the cylinder pressure
  alone while no CO2 is supplied, pressure (big) + bubbles per minute
  (small, `co2Days.bubbles`) while it is. Generic: a value with
  `shownWhen: '<on/off key>'` shows on the analog/digital faces only
  while that value is on (`valuesForMode`); the graph always keeps it.
  The bubbles' default band = the CO2 process's default bubble band.
- The old "Filter service in" gauge is now `supply` - only the supply
  pressure, wired to the filter head's inlet side.

**Three filter cartridges** - like the fertilizer channels: base process
config `cartridge.list [{name, capacityL}]` + `warnPercent` /
`errorPercent` (replaces `equipment.cartridgeL` and `cartridge.warnLeftL`).
Each has its own meter baseline (`cartridgeBaselinesL`; a saved single
baseline from before is carried over to all three on load), share left,
days left (by the daily water change) and WEM (`cartridge_<n>`).
`cartridgeReplaced {index}` resets one. Metrics `cartridges[]`; history
`cartridge<n>.level`; the dashboard elements `cartridge<n>` (kind
`cartridge`) fill each housing to its share in green/yellow/red with its
name, liters and days, as the bottles do; Service lists each cartridge,
History has their curves.

## AQUARIUM V4: no tabs under the scene, Config popup (2026-10-10)

After the user's `images/AQUARIUM V4.png` and follow-ups:
- The scene's viewBox ends at the bottom glass's outer edge and the tank's
  bottom corners are square; the Service block (`ServiceBlock.jsx`, was
  the Service tab) - photo + Maintenance, joined without a gap - is
  attached right under it, same width. Rounded corners only at the outer
  bottom of that block (and the glass tops' small ground edges).
- The Config button (an opaque tile with a dark gear, no border or
  shadow) sits in the
  Maintenance title row, its right edge in line with the badges below.
  The title row stays put; only the items under it scroll (both reserve
  the scrollbar's width - `scrollbar-gutter: stable`).
  It opens `AquariumConfigModal.jsx`: a wide (xl) popup as tall as the
  page with the tabs Main Light, History, Manual Tests, Calibration,
  Statistic, Configuration, Logs. Only the open tab is mounted; the open
  one is kept in `aquarium.dashboard.tab`.
- Manual Tests and Calibration are `ManualTests` / `ProbeCalibration`
  from `plugins/aquarium/ui/TestsAndCalibrationCard.jsx` (the Aquarium
  Control process panel still shows both in one card); in the demo they
  show a "real aquarium only" note.

## AQUARIUM V5: light panel, cabinet, control panel, photo gallery (2026-10-11)

After the user's `images/AQUARIUM V5.png` (replaces the V4 layout above):
- **No card around the dashboard** - it draws right on the page. The
  demo has no button any more: it plays when there is no aquarium, or
  with `?demo` in the page address (`#/?demo`; read from the hash - a
  plugin can't import react-router). The demo element table still shows
  under it then.
- **Light panel on top** (`LightPanel.jsx`, was the Main Light tab): the
  light process's own Control tab in its compact form, `AquariumLightStrip`
  (`controls="strip"`, 2026-11-09 - see "Narrow screens" below); Processes shows
  the tab with `controls="fastTest"`, the Service popup with `controls="all"`. Shown /
  hidden by the Light icon (`aquarium.dashboard.lightPanel`); the icon is
  disabled when no light is attached.
- **Cabinet** (`AquariumCabinet.jsx`) under the tank (V5, reworked by
  `images/AQUARIUM V20.png` 2026-10-19): a square top board as wide as
  the tank - it carries the tank and is the body's top too (the body has
  no top board of its own: square on top, rounded outside only at the
  bottom); the body's sides and bottom around one opening, on two black
  rubber feet. Six radii in all: the body's two bottom corners and the
  opening's four. One wood color (`panelTheme.js` `CABINET`), a seamless
  SVG noise grain (bands, streaks, rare darker fibers, lighter streaks)
  and thin darker outlines. Each piece is one board with a slightly
  slanted grain (`GRAIN_DEG`: top board 1 degree, body 3, both down to
  the right; chosen after the mitred side boards of commit dfeaea9
  showed too much grain at the joints). The opening is split by thin
  vertical **posts** (`SIZE.post` 1cqw, the body's boards 2.4cqw) into one
  part per child, side by side by `columns` shares (`[3, 2]` - photo,
  control panel): a post is square at both ends, outlined, its grain
  along it (a vertical tile, `woodTile(true)`, 2 degrees off); the parts
  share the width left by the posts, so each keeps its width / height
  ratio. Sizes are shares of the width in container units (`cqw`, the
  dashboard root is the container), taken from the mockups.
- In the cabinet: the **photo** (`PhotoBlock.jsx`, fixed 516:228 crop of
  the newest photo; none - a light-grey "no photo, click to add" note;
  the demo shows the bundled sample) and the **control panel**
  (`ControlPanel.jsx`, was `ServiceBlock.jsx`): the nameplate (aquarium
  name in a slanted serif, a chooser when there are several aquariums),
  the icons Light / History / Tasks / Config (`controlIcons.jsx` - one
  line style in `currentColor`, transparent, hover lifts and colors
  them, Light's outline is green while its panel is shown), then the maintenance list
  (title row fixed, items scroll). Every clickable element has a title
  saying what it does.
- **Popups** (`DashboardPopups.jsx` on `DashboardModal.jsx`): all as wide
  and as tall as the page. History: Parameters / Logs / Statistic.
  Tasks: Manual Tests / Calibration. Config: the Configuration table.
  Photos (click on the photo): the gallery. Open tabs are remembered
  (`historyTab`, `tasksTab`).
- The water filter has no top bar any more (`images/filter-1.png`); both
  lines (supply gauge on the left, refill pipe on the right) join the
  head at the back plate's mid-height (`FILTER_INLET.y`). V15
  (2026-10-19): the filter is larger - its bottom-left corner fixed
  (`FILTER_CORNER`), its scale (proportions kept) computed so its top
  (`WATER_FILTER_BOX`) is level with the large gauges' top; the supply
  gauge a little up and left; the refill pipe's vertical run follows the
  filter's right side (`REFILL_RUN` + `REFILL_BEND` from the inlet).
- **Photo gallery** (`PhotoGallery.jsx`, `photosApi.js`): search by name,
  source filter (uploaded / camera), upload, a row per photo: thumbnail
  (opens it), name edited in place, date, author avatar, open / delete
  (with confirm). Records: `aquarium_photos` (migrations/030) - node,
  `media_id`, `title`, `source` (`upload` | `camera`), `author_user_id`,
  `created_at`, `data` jsonb (free data, the AI analysis goes under
  `data.ai`). Files: the core Media Store under the plugin scope
  `plugin-aquarium/photos/node-<id>/` - `original.<ext>` + `preview.jpg`
  (core `MEDIA_PREVIEW_MAX_SIDE`). Routes (`plugins/aquarium/api.ts`):
  `GET /aquarium-photos` (paged, `search`, `source`), `GET
  /aquarium-photos/latest`, `GET /aquarium-photos/:id/original|preview`
  (immutable cache), `POST /aquarium-photos?aquariumNodeId=` (multipart,
  session required, author = session user), `PATCH /aquarium-photos/:id`
  (`title`, merge into `data`), `DELETE /aquarium-photos/:id` (row +
  files). Automatic photos (a camera) are not wired yet - the `camera`
  source is reserved for them.

## Authors, Calibration table, Config -> Aquarium (2026-10-11)

- **Authors.** `aquarium_manual_tests` and `aquarium_calibrations` got
  `author_user_id` (migrations/031); their POST (and the test DELETE)
  now need a session and record the session's user. Gauge settings are
  saved through `PUT /aquarium-gauges/:processId {key, entry}` - one
  `gauges["<gauge>.<value>"]` entry written atomically (jsonb, no
  read-modify-write of the whole map), stamped `updatedBy` / `updatedAt`
  by the server and logged in the command log (core `logCommand`, now in
  the plugin context). The first column of Manual Tests, Calibration and
  Config -> Parameters is the author's avatar (Parameters also ends with
  the date of the last change) (`plugins/aquarium/ui/
  AuthorAvatar.jsx`; a dash for older records / untouched defaults).
- **Calibration** (`ProbeCalibration`): a table of every calibratable
  probe - author, probe, what the calibration is and how it goes
  (`CALIBRATION_INFO`), last calibration, status (Not installed / Never
  calibrated / Due / Calibrated - from the base process's services),
  Calibrate (the wizard; disabled when not installed). The Aquarium
  Control panel's card now stacks tests and calibration.
- **Config popup tabs**: Aquarium and Parameters (the former table).
  Aquarium (`tabs/AquariumProfileTab.jsx`): the name (= the node's name,
  core rename), purpose and strategy, address and coordinates, the
  responsible person (name, phone, email) - `aquarium_profiles`
  (migrations/031, `GET/PUT /aquarium-profiles/:nodeId`, stamped with
  who saved it) - then the tank (volume, evaporation surface length x
  width with its area, water depth to the substrate - the control
  process's `equipment`; `waterDepthCm` is new, information only for
  now) and fish and plants (one row small / medium / large), which are the
  control process's `biology` config (same values as its Biology settings tab; empty =
  simulation defaults, shown as placeholders).
- The dashboard's History -> Logs shows who read a message (core
  `ReadByAvatar`, in place of the X button and as wide as it).
- Every author avatar's tooltip is the user's role and name (core
  `userTitle`, Rasbora AGENTS.md section 89); the author rows the
  routes return carry `author_roles`.

## Config -> Devices: every device, switched on / off (2026-10-11)

- The Config popup's tabs: Aquarium, **Devices**, Parameters.
  `tabs/DevicesTab.jsx` lists every device an aquarium can have as
  cards that wrap with the width, grouped by module. A card
  = one piece of equipment and its device roles (as `plugins/nodes/*/
  node.yaml` declare them; a dosing pump and its current sensor are one
  card), one group per module under a light grey line. Status by color, as on the scene: green active, dark grey
  switched off, light grey not installed ("Needs <module>" when the
  module node isn't attached).
- **Switching off** a registered device puts its ids into the control
  process's `disabledRoles` (roles are unique per aquarium); `plugins/aquarium/context.ts` leaves
  them out of the topology, so every aquarium process (control, CO2,
  water quality, dosing, simulation) treats them as not installed -
  within the topology cache's 30 s. A missing base sensor then raises
  the same messages as a broken one (e.g. no water temperature - the
  heater can't run): intended.
- **On the scene** a switched-off device is drawn as not installed (its
  scene device, a dosing pump / bottle) and its readings are dropped at
  once: each gauge value lists the device roles it comes from
  (`gauges.ts` `ValueDef.roles`), and `valueInstalled` (module attached
  and none of its roles off) decides for the dashboard (liveModel.js),
  the history samples and the gauges' WEM checks alike - the snapshot
  carries `disabledRoles` from the control config.
- Two cards are not node devices: the extra filter (`optionalFilter` -
  its name per aquarium, "Sand Filter" here; the switch is its
  `present`) and the main light (an attached Light Control node -
  managed on its own page, no switch).
- Icons: `deviceIcons.jsx` - the control panel icons' line style
  (`controlIcons.jsx` `Svg`), each drawn after its scene device; probes
  carry their quantity as a label.
- **Missing devices too** (2026-10-11): the control process publishes
  `installedRoles` (its topology's roles - switched-off ones are already
  out of it); `gauges.ts` `roleMissing` (switched off, or not on any of
  the aquarium's nodes once that list is known) is what `valueInstalled`
  and the scene (liveModel.js) check - so an aquarium without a device
  (e.g. no UV) shows it greyed out like a missing module.

## Second aquarium: Simple Tank (2026-10-11)

`migrations/032_seed_simple_aquarium.sql` + `extra-res/devices/
aquarium-control-02-devices.yaml` (generated from the Planted Tank's
aquarium-control rows - keep in sync): a second Aquarium Control node
(seed key `aquarium-control-02`, virtual, simulated) - no Nutrient
Dosing, Water Quality or CO2 Control node and no UV sterilizer device -
with its own "Simple Tank Control" (120 L, 80 x 35 cm surface, 40 cm
deep, 100 W heater, 800 l/h pump at a 500 l/h target, no extra filter,
some plants and 12 small fish) and "Simple Tank Simulation". No light
attached. The fleet's first real second instance: the dashboard's
nameplate becomes the aquarium chooser. Applying it: `migrate-extra`,
then restart `device-service` (EdgeX picks the new device list up at
start) and only then the orchestrator - started earlier, the simulation
logs one round of "no device with name ..." until EdgeX has them.

## Popups show only what the aquarium has (2026-10-11)

- Config -> Devices lists only the modules attached to the aquarium (the
  base always; the light only when attached); a device its module's node
  lacks stays a greyed "Not installed" card.
- Tasks -> Calibration lists only the probes the aquarium has
  (`services.probes`); with none the tab itself is left out.
- History -> Statistic: only the aquarium's resources - fresh water with
  its counter, CO2 with the CO2 module and its cylinder pressure sensor,
  each fertilizer with its pump, electricity per device it has
  (`roleMissing`), the light with the light module.
- **Group headings** in the popups: one style, `GroupTitle.jsx` - an
  <h3>, semibold, colored halfway between the body text and the
  secondary grey (`color-mix` of the theme's colors). Use it for any new
  group there.

## Config -> Main and Schedulers; connectors (2026-10-11)

- Config tabs (2026-10-11): Aquarium, **Main**, Devices, Parameters
  (since 2026-10-12: Control, Devices, Profile, Parameters).
  Their forms share `tabs/formParts.jsx` (FormCard with GroupTitle,
  Field, Unit, SaveRow).
- **Main** (`tabs/MainTab.jsx`) - equipment sizes, all of them module
  settings: the tank (moved here from Aquarium: volume, depth,
  evaporation surface), the heater power (with a heater), the filters -
  main (the bio-filter: `mainFilter.name`, its media volume is
  `biology.biofilterL`) and optional (`optionalFilter.name` /
  `.volumeL`; the name is the user's, e.g. "Sand Filter" - nothing in
  the code names it), CO2 (with the module: cylinder volume, working
  pressure = `co2FullBar`), Nutrients (with the dosing module: each
  channel in use, its name - dosing config `channels` - and bottle
  volume). **Bottle volume per channel**: `equipment.bottlesMl[i]`,
  empty = the common `bottleMl`; `model.ts` `bottleCapacityMl(eq, i)` is
  what the model, simulation, dosing and the scene use.
- **Schedulers** - removed 2026-10-12: every schedule moved to Config ->
  Control (a service's calendar icon).
- **Connectors** on the scene (gauge -> device lines): light grey only
  when the devices at both ends are unavailable; one available end
  keeps it drawn.

## Config -> Control: services (2026-10-12)

- **Form actions on the right** - project-wide: Save / Cancel / Add sit at
  the right end of their form or row (`formParts.jsx` SaveRow, the
  schedule fields, modal footers). On/off in forms - the slide switches
  (`CFormSwitch`), not checkboxes (a list to pick from keeps checkboxes).
- Config popup: one size narrower (`DashboardModal` `narrow` - the
  extra-large modal width, full height); tabs **Control**, Devices,
  **Profile**, Parameters. Forms there go into one column.
- **Profile** (`tabs/ProfileTab.jsx`, 2026-10-12 - replaced the Aquarium
  and Main tabs): one column by importance - Aquarium (name, purpose),
  Tank, Fish and plants, Filters, Heater, CO2, Nutrients, Location,
  Responsible person - one Save. Only the groups whose devices the
  aquarium's nodes register (a device switched off in Devices still
  counts): Heater with a heater, CO2 / Nutrients with their modules.
  Each filter (main / optional) has an efficiency selector - Low / Middle
  / High level (`mainFilter.efficiency`, `optionalFilter.efficiency`,
  default "middle"; the user's estimate, information for now).
- **Services** (`plugins/aquarium/services.ts`, control config
  `services`): filtration, heating, aeration, water exchange, UV always;
  CO2 / plant nutrition with their module. Per service `enabled` (ON/OFF)
  and `parents` (services, or `light` - the attached light). A parent
  switched off **locks** its dependants, transitively (`lockedBy`); a
  parent whose device stands now (no flow, light off) holds them
  (**forced idle**). Loops are refused in the form (`wouldCycle`); a loop
  that is there anyway (`servicesInCycles`) shows Error. Defaults follow
  the old built-in interlocks: heating, UV, nutrition <- filtration; CO2
  <- filtration + light.
- **Schedules** stay the modules' own settings: filtration / heating -
  `services.<id>.schedule` (default 24/7); aeration, water change, UV -
  control config; CO2 `window`, nutrition `timing` - their processes.
  **Schedule conflict** = the service is scheduled while a parent isn't
  (`scheduleGaps`; a parent on AUTO by its fallback schedule; the light's
  period isn't checked) - Warning, red calendar icon, the rows
  highlighted in the form. Saved rows are sorted by time.
- **AUTO** = the module's sensor mode: aeration `mode: "oxygen"` (with a DO
  probe), CO2 any mode but `schedule` (with a pH probe; switching off
  remembers the mode in `services.co2.autoMode`).
- Cards (`tabs/ControlTab.jsx`, `serviceModel.js`) - a grid like
  Devices, one card per service, laid out after `images/AQUARIUM V8.png`:
  icon + status badge side by side, the name, the **status line** (a
  large green "OK", else the first error / what locks or holds it / the
  first warning in small text, up to two lines, the full text in its
  title; a fixed-height block), ON / AUTO, the
  schedule and parents icons (a pair in one bold style). **Nothing moves
  with the values**: every row has a fixed height, the badge a fixed
  width (the longest value fits, tabular digits). Only what the card has
  is shown - AUTO only with its sensor, no switches / icons without a
  device - the empty rows keep their place: icon (green - switched on
  and fine, also while waiting for a parent; yellow / red - a warning /
  an error; grey - off, locked, absent), status
  badge - OK / Warning / Error or the live value in their colors (outline
  idle, filled while the device runs; title = why): filtration l/h,
  heating °C, aeration O2 %, water exchange `done / plan L` (control
  metrics `waterChangeToday`), CO2 pH, nutrition `done/due doses`; UV
  none. Messages map to services by process kind + code
  (`MESSAGE_OWNERS`; live `messages` from the fleet push).
- **Times are 24-hour** (`fields.jsx` `TimeInput`): a validated "HH:MM"
  text field (a native time input shows AM/PM by the browser's locale),
  committed on blur / Enter, "24:00" allowed for a window's end; every
  schedule field (TimesField, WindowsField, the dosing time) uses it.
- Popups over Config: the schedule form - `NestedDialog.jsx` (inside the
  popup's `.modal`: a second CModal would be outside its focus trap);
  the parents - `ParentsMenu.jsx` (fixed-positioned over the cards, below
  or above its icon, kept inside the window). Plugins can't import
  `react-dom` - portals via CoreUI's `CConditionalPortal`.
- **Not done yet (logic step)**: the processes don't read
  `services.enabled` / `parents` yet (ON/OFF and locks are UI only); the
  fallback "AUTO sensor failed or stale -> schedule -> no schedule:
  nothing + Error" is not implemented (readings' age is not checked).

## Config -> Parameters: cards (2026-10-12)

- `tabs/ParametersTab.jsx` (replaced the table `ConfigurationTab.jsx`):
  one card per measured value the aquarium has (installed gauges and
  their installed values - liveModel `installed`; on/off activities
  excluded). Left - a double analog gauge (SimpleRoundGauge, two
  values): the big one is the **target**, the small one the current
  reading, on the value's zones. Right - three rows: target / scale min
  / max; warning below / above + WEM level; error below / above + WEM
  level - the same gauge settings the gear popup edits
  (`gauges["<gauge>.<value>"]`, PUT /aquarium-gauges).
- Empty allowed: the target (not set yet - a service may later refuse to
  run without one), zone limits (no such zone), WEM levels (off).
  **Required**: the scale's min and max (the gauge can't draw without
  them); the limits must keep their order (min <= red < yellow <
  yellow > red <= max). An invalid field is red and not saved; fields
  save on blur / Enter.
- Every value fits the card, so the old list is gone.

## Config -> Dosing (2026-10-12)

- Tabs: Control, Devices, Profile, **Dosing**, Parameters. In every
  tabbed popup the tab strip stays put - only the content under it
  scrolls (`DashboardModal` `.aq-modal-scroll`).
  `tabs/DosingTab.jsx` - how much each service supplies (Control's
  schedules say when), cards only for what the nodes register, one Save:
  - Water exchange (fresh-water valve): `waterChange.dailyPercent` (with
    the liters a day / per dose), `minSupplyBar`, `expectedLpm`;
  - CO2 (CO2 module with a pH probe; without one there is nothing to dose
    by): `mode` - pH drop / pH target / CO2 mg/L target / schedule - and
    that mode's fields (`phDrop`, `ph`, `co2`);
  - Fertilizers (dosing module): `channels[].dailyMl` of the channels in
    use (Profile), with how long a full bottle lasts; `pauseSeconds`.
- `SimpleRoundGauge` `arc()`: arcs over 180 degrees need the SVG
  large-arc flag - a value with one zone over the whole scale (TDS) was
  drawn the short way round, downwards (fixed 2026-10-12).

## Config -> Calibration and System (2026-10-12)

- Tabs: Control, Devices, Profile, Dosing, Parameters, **Calibration**,
  **System**.
- **Calibration** (`tabs/CalibrationTab.jsx`): a card per calibration the
  nodes register - probes (ProbeCalibrationWizard, the same as Tasks ->
  Calibration), the flow curve (control `calibrateFlow` /
  `cancelCalibration`, on the current filter path), bottle levels and
  dosing pumps (DosingPanel's wizards, now `useDosingCalibration` +
  `BottleLevelCalibration` / `PumpCalibration`, shared with the process
  panel). Status: never / due / partly / calibrated / in progress, the
  last date (and who, for probes). Popups - NestedDialog, the probe
  wizard its own modal.
- **System** (`tabs/SystemTab.jsx`, catalogue `plugins/aquarium/safety.ts`):
  the safety rules as a matrix - conditions (low level, overflow, no
  flow, O2 critically low, O2 low for CO2, pH too low, overheating,
  temperature sensor failed) x services, a cell Stop / Force on / Error.
  Every switchable cell and threshold is **bound to the config field the
  process already reads** (`lowLevel.*`, `heater.stopOn*`,
  `co2.safety.*`, `aeration.o2Emergency`, ...) - so the matrix edits the
  real behaviour now; locked cells are built in. Rows only for
  conditions measured by registered devices, columns only for present
  services. Advanced: tuning values that were constants.
- Constants moved to config (defaults = the old values): control
  `safety.noFlowLph` (100; heater, CO2 - CO2 reads the control config -
  and the Control cards' "no flow"), `safety.overheatC` (2),
  `waterChange.noProgressS` / `leakLiters` / `leakWindowMin` (20 s, 0.5 L,
  10 min); dosing `timing.catchUpMin` (120); CO2
  `phDrop.baselineMaxAgeDays` (3).
- Next (logic step): one shared evaluator over `SAFETY_RULES` instead of
  the per-process code; WEM levels per rule (now level 1 in the code).
- 2026-10-12: Config cards have their border back (`shadow-sm` only).
  Profile -> Filters: a placement selector per filter (`placement`
  internal / external, default external - information for now). System:
  Set Default (every shown rule / value back to the defaults in the form;
  Save writes). Parameters: one card per function (`GROUPS`: heating,
  filtration, aeration, CO2, water exchange, water quality), a row per
  value; a gauge in no group gets its own card.

## Service popup: Settings, targets, System Advanced (2026-10-14)

- The Config popup is now **Service** (popup key `service`, prefs
  `serviceTab`, `SERVICE_TABS`, `ServiceIcon`): it has maintenance
  functions too. Tabs in the order of use: Control, Devices, Dosing,
  Calibration, Profile, **Settings**, System (Main Light, External Light,
  Backup come later). Text and comments say "Service -> <tab>".
- **Settings** (`tabs/SettingsTab.jsx`, was Parameters - "what is good
  for the aquarium", the user's choice; System - how the equipment
  protects itself). Cards by function (`GROUPS`), a row per value:
  - **Target ± hysteresis only while a service holds the value** -
    catalogue `plugins/aquarium/targets.ts` (`targetOf`): they ARE that
    service's controller settings, edited in place:
    temp - heater `onBelow` / `offAbove` (band: target = middle,
    hysteresis = half); O2 - aeration `o2OnBelow` / `o2OffAbove`, only in
    AUTO (`mode: "oxygen"`); flow - pump `targetFlowLph` (a continuous
    controller - the ± is a tolerance of the gauge settings, for the
    alert only); pH - by the CO2 mode: `ph` band / `phDrop.drop` ±
    `phDrop.hysteresis` / `co2.targetMgL` ± `co2.hysteresis`, nothing in
    `schedule`; bubbles - the gauge's own target (no controller). No
    target: room temperature, pump power, clogging, CO2 left / cylinder,
    supply pressure, EC / TDS / NO3 / NH4. The old gauge `target` of the
    held values is no longer used. A relative pH target is drawn as the
    pH the CO2 process holds now (`metrics.target`).
  - Scale, warning, error - the gauge settings as before.
  - **Alerts** (gauge settings, new): `staleMin` - a reading older is a
    failed sensor (defaults by module: control / CO2 10 min, water
    quality 30, dosing 60; computed CO2 days - none); `offTarget {notify,
    afterMin}` - a warning when the value stays outside target ±
    hysteresis longer (rows with a target). Stored only - the processes
    read them in the logic step.
  - **Probe** (probe values): `calibration.intervalDays[probe]` (calendar
    icon) and `manualTests.tolerance[test]` (caliper icon,
    `CaliperIcon`, images/measureSensor.png).
  - TDS row: the water-quality `tdsFactor`. CO2 card: the dosing mode
    (moved from Dosing - one place with the pH target) and KH without a
    test. Fertilizer bottles: dosing `reserve.warnPercent` /
    `errorPercent` (new - an error below it; the bottles' zones on the
    scene come from these, no longer hardcoded 25 / 10). Fresh-water
    filter: one drawing, per-cartridge `cartridge.list[i].warnPercent` /
    `errorPercent` (the shared ones as the fallback; control.ts reads
    them). Manual tests: `manualTests.intervalDays`.
  - Every field saves on blur / Enter: gauge fields via PUT
    /aquarium-gauges (now with `hysteresis`, `staleMin`, `offTarget` -
    `SETTING_KEYS`), process fields via `tabs/useConfigEdits.js` (the
    field's top-level section merged over the live config; the edit
    shows at once and stays until the reload brings it back).
  - `patchFor` (safety.ts) keeps arrays as arrays (a path key is the
    index).
- **Dosing**: water exchange and fertilizers only (CO2 -> Settings).
- **System -> Advanced** (two columns) adds: CO2 `bubbles.settleSeconds`,
  `leaseSeconds` (the valve's watchdog lease, not bubble inertia),
  fertilizer daily check `check.warnPercent` / `errorPercent` /
  `minDispensedMl`, pump current `current.minMa` / `maxMa`.
- Control panel: the lamp icon spans the icons' full height (y 3..29);
  the aquarium chooser draws its own arrow a word space after the name.
- Known duplicate (for the UI audit): the bubble band - the gauge's zones
  (Settings) vs. the CO2 process's `bubbles.warnMin/...` (what it checks).

## Service -> Control: card V9, gear settings, Light, Maintenance (2026-10-14)

- Service card after images/servicecard.png: a larger OK (2.6rem, its
  line 3.4rem high), a light line above the icon row, the icon pair
  **calendar + gear** (`ServiceIcon` - the panel's gear). The chain icon
  and `ParentsMenu.jsx` are gone.
- **Gear** -> `ServiceSettings.jsx` (NestedDialog): the parent services
  (checkboxes; a loop disabled / highlighted, as before) and the
  service's WEM levels - `services[id].wem {warning, error}` (new,
  default level 1; the processes read them in the logic step). One Save.
- **Light is a service** (`services.ts` `SERVICE_IDS` + "light",
  `LIGHT_PARENT` = its id): a card when a light is attached (module
  `light`, no device roles - `SERVICES` roles `[]` = the module itself),
  its value - the power now; ON/OFF switched off locks its dependants
  (`lockedBy` - CO2 by default); the calendar shows that the light
  follows its own program (the Main Light tab later); the gear - WEM only
  (no parents). The System matrix shows only services a rule acts on.
- **Maintenance** card - first in the grid, control config
  `maintenance {durationMin, normal, normalSavedAt, startedAt, endsAt}`:
  Save state - the services' ON/OFF (present ones) + AUTO (aeration
  mode, CO2 mode) as the normal state; a period select + Start (needs a
  saved state) -> a countdown (badge In progress / Overdue); Stop (in a
  period) / Restore (out of it, only when the state differs) writes the
  normal state back and closes the period. Restoring by itself when the
  countdown ends, muting the expected messages meanwhile - the control
  process, logic step (6.5); the period then moves to the process state.

## Service -> Profile: filter rows, equipment, cartridges, CO2 storage (2026-10-14)

- **Filters - one list** `filters: FilterDef[]` in the control config
  (`controlConfig.ts`): `{type: "internal" | "external", name, volumeL,
  efficiency, optional}`, 0-4 rows (`MAX_FILTERS`; none - a bare tank).
  Internal - in the tank with its own pump, not controlled; external
  inline - on the circulation loop (needs the circulation pump): at most
  one permanent (the bio-filter) and any optional ones - one pack,
  switched together, one flow curve with them in line (2026-10-15) -
  `filterProblems`.
  `withControlDefaults` always gives the list: until the profile saves
  one it is derived (`filtersOf`) from the old `mainFilter` /
  `optionalFilter` fields and `biology.biofilterL`. Helpers:
  `bioFilterOf`, `optionalFiltersOf`, `optionalPackName`, `internalFiltersOf`, `hasLoopFilter`,
  `optionalFilterInLine(cfg)` (an optional row exists, Devices `present`,
  `inLine`) - control.ts and the simulation use it, so a filter switched
  off in Devices is out of the water's path. `optionalFilter` keeps only
  the state `{present, inLine}`; the bio-filter's media volume is its row
  (the simulation reads it; Profile drops `biology.biofilterL`). Devices
  shows the optional filter's card only when there is an optional row.
  Internal filters as Control services / Devices cards need their relay
  roles (logic step 6.12).
- Profile cards: Filters (the number 0-4, a row: kind / name / volume /
  efficiency / permanent-optional - external only); **Equipment** (the
  circulation pump installed / none - `equipment.circulationPump`, see
  "one availability rule" below; the powers of the registered devices - heater, circulation pump at 100 %,
  air compressor, UV, the fertilizer pump `dosingPumpWatts` (new, not
  read by the statistics yet) - and the pump's rated `pumpMaxLph`);
  **Fresh-water filter** (the cartridge names, `cartridge.list[i].name`;
  the resource is entered at a replacement); CO2: the storage
  `equipment.co2StorageType` - "gas" (up to ~30 bar, pressure falls with
  what is left) or "liquid" (demo, 2026-10-16: the fill kg and the CO2
  per bubble; see "Photos, liquid CO2 ..." below);
  Nutrients: the typical bottle `bottleMl`.
- The process settings page (AquariumControlSettingsSection) no longer
  edits the bio-filter volume or the optional filter's name.

## Service: Main Light, External Light, Backup, Messages (2026-10-14)

- Tabs: Control, Devices, **Main Light** (only with a light),
  **External Light**, Dosing, Calibration, Profile, Settings, System,
  **Backup**. `DashboardPopups.jsx`: `serviceTab()` + `LIVE_TABS` (a
  table instead of the ternary chain).
- **Main Light** (`tabs/LightTabs.jsx`): the light process's own panel
  `aquarium-light-control/ui/AquariumLightControlPanel` imported (its own
  tab strip inside). The Light card's calendar in Control opens this tab
  (`ControlTab` `onOpenTab`). **External Light** - "not implemented yet".
- **Backup** (`tabs/BackupTab.jsx`, `migrations/033_aquarium_backups.sql`,
  routes in `plugins/aquarium/api.ts`): per-aquarium snapshots in the
  database - `content {format: "nexus-aquarium-backup", version: 1,
  aquarium {name}, processes {kind: config} (control, CO2, dosing, water
  quality, light - not the simulation), profile, roles}`. Routes: GET
  `/aquarium-backups?aquariumNodeId=`, POST `/aquarium-backups` (built
  server-side from the DB), POST `/aquarium-backups/upload` (validated
  `format` / `version` / kinds), GET / DELETE `/aquarium-backups/:id`.
  The tab: Save current (a default name with the date), Upload file
  (JSON), Download, Apply (a confirm: which processes are replaced, which
  are missing here, the device roles the backup's aquarium had and this
  one hasn't), Delete. Apply - in the browser, through the core config
  route per process (top-level sections replaced, logged, pushed) + PUT
  the profile; a running maintenance period is not restored.
  Calibrations, process state (flow curves, level tables) and the light
  profiles (their own tables) are not in a backup.
- **Settings -> Messages**: a table service x {warning, error} level (the
  same `services[id].wem` as the gear), each option with how that core
  Message Level sounds (`listMessageLevels`: silent / continuous / N
  beeps every S s); **quiet hours** `signaling.quietHours {enabled, on,
  off, errorsFromLevel}` - warnings silent, errors from the level sound
  (the processes follow it in the logic step). The core Message Levels
  (how a level sounds) and Message Groups (who gets it) stay in the
  core's Settings - not duplicated. `useConfigEdits` merges the control
  services service by service (`withServiceDefaults`).

## MAINTENANCE labels, Tasks -> History, two-stage flow curve (2026-10-14)

- **Tasks popup and icon removed.** History tabs: Parameters, Logs,
  Statistic, **Manual Tests**, **Calibration** (only with a probe),
  **Changes**. Panel icons: Light, History, Service.
- **MAINTENANCE list** (ControlPanel): each item has a zone - red: an
  error zone / a supply ended (a cartridge, a bottle, the CO2 pressure or
  days at their red limit, the bio-filter clogged, the UV lamp out of
  hours); yellow: a warning zone, due now (tests, calibrations) or within
  a week; green otherwise. The label of an item with a popup is a button
  -> `MaintenancePopup.jsx` (`popup === 'maintenance'`, the item id in
  AquariumDashboard's `maintenanceItem`): manual tests (ManualTests),
  probe calibration (ProbeCalibration), a cartridge / the UV lamp -
  "Replaced" with the new part's resource (prefilled with the last one;
  config `cartridge.list[i].capacityL` / `uv.lampLifeHours`, then the
  `cartridgeReplaced` / `uvLampReplaced` action), the bio-filter -
  "Filter cleaned" + the optional flow calibration, the CO2 / a bottle -
  their state (a refill is recognized by the pressure / level rising -
  the logic step). The automatic water change stays a plain item.
- control.ts: `filterCleaned` **only records** the cleaning
  (`filterCleanedAt` in the state and metrics, a message); the flow curve
  is `calibrateFlow` alone (the process panel has both buttons).
- **Flow calibration** (`CalibrationTab.jsx` `FlowCalibration`, also in
  the bio-filter popup): the sweep length and the flow meter lag
  (`pump.calibrationMinutes` / `calibrationLagSeconds`) set in it; with an
  optional filter two stages - the bio-filter only (the optional filter
  bypassed), then with it in line; a stage asks to switch the path by
  hand and confirm (`optionalFilter.inLine`), then Start; a round starts
  at the bio-filter's last recorded cleaning (`filterCleanedAt`; else at
  the popup's opening or "Calibrate again") - a stage is done when its
  curve is newer, so closing the popup between the stages loses nothing.
- **History -> Changes** (`tabs/ChangesTab.jsx`): the core command log's
  config changes of the aquarium's processes - core `/logs/commands`
  got a `processIds` filter (Rasbora `routes/logs.ts`,
  `commandLog.ts`, `api.listCommandLogs`). A one-shot command shows as
  "action: <name>".
- Backups keep configuration only: `actionRequest`, `testRequest`,
  `calibratingProbe` are left out (at creation and upload) and a running
  maintenance period is cleared - otherwise applying one could replay a
  command (the processes ignore commands older than 10 minutes or
  already seen, but the backup must not rely on that).

## Audit fixes (stage 5.5, 2026-10-14)

- **Saved-config comparison** - `aquarium-dashboard/ui/sameValue.js`
  (key-order independent; Postgres jsonb reorders keys): the Maintenance
  card's "Not normal" and `useConfigEdits`.
- **`useConfigEdits`** (now Control too): writes of one process are
  queued, each built on the edits before it (quick edits never overwrite
  each other); an edit is dropped when the live config shows it or a
  reload came after its save. Owners: control, co2, dosing,
  waterQuality, light.
- **Service -> Control**: the cards without the calendar and gear (ON /
  AUTO only). **Settings** sub-tabs (core `SubTabs`, `tabs/settings/*`;
  as of 2026-10-15): Parameters (manual test intervals, the light's
  daily energy `whDay`, the supplies - bottles, cartridges, the CO2
  cylinder -, gauges, CO2 mode, TDS factor), Schedules (every service -
  Edit opens ScheduleModal; the light -> Main Light), Messages.
  **System** sub-tabs: Safety, Parents (service x parent matrix, loops
  disabled / red; `tabs/ParentsPane.jsx`), Advanced (+ CO2 days-left
  trend).
- **Every WEM level in Settings -> Messages**: a value's zone - the gauge
  settings' `wem`; the rest - `plugins/aquarium/messages.ts`
  (MESSAGE_KINDS: safety rules, equipment, supplies, reminders, each with
  its process message codes) -> control config `signaling.levels[kind]`
  (missing = 1, null = none); quiet hours `signaling.quietHours`. The
  services' own `wem` and ServiceSettings.jsx / ParentsMenu are gone. The
  processes read the levels in the logic step.
- **One source**: the bubble band = the Bubbles gauge's zones, the CO2
  storage warning / error = the Cylinder gauge's zones (bar) - checked by
  the CO2 process (`gauges.ts` `checkedBy: "co2"`, `valueLimits`); the
  control process's zone messages skip `checkedBy` values.
  `co2.bubbles.warn/err*`, `co2.storage.warn/errorPercent` removed.
- **History** - records only: Manual Tests (`ManualTests readOnly`),
  Calibration (`CalibrationHistory`, new GET `/aquarium-calibrations`).
  Entering - the MAINTENANCE labels and Service -> Calibration.
- **Hardcoded values gone**: the bio-filter's red state - the Clogging
  gauge's red limit; the days to its cleaning - the clogging trend of the
  last 30 days since the last cleaning (`cloggingPerDay`, unknown - "-");
  the UV hours from `withControlDefaults`; the run span - one constant
  `RUN_SPAN_MIN` (services.ts; control.ts and the schedules).
- Removed: `lowLevel.heater` (the heater reads `heater.stopOnLowLevel`),
  the UV treatment (`treatment`, its actions and schedule), the gauges'
  old `target` of the held values - migration
  `034_aquarium_config_cleanup.sql` (also strips the CO2 band / percents
  and the services' `wem`).
- **Main Light**: the profile tables without the Description column
  (the name's title; edited in the expanded row), tabs Year / Month /
  Week / Day; the light frame shows the daily energy read-only (set in
  Settings -> Parameters; still blinks when the template can't reach it;
  the day plan reloads when it changes).
- Settings rows are responsive (container queries on the card): wide -
  the gauge left; < 52rem - the gauge above; < 34rem - a row's fields
  wrap.
- The fertilizer pump calibration's pulse / pause are set in its wizard
  (`pumpCalStart {pulseSeconds, pauseSeconds}`, the config's as the
  prefill). Profile -> CO2 got the minimum working pressure
  (`co2MinBar`).

### Where each setting lives

The aquarium's settings are edited in the dashboard's Service popup
only; a process's own settings popup (Processes) keeps only the
technical part: its Message Groups and its node's LEDs
(`ui/ModuleSignalingSection.jsx` - control, CO2, water quality, dosing).
The light's settings popup keeps its hardware (channels, devices,
buzzer); the simulation's - its parameters (a development tool). The
process panels are status views (the control panel's maintenance
buttons moved to the dashboard; since 2026-10-15 the dosing panel has no
calibration wizards - Service -> Calibration runs them - and the light
shows its control frame with the fast test only).

| Setting | Where |
|---|---|
| Tank, fish / plants, filters, circulation pump installed, powers, pump max flow, cartridge names, CO2 storage (gas / liquid, volume, pressures, fill, CO2 per bubble), fertilizer channels / bottles | Profile |
| Devices on / off, the optional pack present (part of Maintenance's normal state) | Devices |
| Services ON / OFF, AUTO, maintenance period | Control |
| Targets + hysteresis, scales, zones, stale / off-target alerts, probe intervals + tolerances, CO2 mode, TDS factor, light Wh a day; bottle reserve, cartridge thresholds, CO2 cylinder zones, manual test intervals | Settings -> Parameters |
| Schedules (filtration, heating, aeration, water change, CO2 window, dosing time, UV) | Settings -> Schedules |
| Parent services | System -> Parents |
| Every WEM level, quiet hours | Settings -> Messages |
| Water change amount / pressure / flow, fertilizer daily doses, pause | Dosing |
| Safety rules + thresholds; tuning (leaks, catch-up, baseline age, bubble settle, valve lease, CO2 trend, dosing checks, pump current) | System |
| Flow curve (sweep, lag), probes, bottle levels, pump rates (pulse / pause) | Calibration |
| Cartridge / UV lamp resource (at a replacement - a new aquarium's are "not set up", due now), filter cleaned, CO2 cylinder replaced | MAINTENANCE labels |
| Light program (profiles, curves, spectra) | Main Light |
| Message Groups, node LEDs | Processes -> settings |

**Access rights** (who may change System / Settings / Profile / Backup,
who only views) - not built: any signed-in user can now. Planned as one
package with the access rights of the whole Rasbora (AGENTS_TO_DO.md,
"Відкладено до окремого пакета").

## Logic step: services, levels, maintenance, stale readings (2026-10-14)

- **Services run as set** (`services.ts` `gateOf`): a service runs while
  switched on, no ancestor switched off (`lockedBy`), its parents working
  and inside its own schedule (filtration / heating -
  `services[id].schedule`). `why`: off / locked / parent / schedule.
  - control.ts: filtration (pump 0, its loop reseeds), heating (the
    heater off; a warning only for a safety rule or an idle parent),
    aeration (off - the O2 emergency still forces it on), water change (a
    due dose skipped / a running one stopped), UV. Parents' working: the
    flow (>= `safety.noFlowLph`), the devices as last written, the light /
    CO2 / dosing from the last 10 s snapshot. Published as
    `metrics.gates` (the Control cards show "Outside its schedule").
  - co2.ts: the `co2` service (filtration by the flow; the light switched
    off locks it - its "working" isn't judged: the CO2 window follows the
    light's day and starts before it).
  - dosing.ts: `nutrition` - a due dose waits for an idle parent within
    the catch-up window, then is skipped; a running one stops.
  - **The light's ON/OFF is the light process's `lightOn`**
    (`withServiceDefaults(services, lightConfig)`); the Light card and the
    Maintenance restore switch it.
- **WEM levels** (Settings -> Messages) applied: `messages.ts`
  `withLevels(processKind, type, msgs, signaling.levels)` before the
  debounce in control / CO2 / dosing / water quality (a kind's level, null
  = not raised; gauge zones and one-off codes keep theirs; codes are
  matched among the process's own services - "valve_leak" of control vs
  CO2). The buzzers: `driveNodeSignaling(..., quiet)` plays the groups'
  real active levels (core active-state `errorLevels` / `warningLevels`)
  less the **quiet hours** (`audibleLevels` - warnings silent, errors
  from `errorsFromLevel`); the light panel's buzzer too (its aquarium's
  quiet hours via the node's parent, cached a minute).
- **Maintenance**: during a period (`inMaintenance`) the processes raise
  only the critical kinds (`critical`: overflow, O2 emergency / low for
  CO2, pH low, overheating - `duringMaintenance`); when the countdown
  ends the control process calls POST `/aquarium-maintenance/:node/ended`
  (acts only on a really ended period, no session) - the same
  `restoreNormal` the dashboard's Stop / Restore calls (POST
  `/aquarium-maintenance/:node/restore`, signed in): services ON/OFF,
  aeration / CO2 modes, the light's `lightOn`, the period closed; logged
  (source "process" / "api").
- **Stale readings**: `readValues(apiClient, ids, ages)` gives each
  reading's time (core /devices/values `at`); `dropStale` removes the
  readings older than their value's "stale after" (`staleMsOfRole` - the
  gauge settings by device role) - the fallbacks take over (heater off,
  aeration by schedule, CO2 by schedule) - warning `stale_<role>` (kind
  staleReading). control and CO2.
- **Off target**: control's 10 s gauge pass - a held value outside
  target +/- hysteresis (`targets.ts` `targetBand`: a band controller's
  points, a point's hysteresis or the gauge tolerance, the CO2 process's
  current pH band for a relative target) longer than `offTarget.afterMin`
  -> warning `off_target_<gauge>_<value>` at the value's warning level.
- **Safe state after a restart**: control - a water-change dose that was
  running is closed and counted by the meter (never continued blind);
  dosing - a running dose is counted as given, the day's queue dropped;
  CO2 - its valve lease closes it by itself; a flow calibration is
  dropped (as before).
- **Pump max from the curve**: the current path's calibrated flow at
  100 % is the loop's gain and the Flow gauge's scale (`metrics.pumpMaxLph`;
  the datasheet value before a calibration). **Clogging step**: the
  clogging changing by `safety.clogStepPercent` (15 %, System -> Advanced)
  within 3 minutes is a changed water path - warning `clog_step` for an
  hour, not clogging.
- **CO2 refill**: the pressure up by `storage.refillBar` (1 bar, System ->
  Advanced) within half an hour = a refill (event "CO2 refilled",
  `metrics.refillAt`, the Maintenance popup); the days left use the trend
  after it (the rate before it until two days of data).
- Fertilizers: calibrations and refills restart the level ledger and
  calibration pumping never counts as dosed (already so). The fertilizer
  pump's power - `power.dosing` in the energy statistics.
- Fixed: the fertilizers' "before the light" timing - the dashboard wrote
  `auto`, the process reads `beforeLight` (now `beforeLight` everywhere).

## Internal filters as services (step 6.12, 2026-10-15)

- The Aquarium Control node type has 5 relay lines `internal-filter-1..5`
  (node.yaml); the k-th "Internal with pump" row of Service -> Profile ->
  Filters is switched by `internal-filter-<k>`. Virtual for now:
  `migrations/035_seed_internal_filter_relays.sql` + the EdgeX device lists
  (`extra-res/devices/aquarium-control*-devices.yaml`; the EdgeX device
  service loads them at its start). Real hardware - the same roles on the
  node, no code change.
- Services `internalFilter1..4` (`services.ts` `INTERNAL_FILTER_IDS`,
  `internalFilterRole`): ON/OFF, parents, an own schedule (default all
  day), like the filtration. control.ts drives each relay - on while its
  row exists, its service is allowed (`gateOf`) and the low level doesn't
  stop it (`lowLevel.internalFilters`, a System matrix cell per filter,
  one switch); a relay without a row is held off. `metrics.internalFilters
  [{id, name, on, reason}]`; a parent's "working" = its relay as written.
- UI: Control cards (named by the row, `servicesView` shows a filter only
  with its row), Devices cards (switch off = physically off), Settings ->
  Schedules, System -> Parents, ScheduleModal (`ownSchedule`). On the
  scene since 2026-10-15 (below).

## Simulation: the profile's filters; Maintenance comparison (2026-10-15)

- The simulation takes the filters from Service -> Profile -> Filters:
  the bio-filter's media (and the optional filter's while in line) x
  its efficiency (`SimParams.filterEfficiency` low 0.6 / middle 1 /
  high 1.4; an empty volume - `filterDefaultL`) on the circulation loop;
  the internal filters whose relays are on - `Inputs.internalBiofilterL`.
  model.ts: the loop's bio-filter works with the flow through it (full
  from a third of the pump's maximum) - a stopped pump stops its
  nitrification; the internal filters add theirs while running.
- Maintenance card: "Not normal" compares only what the saved normal
  state holds (a service added later - a new internal filter - doesn't
  count).

## Filters as a pack, internal filters on the scene, Service UI (2026-10-15)

- Filters: 1-4 rows. The external optional filters may be several - one
  pack, switched in / out together (`optionalFilter.present` / `inLine`
  are the pack's): the flow has two curves only (bio-filter alone, with
  the pack). `optionalFiltersOf`, `optionalPackName` (the names joined)
  in controlConfig.ts; Calibration, Devices, the control panel and the
  simulation (the pack's volumes x efficiencies) use them. The 5th
  internal filter relay is gone (`migrations/036`, node.yaml, EdgeX lists).
- Scene: `InternalFilter` (panelEquipment.jsx, after
  images/internal-filter.jpg mirrored; the dosing pumps' rotor over its
  head, green and spinning while running) in a block between the heater
  and the O2 gauge (`LAYOUT.internalFilters`): one centered, two side by
  side, 3-4 narrowed to the block. Elements `internalFilter1..4`
  (liveModel from `metrics.internalFilters`); an absent one is NOT drawn
  - the scene's one exception to the placeholders rule.
- The light first in every list (`SERVICE_IDS`, `SERVICES`; Devices,
  Messages, Parents' columns); Control: Maintenance, then Light.
- Control cards: one layout - icon + status, name, a main block of one
  height (a large OK / a smaller message; Maintenance - its note and the
  period row), the divider on one line, the switches under it.
- Sub-tabs: the core `src/components/SubTabs` (Rasbora AGENTS.md; the
  standard btn-group look) -
  Settings (Parameters, Schedules, Messages), System (Safety, Parents,
  Advanced), the light panel's tabs; line icons in subTabIcons.jsx and
  aquarium-light-control/ui/tabIcons.jsx. DashboardModal hosts the slot -
  the sub-tabs stay under the popup's tabs, only the content scrolls.
- Settings -> Parameters order: Manual tests, Light, the supplies (one
  card: fertilizer bottles, fresh-water filter, CO2 cylinder -
  tabs/settings/supplies.jsx; the Supplies pane is gone), the measured
  values. A supply's drawing is the scene's own without live values,
  measured to the fields' block height (top of the title - bottom of the
  last field); the lying cylinder fits the column width. Gauges 220 px.
- The CO2 "Cylinder" value's scale is the equipment's (`ValueDef.scale`
  in gauges.ts: `co2MinBar`..`co2FullBar` of Profile -> CO2) - a saved
  min / max is ignored, Settings offers only its zones
  (`scaleFixed` on the elements). The snapshot's `equipment` is merged
  over `DEFAULT_EQUIPMENT`.
- Icons: the maintenance wrench redrawn symmetric; the daily-light sun's
  path sky blue (light / dark theme shades).

## Processes: events and compact panels (2026-10-15)

- The routine reports of control / CO2 / dosing (water changes, doses,
  refills, calibrations done, replacements, maintenance ended) are events
  (`apiClient.logEvents`, Rasbora "Process events"): in the aquarium's
  History -> Logs, not active in Processes. Active messages left: the
  restart interruptions and the dosing drift notice (`check_warn_*`,
  dosing.ts `notices`). `migrations/037` resolved the old active ones.
- Processes panels show the live state only, the settings and the
  maintenance stay in the Service popup: the light - its control frame
  and the fast test (`AquariumLightControlProcessPanel`, ControlTab
  `controls`: all / fastTest / none); dosing - the channels' table without
  the calibration wizards (Service -> Calibration runs them); control,
  CO2, water quality - read-only state as before.
- `migrations/035` seeds 4 internal filter relays (migrate-extra re-applies
  every file - 036 alone would delete a re-seeded 5th each time).

## Processes panels' frame; the daily-light drawing (2026-10-15)

- Every aquarium process panel sits in `PanelFrame` (aquarium/ui/fields:
  `pt-1 pb-3 px-2`, the core panels' own padding - the Processes row's
  cell has none), so the content keeps off the row's edges and the next
  row.
- The Service sub-tabs are regular-size buttons (`SubTabs size="md"`).
- Settings -> Parameters -> Light: `DailyLightDrawing` (serviceIcons.jsx,
  after images/sun-icon.avif redrawn as vector) - a sun with pointed rays
  and, in place of the original's warning badge, a simplified clock face
  in sky blue (a shade per theme), cut out by a ring of the card's color;
  as tall as the row's fields (`SupplyRow`, like the supplies).

## Photos, liquid CO2, optional equipment, the test fleet (2026-10-16)

- Scene: the internal filters' rotors spin at 0.3 s a turn (`.aq-spin-fast`);
  the lamp's power fill is `SUN_YELLOW` (panelTheme.js; the daily-light
  sun too).
- Photo gallery (PhotoGallery.jsx, the popup one size narrower): the name
  as text; actions - delete and the standard expand toggle; the expanded
  row - the photo (medium) and its details (the name's input, added, by,
  source, file, size, the AI analysis - `data.ai`, else static demo data
  marked "demo"), side by side on a wide screen. A click on a photo -
  `PhotoViewer` (full screen: wheel zoom at the cursor, drag, double
  click fit / zoom, buttons and keys + - 0 1). The upload keeps
  `data.file {name, mimeType, sizeBytes}`.
- Liquid CO2 (`equipment.co2StorageType: "liquid"`, Profile -> CO2): model.ts
  `co2CylinderBar` - the vapour pressure at the room's temperature
  (`co2VapourBar`) while liquid is left, then the gas law; `co2FillKg`,
  `co2BubbleMg`; `co2FullBar` - the Cylinder gauge's top. co2.ts counts
  the CO2 used from the bubbles (`usedKg`), the left share and the days
  left (average daily bubbles); a new cylinder - the pressure jump or
  `actionRequest cylinderReplaced` (the CO2 maintenance popup's button).
  Statistic: CO2 from the bubbles. The simulation clamps the cylinder to
  the new full on a switch.
- One availability rule (controlConfig.ts): `profileAbsentRoles` - the
  equipment the profile says isn't there (`equipment.circulationPump:
  false` - the pump and its flow meter; Profile -> Equipment ->
  Circulation pump) - joins `disabledRoles` in the topology
  (`unavailableRoles`) and the snapshot (`absentRoles`); `hasLoopFilter` -
  an external filter on the loop: without it no clogging (control.ts,
  the gauge's `available`) and no bio-filter on the scene; the
  simulation has no loop media. `roleRegistered` (gauges.ts) - one
  helper for "the aquarium has it, switched off counts" (was six copies).
  Devices shows a profile-absent device "None in the profile". A profile
  may have no filter (a bare tank); an external filter needs the pump.
- No false failures: control.ts `has(role)` - a missing reading of a
  device the aquarium hasn't got isn't a failure (flow, temperatures, the
  flow calibration); the heater's and CO2's no-flow rules need the flow
  meter; a heater without a temperature sensor is kept off with a
  warning. A parent service without its device holds nothing (control.ts
  `working`, serviceModel `serviceInstalled`). The water change and the
  dosing / calibration tabs only with their devices.
- Maintenance's normal state holds the devices switched off too
  (`normal.disabledRoles`; compared and restored; an older saved state
  without them - not compared).
- New consumables (2026-10-16): a cartridge / UV lamp never replaced here
  is "not set up" (no auto-baseline, `uvLampHours: null`) - the warning and
  a NOW item in the Maintenance list (replace it and enter its resource -
  the existing popups); a dosing module's missing calibrations - one
  warning per kind and a NOW item "Fertilizer channels".
- The test fleet: 10 aquariums - 01 Planted Tank (full + light, gas CO2),
  02 Simple Tank, 03-10 from `migrations/038` + `extra-res/devices/
  aquarium-NN-devices.yaml`, generated by `scripts/gen-aquarium-fleet.py`
  (devices cloned from the -01 seed rows by role): Bare Tank (no
  devices), Betta Bowl (an internal filter), Shrimp Cube (an aerator),
  Nano Planted (no pump), Community Tank (the whole base), Low-tech
  Planted (no pump + liquid CO2), Discus Tank (an optional pack of two,
  WQ, dosing), Dutch Aquascape (the full kit without a light, liquid
  CO2). A second light node isn't cloned (its process refers to its
  device ids) - the light is the Planted Tank's.

## Dashboard cards: the aquarium's components (2026-10-16)

Through the core's card tree (Rasbora AGENTS.md "Dashboard cards"),
one per aquarium (its Aquarium Control process): `aquarium.dashboard` -
the whole dashboard of that aquarium (`AquariumDashboard aquariumId=...`:
no nameplate chooser, no demo; its preview - the scene), `aquarium.scene`
- the scene alone (`part="scene"`); per light process - `light.control`
(its control frame and fast test). `register(AquariumDashboard)` stays -
the page while the tree is empty.

## Time series: the history in the core's store (2026-10-16)

The history moved to the core's time series (Rasbora AGENTS.md "Time
series"; TimescaleDB - the stack's postgres image is
`timescale/timescaledb:2.17.2-pg16` with `shared_preload_libraries`).
- The base process (control.ts `gaugesAndValues`, before `setMetrics`)
  publishes every logged value in `metrics.values` - same keys as the old
  history: `<gauge>.<value>`, `bottleN.level`, `cartridgeN.level`,
  `pumpN.on`, `uv.on`, `power.<device>`, `counter.<name>` - and declares
  each new key once (`POST /series/declare`) with its default policy from
  `plugins/aquarium/seriesDefaults.ts`: measured values every 15 min
  (flow / clogging 5 min, CO2 days / pressure 1 h), supplies 1 h, on/off
  activities and powers on change (`state`, powers with a 0.5 W
  deadband), counters 1 h (`counter`). The core Data Logger writes the
  points; a declared series keeps a policy a person changed.
- `GET /aquarium-history` / `GET /aquarium-statistics` keep their
  responses, reading `process:<controlProcessId>:<key>` through the
  plugin context's `series` (query / consumption); energy is a power
  state's integral (Wh), counters their rise. `POST /aquarium-history` is
  gone.
- `migrations/039` moved the old rows (filterDays.* dropped - no such
  gauge) into series / samples with the same policies, deleted them, and
  refreshed the hourly / daily aggregates over the moved range (psql
  `\gset` / `\if` - a rerun has nothing to do).
- Service -> Settings -> Logs (`tabs/settings/LogsPane.jsx`, live only):
  the base process's series grouped (measured values, supplies,
  equipment, power, counters) - record (every period / on change / off),
  period, deadband, at least every, expires after; saved at once
  (`PATCH /series/:id`).
- migrate-extra now waits for the api's `/health` (the api applies all of
  Rasbora's migrations before it listens) instead of the `devices`
  table - a seed may use any core table (here `series`).

## Caches follow the change events (2026-10-16)

The processes' caches are dropped by the core's change events (Rasbora
AGENTS.md "Change events"; the plugins' `ctx.onEntityChange`), their TTLs
only a safety net:
- `context.ts`: the plugin entry calls `useChangeEvents(ctx.onEntityChange)`
  before the processes register; the fleet and the topologies follow
  `FLEET_TABLES` (processes, nodes, devices; TTL 5 min), the light period
  the light's config / programs / curves / profiles (TTL 1 h);
  `whenChanged(tables, fn)` for a process' own cache;
- control.ts' manual tests / calibrations and the simulation's records -
  `RECORD_TABLES` (TTL / interval 10 min); light control's quiet hours -
  processes, nodes; light simulation's capabilities - devices;
- `migrations/040`: the triggers on this project's tables (manual tests,
  calibrations, light templates, programs, power curves, weekly / monthly
  / yearly profiles);
- control.ts reads the other modules' metrics from the tick's process list
  (`ctx.tickProcesses()`), not a second `GET /processes`.
Measured: a change reaches the processes in about a second (a node edit
-> the topologies reloaded in 0.5 s; a manual test -> the records re-read
in under 1 s); none fires in steady state.

## Safety rules: one evaluator (2026-10-16)

`safety.ts` holds each rule's condition (`when`) with its catalogue entry
(role, threshold binding, cells); `evaluateSafety(inputs, configs)` decides
- `inputs` by device role (a number / boolean; null - the sensor is there,
no valid reading; absent - not decided), `configs` merged with their
defaults - and returns `{active, hits}` (the rules whose condition holds;
the cells switched on: rule, service, stop / force / error).
`safetyOf(verdict, service)` - what applies to one service. The processes
only apply it: control (filtration, heating, aeration, water exchange, UV,
internal filters; the level / overheat / sensor messages), CO2 (the valve),
dosing (nutrition - now with the control config merged with its defaults,
like the base process; it read the raw `lowLevel.dosing` before). Message
codes unchanged (their levels in Settings -> Messages hold). Each module
publishes its verdict in `metrics.safety`; Service -> System marks a rule
"In force" from them.

## Messages name their service (2026-10-16)

Every aquarium message carries `subject` - its service (services.ts id),
absent for the aquarium as a whole (level low, stale readings, tests /
calibration due, maintenance): control sets it where the message is made
(the gauges' zone / off-target messages from `GaugeDef.service`), the CO2
and dosing modules tag all theirs (`aboutService("co2" | "nutrition",
...)`, context.ts), water quality - its O2 probe's (aeration), light
control - `light`. The dashboard's services (serviceModel.js) take their
messages by it; the code regexps (`MESSAGE_OWNERS`) are gone. Message
codes and their levels (messages.ts) are unchanged.

## MAINTENANCE list on the server (2026-10-16)

`plugins/aquarium/maintenance.ts` - `maintenanceItems({elements, control,
dosing, cloggingRate, now})` and `cloggingPerDay` (moved from the
dashboard's ControlPanel). `liveModel.ts` (the scene's elements, moved from
aquarium-dashboard/ui/liveModel.js) is shared too. The base process
computes the list every SAMPLE_MS over the same elements the dashboard
draws (its snapshot; the dosing process and the light from the tick's
list) and publishes `metrics.maintenance`; the bio-filter's clogging trend
comes from its series (`process:<id>:clogging.main`, 30 days, re-read
hourly). The dashboard shows `metrics.maintenance`; the demo runs the same
function over the demo elements plus its stubs.

## Config: one source of truth (2026-10-16)

Each config module (controlConfig.ts, co2Config.ts, dosingConfig.ts,
wqConfig.ts) holds its defaults AND its field rules (`*_CONFIG_RULES`:
min / max / integer / enum / time "HH:MM" 00-24 / map / any - by path,
"list[]", "map{}"); `configSchema.ts` builds the JSON Schema from both
(`*_CONFIG_SCHEMA`), the API plugin registers them with the core (config
edits checked on the server, served at /process-kinds/:kind/config-schema),
`ruleOf` gives the UI a field's limits - Service -> System's thresholds and
tuning values use them (`limitsOf(bind)`, safety.ts; out of range -
marked). `services` and `filters` are described by their own modules (not
typed in the schema yet). The other panes' fields move to `ruleOf` as they
are touched. All stored configs pass (checked 2026-10-16).

## Commands out of the config, section stamps (2026-10-16)

- One-shot commands (a calibration start, a replacement done, a test, the
  simulation's actions) go through the core's process commands, not
  `config.actionRequest`: the UI's `sendAction` (aquarium/ui/fields.jsx) ->
  `api.sendProcessCommand`; the processes take them with
  `takeCommands(apiClient, process, apply)` (context.ts - applied as
  `{id, action, ...params}`, reported done, a failure done with `{error}`;
  `lastActionId` keeps one applied but not yet reported from running
  twice). The time checks on the old ids (`Date.now()`) are gone - the
  core's TTL drops a late command. `migrations/041` dropped the last
  `actionRequest` keys. History -> Changes lists both the config edits and
  the commands.
- Service -> Settings / System / Control (useConfigEdits.js) send the
  stamps of the sections they saw: someone else's newer edit of the same
  section is refused (409 - who, when) and the view reloads; its own
  writes' stamps count as seen. The other writers (Profile, Devices,
  Maintenance, Schedule, Calibration, Backup) don't send stamps yet - not
  checked.
- Left in the config on purpose: `calibratingProbe` (a timed mode, not a
  one-shot) and the light's `testRequest` (its own documented protocol -
  aquarium-light-control/process.ts).

## migrate-extra: tracked (2026-10-16; superseded the same day - the api applies them, Rasbora AGENTS.md "DNP API and project migrations", the container and its script are gone)

`scripts/migrate-extra.sh` (the same file in Rasbora's template): each
`migrations/*.sql` runs ONCE, recorded in `extra_migrations` (name,
sha256, applied_at); a recorded file changed since - a warning, not re-run
(write a new one). The first run on a database without the table ran every
file once (they are idempotent) and recorded them - 41 on 2026-10-16. Still
plain psql (039 uses \gset / \if), after the api's /health. A destructive
migration (a DELETE) is safe now.

## Daily events and the daylight saving switches (2026-10-16)

`services.ts` `dueOccurrence(time, now, spanMin, isDone)` - ONE rule for
every daily event (the water-change slots - control.ts, the daily dose -
dosing.ts): today's (or, past midnight, yesterday's) occurrence of "HH:MM"
is due from its real moment for `spanMin` minutes unless done for its date.
The moment is the local wall time on that date, so a time the clock skipped
(spring: 03:15 when 03:00 jumps to 04:00) runs shifted to 04:15; a repeated
time (autumn) runs once - done for its date; a whole missed day - past its
span, skipped. A dose caught up past midnight counts for its own date (the
old minute-of-day arithmetic marked it the next day and skipped that day's
dose). `localDate` - one shared copy ("YYYY-MM-DD"; control's own copy
wasn't zero-padded). Windows (aeration, UV, CO2) follow the wall clock as
before. Checked over the real Europe/Kyiv switches (2027-03-28,
2026-10-25).

## Project migrations applied by the api (2026-10-16)

The `migrate-extra` container is gone: the api applies `migrations/*.sql`
(mounted at /workspace/migrations-extra, `EXTRA_MIGRATIONS_DIR`) once
each, recorded in `extra_migrations` (the same table and checksums - the
41 applied stayed applied), automatically on start or after a person's
confirmation (Service -> Database -> Migrations - Auto Apply / Human
Confirmation). psql is in the api image - 039's \gset / \if keep working.

## The light's devices by role (2026-10-16)

`plugins/aquarium-light-control/lightDevices.ts`: the light node's and its
panel's devices carry `capabilities.role` - "light-heartbeat",
"light-target-k" / "light-actual-k" (main channel k, 1-based, the config's
order), "light-dimmer-k" (external channel k); "panel-heartbeat",
"panel-display", "panel-buzzer", "panel-button-auto",
"panel-button-manual-short", "panel-button-manual-long". The configs hold
no device ids any more (only the instance's node ids `lightNodeId` /
`panelNodeId`): the light control fills them every tick from the nodes'
roles (`withLightDevices` - the code reads the same field names), the
light simulation takes its channels by role on its node (`channelPairs`),
the aquarium simulation its light's measured powers by role, the Simulator
panel likewise; the role maps are cached per node, dropped by the change
events. `migrations/042` gave the existing devices their roles from the
configs' ids and removed the ids - a light node can be cloned now (the
fleet script can do it - not done yet).

## The demo - its own package (2026-10-16)

`plugins/aquarium-demo/ui` - the demo aquarium, for videos and the site:
the demo data (demoElements.js, demoScenario.js, demoSeries.js, the sample
photo), `AquariumDemo.jsx` (the element states table, "Play the scenario"
- the 60-second scenario in a loop) and the Dashboard component
`aquarium.demo` (a system component; its preview - the demo scene).
- `aquarium-dashboard/ui/AquariumView.jsx` - the aquarium drawn whole
  (light panel, scene, cabinet with photo and control panel, popups, a
  gauge's gear) from what it is given: the live dashboard
  (`AquariumDashboard.jsx` - live only; no aquarium - a note pointing to
  the demo component; the `?demo` address parameter is gone) and the demo
  both use it.
- What isn't in `live` comes from the sources around the view: the series
  (`seriesSource.jsx` - `LiveSeriesProvider` or any `SeriesProvider`;
  none - no curves) and `dashboardSource.jsx` (`maintenanceItems`,
  `statistics`, `samplePhoto`). The shared views import no demo data.
- The photo gallery's placeholder AI analysis (until the AI Analyzer) is
  `SAMPLE_ANALYSIS`, badge "sample" - shown for live photos too.

## Dashboard avatars (2026-10-16)

The aquarium components (`aquarium.dashboard`, `aquarium.scene`) offer two
avatars: `scene` (the tank scene scaled into the card - the first, "auto")
and `photo` (the aquarium's newest photo covering the block,
`aquarium-dashboard/ui/PhotoAvatar.jsx`); the demo (`aquarium.demo`) - its
scene.



## AI Assistant (2026-10-17)

`plugins/aquarium/plugin.json` - the aquarium's AI manifest: the instance is
the base process (aquarium-control - the whole aquarium), the standard work
types plus its own Tank Health and Plant Growth (`plugins/aquarium/prompts/`),
scheduled - status analysis and tank health. `plugins/aquarium-light-control/
plugin.json` - the light control's (no scheduled work). The project's
AGENTS.md / README are mounted into the api (/workspace/project-docs) for the
assistant's documentation search, with the plugins' node docs.

The assistant itself is the core's (Rasbora AGENTS.md "AI Assistant").
Here: an aquarium instance's tools cover its group - the base process and
its modules (CO2, water quality, dosing, light) by the node tree; its
scheduled runs report in `AI_SCHEDULED_LANGUAGE` (Ukrainian in `.env`);
the node types' `node.yaml` `devices` (roles) let a person (Library ->
"Add node") or the assistant (Install) register an aquarium or a module at
run time, virtual by default - the same roles the seed migrations clone
(038, 042). The test fleet still comes from the seeds.

## Every light its own library (2026-10-23)

The light templates, power curves, day profiles (`light_programs`) and
week / month / year profiles were one catalog for every light - a
template's spectrum is one share per channel, so a light of other channels
couldn't use it, and MPT was computed against the oldest light only.
Migration 045: every row has its `process_id` (an aquarium-light-control
process, deleted with it); names unique, one default template / power curve
and one active program per process; the existing rows - the oldest light's;
a row inserted without a process (a seed written before 045) - the oldest
light's too (a trigger). The API: a list / a new row - `?processId=` (400
without a light process); a row's own routes (PATCH, DELETE, set-default /
set-active) - its process: every guard (the last one, the default, in use)
and every reference (a period's template, a program's curve, a week's /
month's / year's profiles) within it; a new template - one share per
channel of its light; a light without a library yet (a node added at run
time) gets its dark Default template and Default curve on the first read.
`/dmctw` and `light.plan` - the light's own rows; MPT (`mpt.ts`) - each
row against its own light's channels. The UI's tabs pass the process. One
light node - one process - one isolated library: every aquarium an
isolated system.

## The interface's languages (2026-10-31)

The five plugins' UI (`plugins/{aquarium,aquarium-dashboard,aquarium-demo,
aquarium-light-control,aquarium-light-simulation}/ui`) is translated the
core's way (Rasbora AGENTS.md "The interface's languages"): each file
`const t = packageT('<plugin>')` (or `tr`), the texts in `t(...)`, the
translations in `ui/locales/{uk,de,es}.json` (English is the key). New code:
run the core's `scripts/i18n-wrap.mjs` on it and check with
`scripts/i18n-check.mjs --plugins ../rasbora-aquarium/plugins`. The
server's texts (maintenance items, messages) stay English for now.

## Messages in the interface's language (2026-11-08)

The plugins' warnings / errors / messages carry their English template and
values (`plugins/aquarium/wem.ts` - a copy of the core's `devices/lib/wem.ts`;
the core adds the package `aquarium` and the UI translates it in
`plugins/aquarium/ui/locales`, see Rasbora AGENTS.md section 22). A new
message: `{ code, level, ...wem("{{channel}}: {{ml}} ml dosed", { channel, ml }) }`
and its uk / de / es lines in the locales. Still plain English: the maintenance
items' texts (built whole in `maintenance.ts`) and the water change's summary.

## Narrow screens: the cabinet, the photo gallery, the light's row (2026-11-11)

- **Cabinet** (`AquariumCabinet.jsx`): narrower than `STACK_BELOW_PX` (800, the dashboard's own width,
  a container query) the openings stand one under another, each the cabinet's width - a phone, a tablet
  upright; the control panel (`.aq-control-panel`) is then in the flow, at most 26rem high.
- **Photo gallery** (`PhotoGallery.jsx`) below md: a smaller thumbnail, the date in digits with the
  time under it (core `smartDateTimeParts(iso, { numeric: true })`), no Author column (the expanded
  row names the author) - the actions stay in view.
- **The light's row** (`AquariumLightControlPanel.jsx` `stripRow`): the Dashboard strip's row (the
  mode, the clock, the live power) also heads the Control tab's frame (Service -> Main Light,
  Processes) over the full chart. There its font is as large as the row fits (`STRIP_FONT_PX` 14..24,
  `STRIP_NARROW_EM`), and at least `STRIP_WIDE_EM` fonts wide it shows the day's target (Wh/D, blinking
  when over budget) and peak (Max) right after the mode; the Dashboard - never. The earlier large head
  is kept as `ControlBlockLarge` (unused, the user may ask for it again). The row's text is lowered by
  0.05 em (`padding-top: 0.1em`) - capitals and digits have no descenders and sat above the middle.
- The demo photo (`aquarium-demo/ui/assets/aquarium-image.jpg`) lost its last 8 px columns - a dark
  strip at the right edge showed as a line inside the cabinet's frame. Since 2026-12-27 it is the
  author's own photo of a planted tank (1272 x 624).

## The light node on the real board (2026-12-06)

The perfboard prototype (Blue Pill, PT4115 driver modules, INA219 per
main channel in the LED- wire, INA226 for the supply, WCMCU-230 CAN) runs
on the Raspberry Pi's can0 (500 kbit/s, inside the device-service's
network namespace). Hardware, pins, frames and measurements -
`plugins/nodes/aquarium-light-control/docs/` (`wiring.md`, `README.md`,
`next-board.md`).

- **Devices** (`extra-res/devices/aquarium-light-control-devices.yaml`,
  migrations 047-050): the node's devices are physical
  `aquarium-light-can-*` on `can0`, the former virtual ones their
  simulated twins (`edgex_device_name_simulated` - the demo's node 5
  stays simulated, the Pi's is real). Per channel: target 0x321+N (Float32
  W + ramp tier), actual 0x329+N, state / current from 0x337 (prefix = the
  channel), max / max-stored (0x335 / 0x336, prefix "N 0"); the node's
  supply voltage and fault mask (0x338); clear-faults (0x335, prefix
  "0xFF 1"; `writeIsAction` - a command, never repeated by the core, 053). Profiles `Rasbora-Light{ChannelStatus,NodeStatus,
  ChannelMax,NodeCommand}.yaml`.
- **The process** (`plugins/aquarium-light-control/`): `lightDevices.ts`
  finds them by role (state, current, max, maxStored, supplyVoltage,
  faults, clearFaults); `process.ts` syncs each channel's
  `maxPowerWatts` to the board (every 30 s, `syncBoardMax`), raises an
  error per latched fault and a warning per limited / unreached channel,
  runs the `clearFaults` command (the Control tab's "Clear faults").
  Targets are rounded to 1 mW (`roundTargetW`).
- **The UI**: Processes -> Light Control has its tabs again (the node
  works without an aquarium); the Dashboard card is the compact
  `AquariumLightControlCard`. The spectrum editor's Play is a live preview
  (`LiveSpectrumPlayButton` - renewed every 20 s, debounced, stopped on
  unmount); a channel's slider steps by 1 % of its max.
- **The firmware's control** (`firmware/src/channels.cpp`, `pwm_out.cpp`):
  a closed loop on the measured power; PWM pulses never shorter than
  25 us (pulse density below), the period jittered +-12 % (no beat against
  the INA219's sampling), the INA219 offset learned while dark; channel 1
  DC-dimmed through an RC filter (`MAIN_CHANNEL_DC`).
- **Limits of the PT4115 board** (why `next-board.md` exists): ~1 A
  shunts; under ~0.5 % duty the pulses repeat below ~200 Hz - visible
  flicker; the DC channel's floor is 16 % of the driver's current. The
  next board: a synchronous buck per channel as a current source (analog
  loop, PWM-filtered set point, EN as the dark state).

## The light node on CANopen - firmware 2.0 (2026-12-21, iot PLAN_SIMULATION.md stage 6)

The platform's own nodes move to CANopen (CiA 301) - the light first; the
board's 1.x frames above are gone with firmware 2.0. Not flashed yet: the
first flash and the bus check are the user's session (the Pi's stack moves
with it - migration 051).

- **The dictionary** - `plugins/nodes/aquarium-light-control/node.yaml`
  `canopen` (the one source: the board's `firmware/src/od.cpp`, the device
  emulator's node, the devices' registrations): 0x2000 seconds since the
  start, 0x2100 the targets (REAL32 W), 0x2101 the measured powers
  (UNSIGNED16 0.01 W), 0x2102 the states, 0x2103 the currents (mA), 0x2104
  the external levels, 0x2105 / 0x2106 the max powers to set / stored,
  0x2107 - 0x2109 the supply (0.01 V) and the fault / warning masks, 0x210A
  clear the faults, 0x210B the node's flags, 0x210C the supply current;
  TPDO1 / 2 the measured powers (500 ms), TPDO3 the states, TPDO4 the supply
  and the masks (1 s). node.yaml's bus - canopen, heartbeat 3 s (CiA 301's,
  0x700 + node-ID).
- **The firmware 2.0** (`firmware/src/canopen.{h,cpp}`, `od.{h,cpp}`): a
  compact CANopen node of its own - the C port of the device emulator's Go
  node (Rasbora `internal/transport/canopen/server.go`, `pdo.go`; the
  CANopenNode stack doesn't fit the F103's 64 KB beside the firmware and its
  settings page): NMT with the boot-up, the heartbeat (0x1017), an expedited
  SDO server with CiA 301's aborts, the TPDOs in Operational. The node-ID -
  `CANOPEN_NODE_ID` (config.h, 10; `-D` per board). Flash 64 %, RAM 24 %.
  Host checks `firmware/test/host/run.sh`: the CANopen layer's behaviour,
  the dictionary against node.yaml.
- **The devices** - `extra-res/devices/aquarium-light-control-canopen-devices.yaml`
  (`aquarium-light-co-*`, can0, node-ID 10): the measured powers, the states,
  the supply and the fault mask from the TPDOs (`pdo`, `pdoOffset`), the rest
  over SDO. **Migration 051** moves the rows there and makes the node canopen
  - apply it TOGETHER with the flash: a 1.x board answers none of it.
- **The demo** runs the light as node 10 of the device emulator on can-hub
  (rasbora-site migration 102), built from the same node.yaml.
- The simulated twins are not read any more (Rasbora, 2026-12-21): the
  Pi's control node and camera twins are ignored; a node is simulated
  through emulated lines (Rasbora AGENTS.md "Device emulator").
- **The control node** (2.0 - Rasbora's firmware; its dictionary in the
  core's node.yaml): `extra-res/devices/control-node-canopen-devices.yaml`
  (`control-node-co-*`, node-ID 1) - the mirrors, the air and the Pi's rail
  from the TPDOs; the pulse device an SDO write of 0x2010 (the control-node
  process unchanged), the fan 0x2011. **Migration 052** - with the flash.
- The weather node's firmware 2.0 is a CANopen node too (node-ID 20; its
  devices here stay virtual - no board yet).
- The compact node itself - the core's firmware library
  (Rasbora `devices/firmware-lib/canopen-node`, `lib_extra_dirs` from the
  sibling checkout).
- **The light panel** (2.0): node.yaml `canopen` - 0x2001 - 0x2003 the
  button counters (TPDO1 / TPDO2, 200 ms), 0x2010 the buzzer, 0x2011 the
  display's text - a 32-byte VISIBLE_STRING over segmented SDO (the 1.x gap
  "no CAN scheme for a string" closed); node-ID 11. Builds (flash 57 %),
  the host check passes; its devices stay virtual on the Pi (no board yet).

## The leak sensor and the conditioner by the liter (2027-01-02)

- **Leak sensor** - role `leak` of the base node (type `level-switch`, wet = true; `migrations/054` for the seeded
  aquariums with level switches). `SAFETY_RULES` `leak`: `waterExchange` stop, fixed; `filtration` stop by
  `control.leak.pump` (off by default - the biofilter starves without flow). Error `leak_floor` (a running dose -
  `dose_leak`), MESSAGE_KINDS `leak`, critical. No sensor - no row, no rule. The simulation's `leak` fault wets it.
- **A dosing channel by the fresh water** - `channels[].mode: "freshWater"` + `mlPer100L` (default `"daily"`).
  `conditioner.ts` (pure, `conditioner.test.ts`): the liters of `fresh-water-counter` since the last turn -> ml owed,
  once the meter stands 30 s or each 50 L while it runs; through the same queue as the daily doses. Owed ml are kept in
  the process's state (`water[]`), never more than one tank volume's worth; a replaced meter starts anew; a stop midway
  (low level, no flow) owes the rest; under 1 s of the pump - waits for more water. `metrics.channels[].dailyMl` of such
  a channel is an estimate by the daily water change. No meter reading - warning `conditioner_no_meter_`.
- Tests: `node --experimental-strip-types --test plugins/aquarium/conditioner.test.ts`.
