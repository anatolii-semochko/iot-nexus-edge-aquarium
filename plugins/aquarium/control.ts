/**
 * "aquarium-control" process kind (AGENTS_TO_DO.md 2026-10-07..09,
 * answers C/O/T5) - the base module's control loop, one per aquarium
 * (`node_id` = its Aquarium Control node). Its config also holds the
 * aquarium's `equipment` and `biology` (sections Equipment/Biology, N1),
 * which the other modules and the simulation read.
 *
 * Every tick (1 Hz):
 * - heater: thermostat between `heater.onBelow` and `heater.offAbove`;
 *   forced off on a failed water-temperature sensor, and - each optional -
 *   on no flow or low water level;
 * - circulation pump: closed loop on `pump.targetFlowLph` (stepless PWM,
 *   the node ramps). Feed-forward from the flow calibration curve, then a
 *   slow integral correction. Clogging = 1 - flow / calibrated flow at the
 *   same power, against the curve of the current filter path (biofilter
 *   only, or with the optional filter in line). Calibration = pump off
 *   until the flow settles, then a sweep 0 -> 100 % over
 *   `pump.calibrationMinutes`, storing flow per 1 % (readings shifted by
 *   `calibrationLagSeconds` - pump ramp + sensor update interval);
 * - aeration: by schedule, or by dissolved O2 % (needs a Water Quality
 *   module); a failed/missing O2 sensor falls back to the schedule;
 * - daily water change: `dailyPercent` of the volume in equal doses at
 *   the configured times; a dose is a timed-output window on the valve,
 *   measured by the fresh-water meter and closed when complete. Guarded
 *   by supply pressure, no meter progress, a dose timeout, overflow, and
 *   a leaking valve (meter moving while closed);
 * - UV: by schedule; lamp hours counted, replacement reminder (a
 *   treatment is a manual operation by a specialist - no schedule of its
 *   own, 2026-10-13);
 * - water on the floor (the leak sensor): stops fresh water, the pump if chosen;
 * - water level: overflow stops fresh water; low level stops what
 *   `lowLevel` selects (pump, heater, water change, UV; dosing reads it
 *   too);
 * - fresh-water filter: three cartridges, each its liters through the
 *   meter since its own replacement, share left and days left.
 *
 * One-shot commands arrive as `config.actionRequest {id, action}` (same
 * pattern as the light's Test): calibrateFlow, cancelCalibration,
 * filterCleaned (recorded only - the flow curve is a calibration of its
 * own, optional after a cleaning; 2026-10-14), cartridgeReplaced {index},
 * uvLampReplaced. Counters/curves persist through
 * /aquarium-processes/:id/state.
 */

import { duringMaintenance, inMaintenance, withLevels } from "./messages.ts";
import { buildSnapshot, createTopologyCache, deviceByRole, driveNodeSignaling, dropStale, NODE_TYPES, readValues, type Topology, aquariumHoldMs, createMessageDebouncer, installedRoles, RECORD_TABLES, takeCommands, whenChanged } from "./context.ts";
import { GAUGE_DEFS, gaugeSettings, sampleExtras, sampleValues, valueInstalled, zoneOf } from "./gauges.ts";
import { targetBand, targetOf } from "./targets.ts";
import { withCo2Defaults } from "./co2Config.ts";
import { seriesDefault } from "./seriesDefaults.ts";
import { DEFAULT_EQUIPMENT } from "./model.ts";
import { dueOccurrence, gateOf, INTERNAL_FILTER_IDS, internalFilterRole, localDate, RUN_SPAN_MIN, SERVICE_IDS, withServiceDefaults, type Gate } from "./services.ts";
import { hasLoopFilter, internalFiltersOf, optionalFilterInLine, withControlDefaults } from "./controlConfig.ts";
import { evaluateSafety, ruleName, safetyOf } from "./safety.ts";
import { liveElements } from "./liveModel.ts";
import { cloggingPerDay, maintenanceItems, type MaintenanceItem } from "./maintenance.ts";
import { wem } from "./wem.ts";

const SAVE_INTERVAL_MS = 30_000;
const REASSERT_MS = 60_000;
const FLOW_LOOP_INTERVAL_MS = 5_000;
const CURVE_POINTS = 101; // flow at 0..100 % power
const SETTLE_MAX_S = 30;
const SERVICES_TTL_MS = 10 * 60_000; // dropped on a new test / calibration (RECORD_TABLES)
const SAMPLE_MS = 10_000;
const CLOG_STEP_MS = 3 * 60_000;
// the bio-filter's clogging trend (MAINTENANCE): over this many days, re-read this often
const CLOG_TREND_DAYS = 30;
const CLOG_TREND_REFRESH_MS = 60 * 60_000;

// Calibratable probes of an aquarium -> their device role (any module).
export const PROBE_ROLES: Record<string, string> = {
  ph: "ph",
  ec: "conductivity",
  no3: "nitrate",
  nh4: "ammonium",
  do: "do-saturation",
};
export const PROBE_LABELS: Record<string, string> = { ph: "pH", ec: "EC", no3: "NO3", nh4: "NH4", do: "DO" };
// manual test parameter -> the probe it checks
const TEST_PROBE: Record<string, string> = { pH: "ph", NO3: "no3", NH4: "nh4" };
// the window around a test its probe's reading is averaged over (either side)
const PROBE_AT_TEST_MS = 10 * 60_000;

interface Curve {
  points: number[]; // L/h at 0..100 %
  at: number;
}

interface ControlState {
  curves: { clean?: Curve; optional?: Curve };
  // settle (pump off until the flow reads ~0) -> sweep 0..100 %;
  // samples = [seconds since the sweep started, flow]
  calibration: { startedAt: number; sweepStartedAt: number | null; inLine: boolean; samples: number[][] } | null;
  pumpPower: number | null;
  // null - the lamp in it is not known (a new aquarium): replace it and
  // enter its life (2026-10-16; was taken as new)
  uvLampHours: number | null;
  filterCleanedAt: number | null; // the bio-filter's last cleaning (the Maintenance popup)
  // meter reading at each cartridge's replacement; none - the cartridge in
  // it is not known (a new aquarium): replace it and enter its resource
  cartridgeBaselinesL: (number | null)[];
  slotsDone: Record<string, string>; // "HH:MM" -> local date it ran
  dose: { slot: string; startL: number; doseL: number; startedAt: number; windowMs: number } | null;
  closedSince: { counterL: number; at: number } | null;
  waterToday: { date: string; liters: number }; // fresh water delivered by today's doses
  unreachableSince: number | null;
  lastActionId: number | null;
}

const freshState = (): ControlState => ({
  curves: {},
  calibration: null,
  pumpPower: null,
  uvLampHours: null,
  filterCleanedAt: null,
  cartridgeBaselinesL: [],
  slotsDone: {},
  dose: null,
  closedSince: null,
  waterToday: { date: "", liters: 0 },
  unreachableSince: null,
  lastActionId: null,
});

// `subject` - the service (services.ts id) it is about; absent - the aquarium as a whole
type Msg = { code: string; level: number; text: string; subject?: string };

// --- small pure helpers (exported for the UI/tests) ---------------------

const toMinute = (hhmm: string): number => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Is `minuteOfDay` inside any window? A window may cross midnight; "24:00" = end of day. */
export function inWindows(windows: { on: string; off: string }[] | undefined, minuteOfDay: number): boolean {
  return (windows ?? []).some(({ on, off }) => {
    const a = toMinute(on);
    const b = toMinute(off);
    return a <= b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b;
  });
}

