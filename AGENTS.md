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