/** Flow on a calibration curve at a power % (linear between points). */
export function curveAt(points: number[], power: number): number {
  const p = Math.max(0, Math.min(100, power));
  const i = Math.floor(p);
  if (i >= 100) return points[100];
  return points[i] + (points[i + 1] - points[i]) * (p - i);
}

/** Lowest power % at which the curve reaches `flow` (null when it never does). */
export function powerFor(points: number[], flow: number): number | null {
  for (let i = 1; i < points.length; i++) {
    if (points[i] >= flow) {
      const span = points[i] - points[i - 1];
      return i - 1 + (span > 0 ? (flow - points[i - 1]) / span : 0);
    }
  }
  return null;
}

function curveFromSamples(samples: number[][]): number[] {
  // samples: [power, flow] - average per integer %, then fill gaps linearly
  const sum = new Array(CURVE_POINTS).fill(0);
  const count = new Array(CURVE_POINTS).fill(0);
  for (const [p, f] of samples) {
    const i = Math.round(p);
    if (i < 0 || i > 100 || !(f >= 0)) continue;
    sum[i] += f;
    count[i] += 1;
  }
  const points: (number | null)[] = sum.map((s, i) => (count[i] ? s / count[i] : null));
  points[0] = points[0] ?? 0;
  let last = 0;
  for (let i = 1; i < CURVE_POINTS; i++) {
    if (points[i] !== null) {
      const from = last;
      for (let j = from + 1; j < i; j++) {
        points[j] = (points[from] as number) + (((points[i] as number) - (points[from] as number)) * (j - from)) / (i - from);
      }
      last = i;
    }
  }
  for (let j = last + 1; j < CURVE_POINTS; j++) points[j] = points[last];
  // monotone: a pump never pushes less with more power
  const out = points as number[];
  for (let i = 1; i < CURVE_POINTS; i++) out[i] = Math.max(out[i], out[i - 1]);
  return out.map((v) => Math.round(v));
}


// --- the process ---------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin
// the longest time between two turns counted as the UV lamp's work
const UV_COUNT_GAP_MS = 30_000;

export function registerAquariumControl(register: any, ctx: any): void {
  const { apiClient, logger, tickProcesses } = ctx;
  const topologies = createTopologyCache(apiClient);
  const debounce = createMessageDebouncer();
  const states = new Map<number, { state: ControlState; savedAt: number; loaded: boolean; fresh?: boolean }>();
  const written = new Map<number, { value: unknown; at: number }>();
  const flowLoopAt = new Map<number, number>();
  const uvCountedAt = new Map<number, number>(); // when the UV lamp's hours were last counted, per process
  const ledMemory = new Map<number, boolean>();
  // the last try to end an overdue maintenance period, per process
  const maintenanceTriedAt = new Map<number, number>();
  // the clogging of the last minutes (a step = a changed path) and the step's message, per process
  const clogTrail = new Map<number, { t: number; v: number }[]>();
  const clogStep = new Map<number, { text: string; i18n: ReturnType<typeof wem>["i18n"]; until: number }>();

  async function load(processId: number) {
    let entry = states.get(processId);
    if (entry) return entry;
    let state = freshState();
    try {
      const saved = await apiClient.request(`/aquarium-processes/${processId}/state`);
      if (saved?.state) state = { ...state, ...saved.state };
      // one shared cartridge before 2026-10-10: its baseline goes to all three
      const legacy = (state as any).cartridgeBaselineL;
      if (legacy !== undefined) {
        if (state.cartridgeBaselinesL.length === 0 && legacy !== null) state.cartridgeBaselinesL = [legacy, legacy, legacy];
        delete (state as any).cartridgeBaselineL;
      }
    } catch {
      // never saved yet
    }
    // `fresh` - its first tick after a (re)start: the safe state (below)
    entry = { state, savedAt: Date.now(), loaded: true, fresh: true };
    states.set(processId, entry);
    // A flow sweep can't survive a restart (its samples and timing are
    // gone) - drop it; the panel shows no calibration running.
    if (state.calibration) {
      state.calibration = null;
      state.pumpPower = null;
      await apiClient.syncMessages(processId, "message", [
        { code: `calibration_interrupted_${Date.now()}`, level: 1, subject: "filtration", ...wem("Flow calibration interrupted by a restart - start it again") },
      ], "never");
    }
    return entry;
  }

  // Writes only on change, re-asserting every REASSERT_MS (a device that
  // drifted, e.g. a manual override released, gets corrected).
  async function write(deviceId: number | undefined, value: unknown, now: number, force = false) {
    if (deviceId === undefined) return;
    const prev = written.get(deviceId);
    if (!force && prev && prev.value === value && now - prev.at < REASSERT_MS) return;
    await apiClient.setDeviceAuto(deviceId, value);
    written.set(deviceId, { value, at: now });
  }

  register("aquarium-control", async (process: any) => {
    if (process.node_id == null) return;
    const now = Date.now();
    const topology = await topologies.get(process.node_id);
    const entry = await load(process.id);
    const st = entry.state;
    const cfg: any = withControlDefaults(process.config ?? {});
    const eq = { ...DEFAULT_EQUIPMENT, ...(process.config?.equipment ?? {}) };
    const warnings: Msg[] = [];
    const errors: Msg[] = [];
    const messages: Msg[] = [];

    const dev = (role: string) => deviceByRole(topology, role, NODE_TYPES.control)?.id;
    // a device the aquarium has (on its node, switched on, in its profile) -
    // a missing reading of one it hasn't got is no failure (AGENTS_TO_DO.md
    // 2026-10-16: the fleet run - a bare tank reported "sensors failed")
    const has = (role: string) => dev(role) !== undefined;
    // every sensor of this tick in ONE batch read
    const SENSORS: [string, string][] = [
      ["water-temperature", NODE_TYPES.control],
      ["room-temperature", NODE_TYPES.control],
      ["circulation-flow", NODE_TYPES.control],
      ["level-high", NODE_TYPES.control],
      ["level-low", NODE_TYPES.control],
      ["leak", NODE_TYPES.control],
      ["fresh-water-counter", NODE_TYPES.control],
      ["fresh-water-pressure", NODE_TYPES.control],
      ["do-saturation", NODE_TYPES.waterQuality],
    ];
    const ids = SENSORS.map(([role, type]) => deviceByRole(topology, role, type)?.id);
    const ages = new Map<number, number | null>();
    const values = await readValues(apiClient, ids, ages);
    // a reading older than its "stale after" (Settings) is a failed sensor
    for (const { role, minutes } of dropStale(values, ages, SENSORS.map(([role], i) => ({ role, id: ids[i] })), process.config?.gauges, now)) {
      warnings.push({ code: `stale_${role}`, level: 1, ...wem("{{role}}: no fresh reading for {{minutes}} min - treated as failed", { role, minutes }) });
    }
    const [tempRaw, roomRaw, flowRaw, levelHigh, levelLow, leakRaw, counterRaw, supplyRaw, o2Raw] = ids.map((id) =>
      id === undefined ? undefined : values.get(id),
    );
    const temp = validNumber(tempRaw, 0, 45);
    const room = validNumber(roomRaw, -20, 60);
    const flow = validNumber(flowRaw, 0, 100_000);
    const counter = validNumber(counterRaw, 0, Number.MAX_SAFE_INTEGER);
    const supply = validNumber(supplyRaw, 0, 100);
    const o2 = validNumber(o2Raw, 0, 250);
    const overflow = levelHigh === true;
    const low = levelLow === false;
    // --- the safety rules (safety.ts - one evaluator): over the sensors
    // this aquarium has (a failed one - null)
    const reading = (role: string, value: unknown) => (has(role) ? ((value as number | boolean | null | undefined) ?? null) : undefined);
    const safety = evaluateSafety(
      {
        "level-low": reading("level-low", typeof levelLow === "boolean" ? levelLow : null),
        "level-high": reading("level-high", typeof levelHigh === "boolean" ? levelHigh : null),
        leak: reading("leak", typeof leakRaw === "boolean" ? leakRaw : null),
        "circulation-flow": reading("circulation-flow", flow),
        "do-saturation": reading("do-saturation", o2),
        "water-temperature": reading("water-temperature", temp),
      },
      { control: cfg },
    );
    const stops = (service: string) => safetyOf(safety, service).stop;
    const minuteOfDay = new Date(now).getHours() * 60 + new Date(now).getMinutes();

    await takeCommands(apiClient, process, (request) => applyAction(st, cfg, request, now, counter, messages));

    // --- a maintenance period whose countdown has ended: the normal state
    // back (the API's restore routine - the same as the dashboard's Stop);
    // tried again a minute later if it failed
    const maintenanceEnds = Date.parse(cfg.maintenance.endsAt ?? "");
    if (Number.isFinite(maintenanceEnds) && now >= maintenanceEnds && now - (maintenanceTriedAt.get(process.id) ?? 0) > 60_000) {
      maintenanceTriedAt.set(process.id, now);
      try {
        await apiClient.request(`/aquarium-maintenance/${process.node_id}/ended`, { method: "POST" });
        messages.push({ code: `maintenance_ended_${now}`, level: 1, ...wem("Maintenance period ended - the services' normal state restored") });
      } catch (err) {
        logger.warn({ processId: process.id, err }, "failed to end the maintenance period");
      }
    }

    // --- the services (Service -> Control / Settings, services.ts): a
    // service runs while switched on, no ancestor switched off, its parents
    // working and inside its schedule. A parent's working: the flow, the
    // devices as last written, the other modules from the last snapshot.
    const serviceCfg = withServiceDefaults(process.config?.services, topology.lightProcess?.config);
    const snapNow = samplers.get(process.id)?.snap;
    const lastOn = (role: string) => written.get(dev(role) ?? -1)?.value === true;
    const working = (p: string): boolean | undefined => {
      switch (p) {
        case "filtration":
          return flow !== null ? flow >= cfg.safety.noFlowLph : undefined;
        // a parent without its device isn't there - holds nothing (undefined)
        case "heating":
          return has("heater") ? lastOn("heater") : undefined;
        case "aeration":
          return has("aeration") ? lastOn("aeration") : undefined;
        case "uv":
          return has("uv") ? lastOn("uv") : undefined;
        case "waterExchange":
          return has("fresh-water-valve") ? st.dose !== null : undefined;
        case "light":
          return snapNow?.light ? Number(snapNow.light.totalPowerW) > 0 : undefined;
        case "co2":
          return snapNow?.co2 ? Boolean(snapNow.co2.valveOpen) : undefined;
        case "nutrition":
          return snapNow?.dosing ? Boolean(snapNow.dosing.running) : undefined;
        default:
          // an internal filter: its relay as last written
          if (p.startsWith("internalFilter")) return has(internalFilterRole(p)) ? lastOn(internalFilterRole(p)) : undefined;
          return undefined;
      }
    };
    const gates: Record<string, Gate> = Object.fromEntries(SERVICE_IDS.map((id) => [id, gateOf(serviceCfg, id, working, minuteOfDay)]));

    // --- level
    if (safety.active.includes("overflow")) errors.push({ code: "level_overflow", level: 1, subject: "waterExchange", ...wem("Water level above the overflow - drain blocked? Fresh water stopped") });
    if (safety.active.includes("lowLevel")) errors.push({ code: "level_low", level: 1, ...wem("Water level low - leak? Selected equipment stopped") });

    if (safety.active.includes("leak")) errors.push({ code: "leak_floor", level: 1, ...wem("Water on the floor - check the joints, filters and hoses. Fresh water stopped") });

    // --- pump: calibration sweep or closed flow loop
    let pumpPower = st.pumpPower ?? 0;
    let reseedLoop = false;
    const inLine = optionalFilterInLine(cfg);
    const curve = (inLine ? st.curves.optional : st.curves.clean)?.points;
    // the pump's real maximum - the calibrated curve's (the datasheet's before a calibration)
    const pumpMaxLph = curve ? Math.max(curve[100], 1) : eq.pumpMaxLph;
    let clogPercent: number | null = null;
    if (st.calibration) {
      const total = cfg.pump.calibrationMinutes * 60;
      const cal = st.calibration;
      if (cal.sweepStartedAt === null) {
        // settle: pump off until the flow reads (almost) nothing
        pumpPower = 0;
        const settledS = (now - cal.startedAt) / 1000;
        if ((flow !== null && flow < 0.02 * eq.pumpMaxLph && settledS > 5) || settledS > SETTLE_MAX_S) {
          cal.sweepStartedAt = now;
        }
      } else {
        const elapsed = (now - cal.sweepStartedAt) / 1000;
        pumpPower = Math.min(100, (elapsed / total) * 100);
        if (flow !== null) cal.samples.push([elapsed, flow]);
      }
      const elapsed = cal.sweepStartedAt === null ? 0 : (now - cal.sweepStartedAt) / 1000;
      if (elapsed >= total + cfg.pump.calibrationLagSeconds) {
        // a reading belongs to the power commanded `lag` seconds earlier
        // (pump ramp + sensor update interval)
        const lag = cfg.pump.calibrationLagSeconds;
        const points = curveFromSamples(
          cal.samples.map(([t, f]) => [Math.min(100, ((t - lag) / total) * 100), f]).filter(([p]) => p >= 0),
        );
        st.curves[st.calibration.inLine ? "optional" : "clean"] = { points, at: now };
        messages.push({
          code: `calibration_done_${now}`,
          level: 1,
          subject: "filtration",
          ...wem("Flow calibration done ({{v}}): {{points}} L/h at 100 %", { v: st.calibration.inLine ? "with the optional filter" : "biofilter only", points: points[100] }),
        });
        st.calibration = null;
        reseedLoop = true; // the flow loop restarts from the new curve
      }
    } else if (stops("filtration").length > 0) {
      pumpPower = 0;
    } else if (!gates.filtration.allowed) {
      // switched off / off its schedule: the pump stands, its loop restarts from the curve later
      pumpPower = 0;
      reseedLoop = true;
    } else {
      const target = cfg.pump.targetFlowLph;
      if (st.pumpPower === null) {
        pumpPower = curve ? (powerFor(curve, target) ?? 100) : 60;
      } else if (flow !== null && now - (flowLoopAt.get(process.id) ?? 0) >= FLOW_LOOP_INTERVAL_MS) {
        flowLoopAt.set(process.id, now);
        const step = (0.6 * (target - flow)) / Math.max(pumpMaxLph, 1) * 100;
        pumpPower = Math.max(0, Math.min(100, pumpPower + Math.max(-5, Math.min(5, step))));
      }
      if (pumpPower >= 99.5 && flow !== null && flow < 0.95 * target) {
        st.unreachableSince ??= now;
        if (now - st.unreachableSince > 60_000) {
          warnings.push({ code: "flow_unreachable", level: 1, subject: "filtration", ...wem("Target flow {{target}} L/h unreachable at full power ({{flow}} L/h) - filter clogged?", { target, flow: Math.round(flow) }) });
        }
      } else {
        st.unreachableSince = null;
      }
    }
    if (reseedLoop) st.pumpPower = null;
    else if (!st.calibration) st.pumpPower = pumpPower;
    if (curve && flow !== null && !st.calibration) {
      const expected = curveAt(curve, pumpPower);
      if (expected > 50 && flow < 0.05 * expected && pumpPower > 20) {
        // (almost) nothing moves at real power: not clogging - the pump
        // failed or the loop is blocked/closed
        errors.push({ code: "no_flow", level: 1, subject: "filtration", ...wem("No flow at {{pumpPower}} % pump power - pump failed or the loop is blocked", { pumpPower: Math.round(pumpPower) }) });
      } else if (expected > 50 && hasLoopFilter(cfg)) {
        // the clogging of a filter on the loop - none there, nothing clogs
        clogPercent = Math.max(0, Math.round((1 - flow / expected) * 1000) / 10);
      }
    }
    // a step of the clogging within CLOG_STEP_MS = the water's path changed
    // (the optional filter switched by hand?) - said for an hour
    if (clogPercent !== null) {
      const trail = (clogTrail.get(process.id) ?? []).filter((p) => now - p.t <= CLOG_STEP_MS);
      trail.push({ t: now, v: clogPercent });
      clogTrail.set(process.id, trail);
      const oldest = trail[0];
      if (Math.abs(clogPercent - oldest.v) >= cfg.safety.clogStepPercent) {
        clogStep.set(process.id, {
          ...wem("Clogging jumped {{from}} -> {{to}} % within minutes - the water's path changed (the optional filter switched)? Not clogging", { from: oldest.v.toFixed(0), to: clogPercent.toFixed(0) }),
          until: now + 3600_000,
        });
        clogTrail.set(process.id, [{ t: now, v: clogPercent }]);
      }
    }
    const pathStep = clogStep.get(process.id);
    if (pathStep && now < pathStep.until) warnings.push({ code: "clog_step", level: 1, subject: "filtration", text: pathStep.text, i18n: pathStep.i18n });
    if (flow === null && has("circulation-flow")) errors.push({ code: "flow_sensor", level: 1, subject: "filtration", ...wem("Flow sensor failed - pump holds its power") });
    if (!curve && has("circulation-pump") && has("circulation-flow")) warnings.push({ code: "flow_uncalibrated", level: 1, subject: "filtration", ...wem("Flow not calibrated{{v}} - run the flow calibration", { v: inLine ? " for the optional filter" : "" }) });
    await write(dev("circulation-pump"), Math.round(pumpPower * 10) / 10, now);

    // --- heater
    let heaterOn = (written.get(dev("heater") ?? -1)?.value as boolean) ?? false;
    let heaterBlocked: string | null = null;
    const heating = safetyOf(safety, "heating");
    if (temp === null) heaterBlocked = has("water-temperature") ? "water temperature sensor failed" : "no water temperature sensor";
    // the service itself: switched off / locked / off its schedule / a parent idle
    else if (!gates.heating.allowed) heaterBlocked = gates.heating.reason;
    // a safety rule (no flow - only with the flow meter: an immersion heater without a loop runs alone)
    else if (heating.stop.length > 0) heaterBlocked = ruleName(heating.stop[0]).toLowerCase();
    if (heaterBlocked || !gates.heating.allowed) heaterOn = false;
    else if (temp !== null && temp < cfg.heater.onBelow) heaterOn = true;
    else if (temp !== null && temp > cfg.heater.offAbove) heaterOn = false;
    if (safety.active.includes("tempSensor")) errors.push({ code: "temp_sensor", level: 1, subject: "heating", ...wem("Water temperature sensor failed - heater off") });
    else if (temp === null && has("heater"))
      warnings.push({ code: "heater_no_sensor", level: 1, subject: "heating", ...wem("Heater kept off - the aquarium has no water temperature sensor") });
    // held off by a safety rule or an idle parent - said; switched off, locked or off its schedule - by the user's choice, not said
    else if (heaterBlocked && has("heater") && (gates.heating.allowed || gates.heating.why === "parent"))
      warnings.push({ code: "heater_blocked", level: 1, subject: "heating", ...wem("Heater off: {{heaterBlocked}}", { heaterBlocked }) });
    if (heating.error.includes("overheat"))
      errors.push({ code: "overheat", level: 1, subject: "heating", ...wem("Water {{temp}} C - above the heater's off point by more than {{overheatC}} C", { temp: temp?.toFixed(1), overheatC: cfg.safety.overheatC }) });
    if (room === null && has("room-temperature")) warnings.push({ code: "room_sensor", level: 1, subject: "heating", ...wem("Room temperature sensor failed") });
    await write(dev("heater"), heaterOn, now);

    // --- aeration
    let aerationOn = inWindows(cfg.aeration.windows, minuteOfDay);
    let aerationBy = "schedule";
    if (cfg.aeration.mode === "oxygen") {
      if (o2 === null) {
        warnings.push({ code: "aeration_fallback", level: 1, subject: "aeration", ...wem("No valid O2 reading - aeration runs by schedule") });
      } else {
        const prev = (written.get(dev("aeration") ?? -1)?.value as boolean) ?? false;
        aerationOn = o2 < cfg.aeration.o2OnBelow ? true : o2 > cfg.aeration.o2OffAbove ? false : prev;
        aerationBy = "oxygen";
      }
    }
    if (!gates.aeration.allowed) {
      aerationOn = false;
      aerationBy = gates.aeration.reason ?? "off";
    }
    // fish safety - whatever the switch, parents or schedule
    if (safetyOf(safety, "aeration").force.length > 0) {
      aerationOn = true;
      aerationBy = "O2 emergency";
      errors.push({ code: "o2_emergency", level: 1, subject: "aeration", ...wem("Dissolved O2 {{o2}} % - emergency aeration", { o2: o2?.toFixed(0) }) });
    }
    await write(dev("aeration"), aerationOn, now);

    // --- water change
    const valveId = dev("fresh-water-valve");
    // safe state after a restart: a dose that was running is closed and
    // counted by the meter - never continued blind
    if (entry.fresh) {
      entry.fresh = false;
      if (st.dose) {
        await write(valveId, 0, now, true);
        const delivered = counter !== null ? Math.max(0, counter - st.dose.startL) : 0;
        const doseDate = localDate(st.dose.startedAt);
        st.waterToday = { date: doseDate, liters: (st.waterToday.date === doseDate ? st.waterToday.liters : 0) + delivered };
        messages.push({ code: `dose_interrupted_${now}`, level: 1, subject: "waterExchange", ...wem("Water change {{slot}} interrupted by a restart at {{delivered}} L", { slot: st.dose.slot, delivered: delivered.toFixed(1) }) });
        st.dose = null;
      }
    }
    const dosePerSlot = (eq.volumeL * cfg.waterChange.dailyPercent) / 100 / Math.max(1, cfg.waterChange.times.length);
    if (st.dose) {
      const delivered = counter !== null ? counter - st.dose.startL : 0;
      const elapsedS = (now - st.dose.startedAt) / 1000;
      let stop: Msg | null = null;
      const exchangeStops = stops("waterExchange");
      if (exchangeStops.includes("overflow")) stop = { code: "dose_overflow", level: 1, subject: "waterExchange", ...wem("Water change stopped - overflow") };
      else if (exchangeStops.includes("leak")) stop = { code: "dose_leak", level: 1, subject: "waterExchange", ...wem("Water change stopped - water on the floor") };
      else if (exchangeStops.length > 0) stop = { code: "dose_low_level", level: 1, subject: "waterExchange", ...wem("Water change stopped - {{v}}", { v: ruleName(exchangeStops[0]).toLowerCase() }) };
      else if (elapsedS > cfg.waterChange.noProgressS && delivered < 0.05) stop = { code: "dose_no_flow", level: 1, subject: "waterExchange", ...wem("Water change: the meter doesn't move with the valve open - no fresh water?") };
      else if (now - st.dose.startedAt > st.dose.windowMs) stop = { code: "dose_timeout", level: 1, subject: "waterExchange", ...wem("Water change dose timed out at {{delivered}} of {{doseL}} L", { delivered: delivered.toFixed(1), doseL: st.dose.doseL.toFixed(1) }) };
      const gatedOff = !gates.waterExchange.allowed;
      if (gatedOff && !stop && gates.waterExchange.why === "parent")
        stop = { code: "dose_skipped", level: 1, subject: "waterExchange", ...wem("Water change stopped - {{reason}}", { reason: gates.waterExchange.reason }) };
      if (stop || gatedOff || delivered >= st.dose.doseL) {
        await write(valveId, 0, now, true);
        const doseDate = localDate(st.dose.startedAt);
        st.waterToday = { date: doseDate, liters: (st.waterToday.date === doseDate ? st.waterToday.liters : 0) + Math.max(0, delivered) };
        if (stop) errors.push(stop);
        else
          messages.push({
            code: `water_change_${st.dose.slot}_${localDate(now)}`,
            level: 1,
            subject: "waterExchange",
            ...(gatedOff && delivered < st.dose.doseL
              ? wem("Water change {{slot}}: {{delivered}} L - stopped, {{reason}}", { slot: st.dose.slot, delivered: delivered.toFixed(1), reason: gates.waterExchange.reason })
              : wem("Water change {{slot}}: {{delivered}} L", { slot: st.dose.slot, delivered: delivered.toFixed(1) })),
          });
        st.dose = null;
        st.closedSince = counter !== null ? { counterL: counter, at: now } : null;
      }
    } else {
      // a time's run is due for RUN_SPAN_MIN, once per its date (services.ts
      // dueOccurrence - a time the DST switch skipped runs shifted, a
      // repeated one doesn't run twice)
      const slot = cfg.waterChange.times
        .map((t: string) => ({ t, at: dueOccurrence(t, now, RUN_SPAN_MIN, (date) => st.slotsDone[t] === date) }))
        .find((x: { at: unknown }) => x.at !== null);
      const due: string | undefined = slot?.t;
      if (slot && due && cfg.waterChange.dailyPercent > 0) {
        st.slotsDone[due] = slot.at!.date;
        if (!gates.waterExchange.allowed) {
          // switched off: silently; a parent not working: said
          if (gates.waterExchange.why === "parent")
            warnings.push({ code: "dose_skipped", level: 1, subject: "waterExchange", ...wem("Water change {{due}} skipped - {{reason}}", { due, reason: gates.waterExchange.reason }) });
        } else if (stops("waterExchange").length > 0) {
          warnings.push({ code: "dose_skipped", level: 1, subject: "waterExchange", ...wem("Water change {{due}} skipped - {{reason}}", { due, reason: ruleName(stops("waterExchange")[0]).toLowerCase() }) });
        } else if (supply === null || supply < cfg.waterChange.minSupplyBar) {
          errors.push({ code: "dose_no_pressure", level: 1, subject: "waterExchange", ...wem("Water change {{due}} skipped - supply pressure {{v}} bar", { due, v: supply ?? "?" }) });
        } else if (counter === null) {
          errors.push({ code: "dose_no_meter", level: 1, subject: "waterExchange", ...wem("Water change {{due}} skipped - fresh-water meter failed", { due }) });
        } else {
          const windowMs = Math.min(RUN_SPAN_MIN * 60_000, Math.ceil((dosePerSlot / cfg.waterChange.expectedLpm) * 60_000 * 2));
          st.dose = { slot: due, startL: counter, doseL: dosePerSlot, startedAt: now, windowMs };
          // a value change opens the window (timed-output) - never re-write the same N
          const prev = written.get(valveId ?? -1)?.value;
          await write(valveId, prev === windowMs ? windowMs + 1 : windowMs, now, true);
        }
      }
      // leak: the meter moves while the valve is closed
      if (counter !== null) {
        if (!st.closedSince || now - st.closedSince.at > cfg.waterChange.leakWindowMin * 60_000) st.closedSince = { counterL: counter, at: now };
        else if (counter - st.closedSince.counterL > cfg.waterChange.leakLiters) {
          errors.push({ code: "valve_leak", level: 1, subject: "waterExchange", ...wem("Fresh water flows with the valve closed - the valve leaks") });
        }
      }
    }

    // --- fresh-water filter cartridges
    const dailyWaterL = (eq.volumeL * cfg.waterChange.dailyPercent) / 100;
    const cartridges = cfg.cartridge.list.map((c: { name: string; capacityL: number; warnPercent?: number; errorPercent?: number }, i: number) => {
      // each cartridge its own thresholds (Service -> Settings), the shared ones before them
      const warnPercent = c.warnPercent ?? cfg.cartridge.warnPercent;
      const errorPercent = c.errorPercent ?? cfg.cartridge.errorPercent;
      const base = st.cartridgeBaselinesL[i] ?? null;
      // never replaced here - what is left is not known
      const setupNeeded = has("fresh-water-counter") && base === null;
      if (setupNeeded)
        warnings.push({ code: `cartridge_${i + 1}`, level: 1, subject: "waterExchange", ...wem("{{name}} cartridge: not set up - replace it and enter its resource", { name: c.name || `Cartridge ${i + 1}` }) });
      const leftL = counter !== null && base !== null ? Math.round(c.capacityL - (counter - base)) : null;
      const percent = leftL !== null && c.capacityL > 0 ? Math.round(Math.max(0, Math.min(100, (leftL / c.capacityL) * 100)) * 10) / 10 : null;
      const zone = percent === null ? null : percent <= errorPercent ? "error" : percent <= warnPercent ? "warning" : "ok";
      const left = wem("{{name}} cartridge: {{left}} L left - replace it", { name: c.name || `Cartridge ${i + 1}`, left: Math.max(0, leftL ?? 0) });
      if (zone === "error") errors.push({ code: `cartridge_${i + 1}`, level: 1, subject: "waterExchange", ...left });
      else if (zone === "warning") warnings.push({ code: `cartridge_${i + 1}`, level: 1, subject: "waterExchange", ...left });
      return {
        name: c.name,
        capacityL: c.capacityL,
        setupNeeded,
        leftL,
        percent,
        zone,
        warnPercent,
        errorPercent,
        daysLeft: leftL !== null && dailyWaterL > 0 ? Math.max(0, Math.floor(leftL / dailyWaterL)) : null,
      };
    });

    // --- UV
    let uvOn = inWindows(cfg.uv.windows, minuteOfDay);
    if (stops("uv").length > 0 || !gates.uv.allowed) uvOn = false;
    // the time since its last turn, whatever the tick is - UV_COUNT_GAP_MS of it at most
    const uvSince = uvCountedAt.get(process.id);
    uvCountedAt.set(process.id, now);
    if (uvOn && st.uvLampHours !== null && uvSince !== undefined) st.uvLampHours += Math.min(now - uvSince, UV_COUNT_GAP_MS) / 3_600_000;
    const uvSetupNeeded = has("uv") && st.uvLampHours === null;
    const lampLeft = st.uvLampHours === null ? null : cfg.uv.lampLifeHours - st.uvLampHours;
    if (uvSetupNeeded) {
      warnings.push({ code: "uv_lamp", level: 1, subject: "uv", ...wem("UV lamp: not set up - replace it and enter its life") });
    } else if (has("uv") && lampLeft !== null && lampLeft < cfg.uv.lampLifeHours * 0.05) {
      warnings.push({ code: "uv_lamp", level: 1, subject: "uv", ...wem("UV lamp: {{v}} h left - replace it", { v: Math.max(0, Math.round(lampLeft)) }) });
    }
    await write(dev("uv"), uvOn, now);

    // --- internal filters: the k-th internal filter row on its relay
    // `internal-filter-<k>`, by its service (switch, parents, schedule)
    // and the low-level rule
    const internal = internalFiltersOf(cfg.filters);
    const internalFilters: { id: string; name: string; on: boolean; reason: string | null }[] = [];
    for (const [k, id] of INTERNAL_FILTER_IDS.entries()) {
      const relay = dev(internalFilterRole(id));
      if (relay === undefined || k >= internal.length) {
        if (relay !== undefined) await write(relay, false, now);
        continue;
      }
      const stopped = stops(id);
      const on = gates[id].allowed && stopped.length === 0;
      await write(relay, on, now);
      internalFilters.push({ id, name: internal[k].name || `Internal filter ${k + 1}`, on, reason: stopped.length > 0 ? ruleName(stopped[0]).toLowerCase() : gates[id].reason });
    }

    // --- aquarium-wide services: manual tests, probe calibration (T7/N4)
    const services = await aquariumServices(process.id, topology, cfg, now, warnings);

    // --- publish
    const metrics = {
      services,
      waterTemp: temp,
      roomTemp: room,
      heaterOn,
      heaterBlocked,
      flowLph: flow,
      targetFlowLph: cfg.pump.targetFlowLph,
      pumpMaxLph,
      pumpPower: Math.round(pumpPower * 10) / 10,
      clogPercent,
      calibration: st.calibration
        ? {
            inLine: st.calibration.inLine,
            phase: st.calibration.sweepStartedAt === null ? "settle" : "sweep",
            progress:
              st.calibration.sweepStartedAt === null
                ? 0
                : Math.min(1, (now - st.calibration.sweepStartedAt) / (cfg.pump.calibrationMinutes * 60_000)),
          }
        : null,
      curves: { clean: st.curves.clean?.at ?? null, optional: st.curves.optional?.at ?? null },
      aerationOn,
      aerationBy,
      uvOn,
      uvLampHoursLeft: has("uv") && lampLeft !== null ? Math.round(lampLeft) : null,
      uvLampSetupNeeded: uvSetupNeeded,
      filterCleanedAt: st.filterCleanedAt ?? null,
      level: overflow ? "overflow" : low ? "low" : "normal",
      // water on the floor (null - no leak sensor)
      leak: has("leak") ? safety.active.includes("leak") : null,
      supplyBar: supply,
      freshTotalL: counter,
      cartridges,
      dose: st.dose ? { slot: st.dose.slot, doseL: st.dose.doseL } : null,
      // the water change only with its valve (none - nothing is dosed, nothing to show)
      dosePerSlotL: has("fresh-water-valve") ? Math.round(dosePerSlot * 10) / 10 : null,
      // today's water change so far vs. the day's plan (Service -> Control)
      waterChangeToday: {
        doneL: st.waterToday.date === localDate(now) ? Math.round(st.waterToday.liters * 10) / 10 : 0,
        planL: Math.round(dailyWaterL * 10) / 10,
      },
      optionalFilterInLine: inLine,
      // the aquarium's device roles in use - the dashboard greys out what
      // isn't there (gauges.ts snapshotFrom / valueInstalled)
      installedRoles: installedRoles(topology),
      // may each service run now, and why not (services.ts gateOf)
      gates,
      // the safety rules in force over the base module's sensors and what
      // they do to its services (safety.ts evaluateSafety; the CO2 and
      // dosing modules publish their own)
      safety,
      internalFilters,
    };
    // --- the aquarium's gauges: zone WEM + the logged values (`metrics.values`)
    await gaugesAndValues(process, topology, metrics, eq, { heaterOn, aerationOn, uvOn, pumpPower }, now, warnings, errors);
    await apiClient.setMetrics(process.id, metrics as any);
    // what is raised (and shown on LEDs) - after its hold time (createMessageDebouncer)
    // levels from Service -> Settings -> Messages (null - not raised)
    const aquarium = cfg;
    const signaling = aquarium.signaling;
    // a maintenance period: only the critical messages
    const muted = inMaintenance(aquarium.maintenance, now);
    const shownErrors = debounce(process.id, "error", withLevels("aquarium-control", "error", muted ? duringMaintenance("aquarium-control", errors) : errors, signaling.levels), now, aquariumHoldMs);
    const shownWarnings = debounce(process.id, "warning", withLevels("aquarium-control", "warning", muted ? duringMaintenance("aquarium-control", warnings) : warnings, signaling.levels), now, aquariumHoldMs);
    await apiClient.setCritical(process.id, shownErrors.length > 0);
    await apiClient.setWarning(process.id, shownWarnings.length > 0);
    await apiClient.syncMessages(process.id, "error", shownErrors);
    await apiClient.syncMessages(process.id, "warning", shownWarnings);
    // the routine reports (doses, refills, calibrations done...) - events
    // for the log only, not active messages: the process's row keeps to
    // what needs attention (AGENTS_TO_DO.md 2026-10-15)
    if (messages.length > 0) await apiClient.logEvents(process.id, messages);
    // the node's buzzer: WEM cast to it by its message groups (R1)
    await driveNodeSignaling(
      ctx,
      process.id,
      process.config,
      topology.nodes.find((n) => n.id === process.node_id),
      shownErrors.length > 0 ? "error" : shownWarnings.length > 0 ? "warning" : "ok",
      ledMemory,
      signaling.quietHours,
    );

    if (now - entry.savedAt >= SAVE_INTERVAL_MS || messages.length > 0) {
      entry.savedAt = now;
      await apiClient
        .request(`/aquarium-processes/${process.id}/state`, { method: "PUT", body: JSON.stringify({ state: st, t: now }) })
        .catch((err: Error) => logger.warn({ processId: process.id, err }, "failed to save aquarium-control state"));
    }
  });

  // Latest manual tests and calibrations - re-read when one is entered
  // (change events), SERVICES_TTL_MS the safety net.
  const servicesCache = new Map<number, { at: number; tests: any[]; calibrations: any[] }>();
  whenChanged(RECORD_TABLES, () => servicesCache.clear());
  // a probe's reading at a test's time - the mean of its series over PROBE_AT_TEST_MS around it; once per
  // test (a test is compared with the water it was taken from, not with the probe hours later - the pH
  // moves by more than its tolerance in a CO2 morning, 2026-11-13); null - no history then, no comparison
  const probeAtTest = new Map<string, number | null>();
  async function probeReadingAt(processId: number, probe: string, testId: unknown, testedAt: string): Promise<number | null> {
    const k = `${processId}:${probe}:${String(testId)}`;
    if (probeAtTest.has(k)) return probeAtTest.get(k) ?? null;
    const t = Date.parse(testedAt);
    let v: number | null = null;
    try {
      const key = `process:${processId}:${probe}.main`;
      const res = await apiClient.request(`/series/data?keys=${encodeURIComponent(key)}&from=${t - PROBE_AT_TEST_MS}&to=${t + PROBE_AT_TEST_MS}&points=20`);
      const pts: { v: number }[] = res?.series?.[key] ?? [];
      if (pts.length > 0) v = pts.reduce((a, p) => a + p.v, 0) / pts.length;
    } catch {
      v = null;
    }
    if (probeAtTest.size > 500) probeAtTest.clear();
    probeAtTest.set(k, v);
    return v;
  }

  async function aquariumServices(processId: number, topology: Topology, cfg: any, now: number, warnings: Msg[]) {
    let cached = servicesCache.get(processId);
    if (!cached || now - cached.at > SERVICES_TTL_MS) {
      const q = `aquariumNodeId=${topology.aquariumNodeId}`;
      const [tests, calibrations] = await Promise.all([
        apiClient.request(`/aquarium-manual-tests/latest?${q}`).catch(() => []),
        apiClient.request(`/aquarium-calibrations/latest?${q}`).catch(() => []),
      ]);
      cached = { at: now, tests, calibrations };
      servicesCache.set(processId, cached);
    }
    const days = (iso: string | undefined) => (iso ? (now - Date.parse(iso)) / 86_400_000 : Infinity);

    const testsDue = Object.entries(cfg.manualTests.intervalDays as Record<string, number>)
      .filter(([param, interval]) => interval > 0 && days(cached!.tests.find((t) => t.parameter === param)?.tested_at) > interval)
      .map(([param]) => param);
    if (testsDue.length > 0) warnings.push({ code: "tests_due", level: 1, ...wem("Manual tests due: {{testsDue}}", { testsDue: testsDue.join(", ") }) });

    const installed = Object.entries(PROBE_ROLES).filter(([, role]) => deviceByRole(topology, role));
    const calibrationDue = installed
      .filter(([probe]) => {
        const interval = cfg.calibration.intervalDays[probe] ?? 0;
        return interval > 0 && days(cached!.calibrations.find((c) => c.probe === probe)?.calibrated_at) > interval;
      })
      .map(([probe]) => PROBE_LABELS[probe]);
    if (calibrationDue.length > 0) warnings.push({ code: "calibration_due", level: 1, ...wem("Probe calibration due: {{calibrationDue}}", { calibrationDue: calibrationDue.join(", ") }) });

    // a fresh test (< 6 h) against the probe's reading at the test's time
    const mismatches: string[] = [];
    for (const [param, probe] of Object.entries(TEST_PROBE)) {
      const test = cached.tests.find((t) => t.parameter === param);
      const device = deviceByRole(topology, PROBE_ROLES[probe]);
      if (!test || !device || days(test.tested_at) > 0.25) continue;
      const reading = await probeReadingAt(processId, probe, test.id ?? test.tested_at, test.tested_at);
      if (reading === null) continue;
      const tolerance = cfg.manualTests.tolerance[param] ?? Infinity;
      if (Number.isFinite(reading) && Math.abs(reading - test.value) > tolerance) {
        // the probe's raw reading carries float noise - rounded for the message
        mismatches.push(`${PROBE_LABELS[probe]} reads ${Number(reading.toFixed(2))}, test ${test.value}`);
      }
    }
    if (mismatches.length > 0) {
      warnings.push({ code: "probe_mismatch", level: 1, ...wem("Calibrate: {{mismatches}}", { mismatches: mismatches.join("; ") }) });
    }
    return {
      testsDue,
      calibrationDue,
      lastTests: Object.fromEntries(cached.tests.map((t) => [t.parameter, { value: t.value, at: t.tested_at }])),
      lastCalibrations: Object.fromEntries(cached.calibrations.map((c) => [c.probe, c.calibrated_at])),
      probes: installed.map(([probe]) => probe),
      // the intervals (days; 0 - none) - a planner sees what falls due before its next visit
      testIntervals: cfg.manualTests.intervalDays,
      calibrationIntervals: Object.fromEntries(installed.map(([probe]) => [probe, cfg.calibration.intervalDays[probe] ?? 0])),
    };
  }

  // Every SAMPLE_MS: a fresh snapshot of all modules -> zone WEM by each
  // value's settings (gauges.ts; levels from Service -> Settings) and an
  // The aquarium's values, every SAMPLE_MS: published in `metrics.values`
  // (the convention the core Data Logger logs from - the time series,
  // AGENTS_TO_DO.md 2026-10-16; this process no longer writes a history of
  // its own), each declared once as a series (seriesDefaults.ts).
  const samplers = new Map<
    number,
    {
      at: number;
      values: Record<string, number>;
      declared: Set<string>;
      zoneMsgs: Msg[][];
      snap?: any;
      // since when each held value is outside target +/- hysteresis
      offSince?: Record<string, number>;
      // the MAINTENANCE list (maintenance.ts), and the bio-filter's
      // clogging trend (% a day) read from its series once an hour
      maintenance?: MaintenanceItem[];
      clog?: { at: number; rate: number | null };
    }
  >();

  // The clogging's growth, % a day, from the last 30 days of its series
  // (the core's time series, hourly points) - re-read once an hour.
  async function cloggingRate(processId: number, sm: { clog?: { at: number; rate: number | null } }, cleanedAt: number | null, now: number) {
    if (sm.clog && now - sm.clog.at < CLOG_TREND_REFRESH_MS) return sm.clog.rate;
    let rate: number | null = sm.clog?.rate ?? null;
    try {
      const key = `process:${processId}:clogging.main`;
      const q = new URLSearchParams({ keys: key, from: String(now - CLOG_TREND_DAYS * 86_400_000), to: String(now), points: String(CLOG_TREND_DAYS * 24) });
      const data = await apiClient.request(`/series/data?${q}`);
      rate = cloggingPerDay(data?.series?.[key] ?? null, cleanedAt);
    } catch (err) {
      logger.warn({ processId, err }, "failed to read the clogging trend");
    }
    sm.clog = { at: now, rate };
    return rate;
  }

  async function gaugesAndValues(process: any, topology: Topology, metrics: any, eq: any, actuators: any, now: number, warnings: Msg[], errors: Msg[]) {
    let sm = samplers.get(process.id);
    if (!sm) {
      sm = { at: 0, values: {}, declared: new Set(), zoneMsgs: [[], []] };
      samplers.set(process.id, sm);
    }
    if (now - sm.at >= SAMPLE_MS) {
      sm.at = now;
      // the other modules' live metrics - this tick's process list
      const processes = tickProcesses();
      const snap = buildSnapshot(topology, processes, metrics);
      // the other modules' state for the next ticks' service gates
      sm.snap = snap;
      const gaugeConfig = process.config?.gauges ?? {};
      const warnZ: Msg[] = [];
      const errZ: Msg[] = [];
      for (const g of GAUGE_DEFS) {
        for (const v of g.values) {
          if (v.onoff || v.checkedBy || !valueInstalled(snap, v)) continue;
          const x = v.read(snap);
          if (typeof x !== "number" || !Number.isFinite(x)) continue;
          const set = gaugeSettings(gaugeConfig, g, v, snap);
          const zone = zoneOf(x, set.limits);
          const level = zone === "error" ? set.wem.error : zone === "warning" ? set.wem.warning : null;
          if (level == null) continue;
          const name = v.key === "main" ? g.name : `${g.name} ${v.title ?? v.key}`;
          const params = { name, value: x.toFixed(v.decimals), unit: v.unit };
          const said = zone === "error" ? wem("{{name}}: {{value}} {{unit}} - out of the safe range", params) : wem("{{name}}: {{value}} {{unit}} - outside the normal range", params);
          (zone === "error" ? errZ : warnZ).push({ code: `zone_${g.id}_${v.key}`, level, ...said, subject: g.service });
        }
      }
      // a held value too long outside target +/- hysteresis (Settings: "off target after")
      const co2Process = processes.find((p: any) => p.kind === "aquarium-co2-control" && topology.nodes.some((n) => n.id === p.node_id));
      const configs = { control: withControlDefaults(process.config ?? {}), co2: co2Process ? withCo2Defaults(co2Process.config ?? {}) : null };
      const offSince = (sm.offSince ??= {});
      const seen = new Set<string>();
      for (const g of GAUGE_DEFS) {
        for (const v of g.values) {
          if (v.onoff || !valueInstalled(snap, v)) continue;
          const key = `${g.id}.${v.key}`;
          const x = v.read(snap);
          const set = gaugeSettings(gaugeConfig, g, v, snap);
          const band = targetBand(
            targetOf(key, { control: configs.control, co2: configs.co2, installed: () => true }),
            configs,
            gaugeConfig[key],
            snap.co2,
          );
          if (!band || !set.offTarget.notify || typeof x !== "number" || (x >= band.low && x <= band.high)) continue;
          seen.add(key);
          offSince[key] ??= now;
          if (now - offSince[key] >= set.offTarget.afterMin * 60_000 && set.wem.warning != null) {
            const name = v.key === "main" ? g.name : `${g.name} ${v.title ?? v.key}`;
            warnZ.push({
              code: `off_target_${g.id}_${v.key}`,
              level: set.wem.warning,
              subject: g.service,
              ...wem("{{name}}: {{x}} {{unit}} - off its target ({{v}}-{{v2}}) for {{v3}} min", { name, x: x.toFixed(v.decimals), unit: v.unit, v: Number(band.low.toFixed(v.decimals + 1)), v2: Number(band.high.toFixed(v.decimals + 1)), v3: Math.round((now - offSince[key]) / 60_000) }),
            });
          }
        }
      }
      for (const key of Object.keys(offSince)) if (!seen.has(key)) delete offSince[key];
      sm.zoneMsgs = [warnZ, errZ];
      const sample: Record<string, number> = {
        ...sampleValues(snap),
        ...sampleExtras(snap),
        "power.heater": actuators.heaterOn ? eq.heaterWatts : 0,
        "power.pump": eq.pumpWatts * Math.pow((actuators.pumpPower ?? 0) / 100, 2),
        "power.aerator": actuators.aerationOn ? eq.aeratorWatts : 0,
        "power.uv": actuators.uvOn ? eq.uvWatts : 0,
      };
      if (snap.light) sample["power.light"] = Number(snap.light.totalPowerW) || 0;
      // a fertilizer pump while it doses (Profile -> Equipment)
      if (snap.dosing) sample["power.dosing"] = snap.dosing.running ? (eq.dosingPumpWatts ?? 0) : 0;
      if (typeof metrics.freshTotalL === "number") sample["counter.freshL"] = metrics.freshTotalL;
      if (typeof snap.co2?.bubbleCount === "number") sample["counter.bubbles"] = snap.co2.bubbleCount;
      (snap.dosing?.totalMl ?? []).forEach((ml: number, i: number) => {
        if (typeof ml === "number") sample[`counter.dosed${i + 1}`] = ml;
      });
      sm.values = Object.fromEntries(Object.entries(sample).map(([k, x]) => [k, Math.round(x * 1000) / 1000]));
      // a value seen the first time - declared as a series (its default policy)
      const fresh = Object.keys(sm.values).filter((k) => !sm!.declared.has(k));
      const items = fresh.map(seriesDefault).filter((d): d is NonNullable<ReturnType<typeof seriesDefault>> => d !== null);
      if (items.length > 0) {
        try {
          await apiClient.declareSeries(process.id, items);
          fresh.forEach((k) => sm!.declared.add(k));
        } catch (err) {
          logger.warn({ processId: process.id, err }, "failed to declare the aquarium's series");
        }
      } else fresh.forEach((k) => sm!.declared.add(k));

      // the MAINTENANCE list over the same elements the dashboard draws
      const dosingNode = topology.byType.get(NODE_TYPES.dosing);
      const dosingProcess = dosingNode ? processes.find((p: any) => p.kind === "aquarium-nutrient-dosing" && p.node_id === dosingNode.id) ?? null : null;
      const elements = liveElements(snap, gaugeConfig, { light: topology.lightProcess, dosing: dosingProcess });
      const hasClogging = elements.some((e) => e.id === "clogging" && e.state !== "absent" && e.value != null);
      sm.maintenance = maintenanceItems({
        elements,
        control: { metrics, config: process.config },
        dosing: dosingProcess,
        cloggingRate: hasClogging ? await cloggingRate(process.id, sm, metrics.filterCleanedAt ?? null, now) : null,
        now,
      });
    }
    warnings.push(...sm.zoneMsgs[0]);
    errors.push(...sm.zoneMsgs[1]);
    metrics.values = sm.values;
    metrics.maintenance = sm.maintenance ?? [];
  }

  function applyAction(st: ControlState, cfg: any, request: any, now: number, counter: number | null, messages: Msg[]) {
    if (!request || request.id === undefined || request.id === st.lastActionId) return;
    st.lastActionId = request.id;
    switch (request.action) {
      case "filterCleaned":
        st.filterCleanedAt = now;
        messages.push({ code: `filter_cleaned_${now}`, level: 1, subject: "filtration", ...wem("Bio-filter cleaned") });
        break;
      case "calibrateFlow":
        st.calibration = { startedAt: now, sweepStartedAt: null, inLine: optionalFilterInLine(cfg), samples: [] };
        break;
      case "cancelCalibration":
        st.calibration = null;
        st.pumpPower = null;
        break;
      case "cartridgeReplaced": {
        const i = Number(request.index);
        const c = cfg.cartridge.list[i];
        if (!c) break;
        st.cartridgeBaselinesL[i] = counter;
        messages.push({ code: `cartridge_replaced_${i + 1}_${now}`, level: 1, subject: "waterExchange", ...wem("{{name}} cartridge replaced", { name: c.name || `Cartridge ${i + 1}` }) });
        break;
      }
      case "uvLampReplaced":
        st.uvLampHours = 0;
        messages.push({ code: `uv_replaced_${now}`, level: 1, subject: "uv", ...wem("UV lamp replaced") });
        break;
    }
  }
}

function validNumber(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  return v !== undefined && v !== null && Number.isFinite(n) && n >= min && n <= max ? n : null;
}


export type { Topology };
