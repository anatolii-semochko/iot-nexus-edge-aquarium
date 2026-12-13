/**
 * "aquarium-co2-control" process kind (AGENTS_TO_DO.md 2026-10-09) - one
 * per CO2 Control node (`node_id`), attached to its aquarium by
 * `nodes.parent_id`. Modes and settings: co2Config.ts.
 *
 * Every tick:
 * - the CO2 window from the light period (or a schedule); outside it the
 *   valve stays closed, always;
 * - phDrop: the baseline pH = average of the last minutes before the
 *   window opens, taken once a day;
 * - the decision (mode, safety: pH minimum, O2 minimum from a Water
 *   Quality module, optional flow / water-level interlocks of the base
 *   module) -> the valve as a timed-output lease: open = a window of
 *   `leaseSeconds`, renewed every third of it (alternating N / N+1, so a
 *   renewal is a value change); closed = 0. A lost orchestrator closes
 *   the valve within one lease;
 * - bubbles: rate from the counter over the last minute; while open and
 *   settled - the warning/error band ("adjust the dosing regulator");
 *   while closed and settled - any bubbles = the valve leaks/sticks;
 * - storage: a gas cylinder - % between `co2MinBar` and `co2FullBar`
 *   (equipment of the aquarium), days left from the pressure trend; a
 *   liquid one (2026-10-16) - its pressure says nothing of what is left
 *   until nearly empty: the CO2 used is counted from the bubbles
 *   (`co2BubbleMg` each) against `co2FillKg`, days left from the average
 *   daily bubbles; daily pressure + bubbles kept 60 days;
 * - a refill / a new cylinder: the pressure jumping up, or recorded by
 *   hand (`config.actionRequest {id, action: "cylinderReplaced"}` - a
 *   liquid cylinder's pressure barely changes);
 * - the node's status LEDs show this process's worst state.
 */

import { duringMaintenance, inMaintenance, withLevels } from "./messages.ts";
import { cachedFleet, createLightPeriodCache, createTopologyCache, driveNodeSignaling, deviceByRole, dropStale, NODE_TYPES, readValues, aquariumHoldMs, createMessageDebouncer, aboutService, takeCommands } from "./context.ts";
import { inWindows } from "./control.ts";
import { DEFAULT_EQUIPMENT } from "./model.ts";
import { phForCo2, withCo2Defaults } from "./co2Config.ts";
import { evaluateSafety, ruleName, safetyOf } from "./safety.ts";
import { withControlDefaults } from "./controlConfig.ts";
import { valueLimits } from "./gauges.ts";
import { gateOf, localDate, withServiceDefaults } from "./services.ts";
import { wem } from "./wem.ts";

const SAVE_INTERVAL_MS = 60_000;
const BASELINE_MINUTES = 10;
// a refill = the pressure up by `storage.refillBar` within this
const REFILL_WINDOW_MS = 30 * 60_000;
const HISTORY_DAYS = 60;

const baselineAgeDays = (date: string, today: string) => (Date.parse(today) - Date.parse(date)) / 86_400_000;

type Msg = { code: string; level: number; text: string; subject?: string };

interface Co2State {
  baseline: { date: string; ph: number } | null;
  preWindowPh: number[]; // samples of the last minutes before the window
  daily: { date: string; bar: number | null; bubbles: number }[];
  dayStartBubbles: number | null;
  valveOpenSince: number | null;
  valveClosedSince: number | null;
  leaseValue: number;
  leaseWrittenAt: number;
  // the last refill (the pressure jumped up), its date (local) and the
  // consumption before it - the days left until enough days after it
  refillAt: number | null;
  refillDate: string | null;
  ratePerDay: number | null;
  // liquid storage: the CO2 used since the refill, kg, and the counter's
  // last reading it was counted to
  usedKg: number;
  lastCount: number | null;
  lastActionId: number | null;
}

const freshState = (): Co2State => ({
  baseline: null,
  preWindowPh: [],
  daily: [],
  dayStartBubbles: null,
  valveOpenSince: null,
  valveClosedSince: null,
  leaseValue: 0,
  leaseWrittenAt: 0,
  refillAt: null,
  usedKg: 0,
  lastCount: null,
  lastActionId: null,
  refillDate: null,
  ratePerDay: null,
});


function validNumber(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  return v !== undefined && v !== null && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

const hhmm = (minute: number) =>
  `${String(Math.floor(((minute + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((minute % 60) + 60) % 60).padStart(2, "0")}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin
export function registerAquariumCo2Control(register: any, ctx: any): void {
  const { apiClient, logger } = ctx;
  const topologies = createTopologyCache(apiClient);
  const debounce = createMessageDebouncer();
  const lightPeriod = createLightPeriodCache(apiClient);
  const entries = new Map<number, { state: Co2State; savedAt: number }>();
  const bubbleSamples = new Map<number, { t: number; count: number }[]>();
  // the cylinder pressure of the last REFILL_WINDOW_MS, per process
  const barTrail = new Map<number, { t: number; v: number }[]>();
  const leds = new Map<number, boolean>();

  register("aquarium-co2-control", async (process: any) => {
    if (process.node_id == null) return;
    const now = Date.now();
    const { nodes } = await cachedFleet(apiClient);
    const self = nodes.find((n: any) => n.id === process.node_id);
    if (!self?.parent_id) {
      await apiClient.setWarning(process.id, true);
      await apiClient.syncMessages(process.id, "warning", [
        { code: "not_attached", level: 1, ...wem("CO2 Control is not attached to an aquarium (Node settings -> Attached to)") },
      ]);
      return;
    }
    const topology = await topologies.get(self.parent_id);
    const node = topology.nodes.find((n) => n.id === process.node_id);
    let entry = entries.get(process.id);
    if (!entry) {
      let state = freshState();
      try {
        const saved = await apiClient.request(`/aquarium-processes/${process.id}/state`);
        if (saved?.state) state = { ...state, ...saved.state };
      } catch {
        // never saved
      }
      // After a restart the valve's real state is unknown - the node went
      // fail-safe (closed) if the gap was long. Start from closed: a needed
      // valve reopens with a fresh lease, and the bubble checks wait for
      // their settle time again.
      state.leaseValue = 0;
      state.valveOpenSince = null;
      state.valveClosedSince = null;
      entry = { state, savedAt: now };
      entries.set(process.id, entry);
    }
    const st = entry.state;
    const cfg: any = withCo2Defaults(process.config ?? {});
    const control = topology.controlProcess?.config ?? {};
    const eq = { ...DEFAULT_EQUIPMENT, ...(control.equipment ?? {}) };
    const errors: Msg[] = [];
    const warnings: Msg[] = [];
    const messages: Msg[] = [];

    // every reading of this tick in ONE batch read
    const READS: [string, string][] = [
      ["ph", NODE_TYPES.co2],
      ["cylinder-pressure", NODE_TYPES.co2],
      ["bubble-counter", NODE_TYPES.co2],
      ["do-saturation", NODE_TYPES.waterQuality],
      ["circulation-flow", NODE_TYPES.control],
      ["level-low", NODE_TYPES.control],
    ];
    const ids = READS.map(([role, type]) => deviceByRole(topology, role, type)?.id);
    const ages = new Map<number, number | null>();
    const values = await readValues(apiClient, ids, ages);
    // a reading older than its "stale after" (Settings) is a failed sensor
    for (const { role, minutes } of dropStale(values, ages, READS.map(([role], i) => ({ role, id: ids[i] })), control.gauges, now)) {
      warnings.push({ code: `stale_${role}`, level: 1, ...wem("{{role}}: no fresh reading for {{minutes}} min - treated as failed", { role, minutes }) });
    }
    const [phRaw, barRaw, countRaw, o2Raw, flowRaw, levelLowRaw] = ids.map((id) => (id === undefined ? undefined : values.get(id)));
    // a calibration wizard has the pH probe in a buffer: no reading, no control on it
    const calibratingPh = process.config?.calibratingProbe?.probe === "ph" && process.config.calibratingProbe.until > now;
    const ph = calibratingPh ? null : validNumber(phRaw, 3, 11);
    const bar = validNumber(barRaw, 0, 300);
    const count = validNumber(countRaw, 0, Number.MAX_SAFE_INTEGER);
    const o2 = validNumber(o2Raw, 0, 250);
    const flow = validNumber(flowRaw, 0, 100_000);
    const date = new Date(now);
    const minute = date.getHours() * 60 + date.getMinutes();
    const today = localDate(now);

    // --- daily statistics (pressure, bubbles)
    if (count !== null) {
      let day = st.daily.find((d) => d.date === today);
      if (!day) {
        day = { date: today, bar, bubbles: 0 };
        st.daily.push(day);
        st.daily = st.daily.slice(-HISTORY_DAYS);
        st.dayStartBubbles = count;
      }
      if (st.dayStartBubbles === null || count < st.dayStartBubbles) st.dayStartBubbles = count;
      day.bubbles = count - st.dayStartBubbles;
      if (bar !== null) day.bar = bar;
    }

    // --- bubble rate over the last minute
    const samples = bubbleSamples.get(process.id) ?? [];
    if (count !== null) samples.push({ t: now, count });
    while (samples.length > 0 && now - samples[0].t > 60_000) samples.shift();
    bubbleSamples.set(process.id, samples);
    const span = samples.length > 1 ? (samples[samples.length - 1].t - samples[0].t) / 60_000 : 0;
    const bpm = span > 0.5 ? (samples[samples.length - 1].count - samples[0].count) / span : null;

    // --- the CO2 used, counted from the bubbles (the liquid storage's
    // "what is left"); a counter that went back (replaced) restarts the count
    const liquid = eq.co2StorageType === "liquid";
    if (count !== null) {
      if (st.lastCount !== null && count >= st.lastCount) st.usedKg += ((count - st.lastCount) * eq.co2BubbleMg) / 1e6;
      st.lastCount = count;
    }
    const refilled = (text: string) => {
      st.refillAt = now;
      st.refillDate = today;
      st.usedKg = 0;
      messages.push({ code: `refill_${now}`, level: 1, text });
    };
    // a new / refilled cylinder recorded by hand (Service: the CO2 storage's maintenance)
    await takeCommands(apiClient, process, (request) => {
      if (request.id === st.lastActionId) return;
      st.lastActionId = request.id;
      if (request.action === "cylinderReplaced") refilled("CO2 cylinder replaced / refilled");
    });

    // --- the CO2 window
    const period = await lightPeriod(topology);
    const windowOpen = period
      ? inWindows([{ on: hhmm(period.on - cfg.window.startBeforeLightMin), off: hhmm(period.off - cfg.window.stopBeforeLightEndMin) }], minute)
      : inWindows(cfg.window.schedule, minute);
    const windowStart = period ? period.on - cfg.window.startBeforeLightMin : null;

    // --- phDrop baseline: the last BASELINE_MINUTES before the window
    if (windowStart !== null || cfg.window.schedule.length > 0) {
      const start = windowStart ?? Number(String(cfg.window.schedule[0].on).slice(0, 2)) * 60 + Number(String(cfg.window.schedule[0].on).slice(3, 5));
      const before = (start - minute + 1440) % 1440;
      if (before > 0 && before <= BASELINE_MINUTES && ph !== null) {
        st.preWindowPh.push(ph);
        if (st.preWindowPh.length > BASELINE_MINUTES * 60) st.preWindowPh.shift();
      }
      if (windowOpen && st.baseline?.date !== today && st.preWindowPh.length > 0) {
        st.baseline = { date: today, ph: st.preWindowPh.reduce((a, b) => a + b, 0) / st.preWindowPh.length };
        st.preWindowPh = [];
      }
    }

    // --- KH (latest manual test) for the co2 mode
    let kh = cfg.co2.khFallback;
    if (cfg.mode === "co2") {
      try {
        const latest = await apiClient.request(`/aquarium-manual-tests/latest?aquariumNodeId=${topology.aquariumNodeId}&parameter=KH`);
        if (validNumber(latest?.value, 0.5, 30) !== null) kh = latest.value;
      } catch {
        warnings.push({ code: "kh_missing", level: 1, ...wem("No KH test yet - CO2 target uses KH {{kh}}", { kh }) });
      }
    }

    // --- decide
    let mode = cfg.mode;
    if (calibratingPh) {
      warnings.push({ code: "ph_calibrating", level: 1, ...wem("pH probe is being calibrated - CO2 closed") });
    } else if (ph === null && mode !== "schedule") {
      mode = "schedule";
      errors.push({ code: "ph_sensor", level: 1, ...wem("pH sensor failed - CO2 runs by schedule (whole window)") });
    }
    let target: { open: number; close: number } | null = null;
    if (mode === "ph") target = { open: cfg.ph.openAbove, close: cfg.ph.closeBelow };
    else if (mode === "phDrop" && st.baseline && baselineAgeDays(st.baseline.date, today) <= cfg.phDrop.baselineMaxAgeDays) {
      // today's baseline, or a recent one when today's was missed (e.g. the
      // system was down before the window opened)
      if (st.baseline.date !== today) {
        warnings.push({ code: "old_baseline", level: 1, ...wem("No baseline pH today - using the one from {{date}}", { date: st.baseline.date }) });
      }
      const t = st.baseline.ph - cfg.phDrop.drop;
      target = { open: t + cfg.phDrop.hysteresis, close: t - cfg.phDrop.hysteresis };
    } else if (mode === "phDrop") {
      warnings.push({ code: "no_baseline", level: 1, ...wem("No recent baseline pH - CO2 by schedule until the next window") });
      mode = "schedule";
    } else if (mode === "co2") {
      const t = phForCo2(cfg.co2.targetMgL, kh);
      target = { open: t + cfg.co2.hysteresis, close: t - cfg.co2.hysteresis };
    }

    const wasOpen = st.leaseValue > 0;
    let open = false;
    let reason = "outside the CO2 window";
    if (calibratingPh) {
      reason = "pH probe calibration";
    } else if (windowOpen) {
      if (mode === "schedule") {
        open = true;
        reason = "schedule";
      } else if (target && ph !== null) {
        open = ph > target.open ? true : ph < target.close ? false : wasOpen;
        reason = open ? `pH ${ph.toFixed(2)} above target` : `pH ${ph.toFixed(2)} at target`;
      }
    }
    // the safety rules (safety.ts - one evaluator) over the sensors read
    // here (a failed one - null; no such sensor - not decided: the no-flow
    // rule needs the aquarium's flow meter, a tank without a loop)
    const reading = (role: string, value: number | boolean | null) =>
      ids[READS.findIndex(([r]) => r === role)] !== undefined ? value : undefined;
    const safety = evaluateSafety(
      {
        ph: reading("ph", ph),
        "do-saturation": reading("do-saturation", o2),
        "circulation-flow": reading("circulation-flow", flow),
        "level-low": reading("level-low", typeof levelLowRaw === "boolean" ? levelLowRaw : null),
      },
      { control: withControlDefaults(control), co2: cfg },
    );
    // each rule's message: an error for the water's chemistry, a warning for the equipment's state
    const SAFETY_MSG: Record<string, () => [Msg, "error" | "warning"]> = {
      phLow: () => [{ code: "ph_min", level: 1, ...wem("pH {{ph}} below the minimum {{phMin}} - CO2 closed", { ph: ph?.toFixed(2), phMin: cfg.safety.phMin }) }, "error"],
      o2Low: () => [{ code: "o2_min", level: 1, ...wem("O2 {{o2}} % below {{o2Min}} % - CO2 closed", { o2: o2?.toFixed(0), o2Min: cfg.safety.o2Min }) }, "error"],
      noFlow: () => [{ code: "no_flow", level: 1, ...wem("No circulation flow - CO2 closed") }, "warning"],
      lowLevel: () => [{ code: "low_level", level: 1, ...wem("Low water level - CO2 closed") }, "warning"],
    };
    if (windowOpen) {
      for (const rule of safetyOf(safety, "co2").stop) {
        const [msg, type] = SAFETY_MSG[rule]?.() ?? [{ code: `safety_${rule}`, level: 1, ...wem("CO2 closed - {{v}}", { v: ruleName(rule).toLowerCase() }) }, "warning"];
        open = false;
        reason = msg.text;
        (type === "error" ? errors : warnings).push(msg);
      }
    }
    // the CO2 service (Service -> Control / Settings, services.ts): switched
    // on, no ancestor off, its parents working - the filtration by the flow;
    // the light switched off locks it, its "working" isn't judged here (the
    // CO2 window already follows the light's day, starting before it)
    const noFlowLph = withControlDefaults(control).safety.noFlowLph;
    const gate = gateOf(withServiceDefaults(control.services, topology.lightProcess?.config), "co2", (p) =>
      p === "filtration" ? (flow !== null ? flow >= noFlowLph : undefined) : undefined,
    );
    if (!gate.allowed && windowOpen) {
      open = false;
      reason = gate.reason ?? "service off";
    }
    // a gas cylinder - by its pressure; a liquid one - by the CO2 used (and
    // empty once the pressure is down at the minimum)
    const leftKg = Math.max(0, eq.co2FillKg - st.usedKg);
    const storagePercent = liquid
      ? bar !== null && bar <= eq.co2MinBar
        ? 0
        : Math.max(0, Math.min(100, (leftKg / eq.co2FillKg) * 100))
      : bar !== null
        ? Math.max(0, Math.min(100, ((bar - eq.co2MinBar) / (eq.co2FullBar - eq.co2MinBar)) * 100))
        : null;
    // the warning / error - the Cylinder gauge's zones (Service -> Settings)
    const storageLimits = valueLimits(control.gauges, "co2Days", "pressure");
    if (storagePercent !== null && storagePercent <= 0) {
      if (windowOpen) errors.push({ code: "storage_empty", level: 1, ...wem("CO2 storage empty") });
    } else if (bar !== null && storageLimits?.errLow != null && bar <= storageLimits.errLow) {
      errors.push({ code: "storage_low", level: 1, ...wem("CO2 storage {{bar}} bar - replace/refill", { bar: bar.toFixed(1) }) });
    } else if (bar !== null && storageLimits?.warnLow != null && bar <= storageLimits.warnLow) {
      warnings.push({ code: "storage_low", level: 1, ...wem("CO2 storage {{bar}} bar", { bar: bar.toFixed(1) }) });
    }
    if (bar === null) errors.push({ code: "pressure_sensor", level: 1, ...wem("CO2 storage pressure sensor failed") });

    // --- the valve lease
    const valve = deviceByRole(topology, "co2-valve", NODE_TYPES.co2);
    const leaseMs = cfg.leaseSeconds * 1000;
    if (valve) {
      if (open && (!wasOpen || now - st.leaseWrittenAt >= leaseMs / 3)) {
        st.leaseValue = st.leaseValue === leaseMs ? leaseMs + 1 : leaseMs;
        await apiClient.setDeviceAuto(valve.id, st.leaseValue);
        st.leaseWrittenAt = now;
      } else if (!open && wasOpen) {
        st.leaseValue = 0;
        await apiClient.setDeviceAuto(valve.id, 0);
        st.leaseWrittenAt = now;
      }
    }
    if (open && !wasOpen) {
      st.valveOpenSince = now;
      st.valveClosedSince = null;
    } else if (!open && wasOpen) {
      st.valveClosedSince = now;
      st.valveOpenSince = null;
    }
    st.valveClosedSince ??= open ? null : now;

    // --- bubbles vs. the valve
    const b = cfg.bubbles;
    // the band - the Bubbles gauge's zones (Service -> Settings)
    const band = valueLimits(control.gauges, "co2Days", "bubbles");
    const outside = (low: number | null | undefined, high: number | null | undefined) => (bpm as number) < (low ?? -Infinity) || (bpm as number) > (high ?? Infinity);
    const range = (low: number | null | undefined, high: number | null | undefined) => `${low ?? "-"}-${high ?? "-"}`;
    if (bpm !== null) {
      if (open && st.valveOpenSince !== null && now - st.valveOpenSince > b.settleSeconds * 1000 && band) {
        if (outside(band.errLow, band.errHigh)) errors.push({ code: "bubbles", level: 1, ...wem("Bubbles {{bpm}}/min outside {{errHigh}} - adjust the CO2 regulator", { bpm: bpm.toFixed(0), errHigh: range(band.errLow, band.errHigh) }) });
        else if (outside(band.warnLow, band.warnHigh)) warnings.push({ code: "bubbles", level: 1, ...wem("Bubbles {{bpm}}/min outside {{warnHigh}} - adjust the CO2 regulator", { bpm: bpm.toFixed(0), warnHigh: range(band.warnLow, band.warnHigh) }) });
      }
      // bubbles fade out slowly after closing (inertia): judge only after
      // twice the settle time, and allow a few stragglers
      if (!open && st.valveClosedSince !== null && now - st.valveClosedSince > (2 * b.settleSeconds + 60) * 1000 && bpm > 5) {
        errors.push({ code: "valve_leak", level: 1, ...wem("Bubbles {{bpm}}/min with the valve closed - the CO2 valve leaks or sticks", { bpm: bpm.toFixed(0) }) });
      }
    }

    // --- days left from the pressure trend
    // a refill (partial or full): the pressure up by `storage.refillBar`
    // within REFILL_WINDOW_MS - recorded, the trend starts again after it
    if (bar !== null) {
      const trail = (barTrail.get(process.id) ?? []).filter((p) => now - p.t <= REFILL_WINDOW_MS);
      trail.push({ t: now, v: bar });
      const lowest = Math.min(...trail.map((p) => p.v));
      if (bar - lowest >= cfg.storage.refillBar) {
        refilled(`CO2 refilled: ${lowest.toFixed(1)} -> ${bar.toFixed(1)} bar`);
        barTrail.set(process.id, [{ t: now, v: bar }]);
      } else {
        barTrail.set(process.id, trail);
      }
    }
    // days left: the pressure's fall over the last `trendDays` days since
    // the refill; right after a refill - the rate before it
    const sinceRefill = st.daily.filter((d) => d.bar !== null && (st.refillDate === null || d.date > st.refillDate));
    const trend = sinceRefill.slice(-(cfg.storage.trendDays + 1));
    let daysLeft: number | null = null;
    if (trend.length >= 2) {
      const perDay = ((trend[0].bar as number) - (trend[trend.length - 1].bar as number)) / (trend.length - 1);
      if (perDay > 0.001) st.ratePerDay = perDay;
    }
    if (!liquid && bar !== null && st.ratePerDay !== null && st.ratePerDay > 0.001) daysLeft = Math.max(0, Math.floor((bar - eq.co2MinBar) / st.ratePerDay));
    // liquid: the average CO2 of the last full days' bubbles
    if (liquid) {
      const full = st.daily.filter((d) => d.date !== today).slice(-cfg.storage.trendDays);
      const kgPerDay = full.length > 0 ? (full.reduce((sum, d) => sum + d.bubbles, 0) / full.length) * (eq.co2BubbleMg / 1e6) : 0;
      daysLeft = kgPerDay > 0 ? Math.max(0, Math.floor(leftKg / kgPerDay)) : null;
    }

    // what is raised (and shown on LEDs) - after its hold time (createMessageDebouncer)
    // levels from Service -> Settings -> Messages (null - not raised)
    const aquarium = withControlDefaults(control);
    const signaling = aquarium.signaling;
    // a maintenance period: only the critical messages
    const muted = inMaintenance(aquarium.maintenance, now);
    const shownErrors = debounce(process.id, "error", withLevels("aquarium-co2-control", "error", muted ? duringMaintenance("aquarium-co2-control", errors) : errors, signaling.levels), now, aquariumHoldMs);
    const shownWarnings = debounce(process.id, "warning", withLevels("aquarium-co2-control", "warning", muted ? duringMaintenance("aquarium-co2-control", warnings) : warnings, signaling.levels), now, aquariumHoldMs);
    const worst = shownErrors.length > 0 ? "error" : shownWarnings.length > 0 ? "warning" : "ok";
    await driveNodeSignaling(ctx, process.id, process.config, node, worst, leds, signaling.quietHours);
    await apiClient.setMetrics(process.id, {
      mode: cfg.mode,
      effectiveMode: mode,
      window: period
        ? { on: hhmm(period.on - cfg.window.startBeforeLightMin), off: hhmm(period.off - cfg.window.stopBeforeLightEndMin), fromLight: true }
        : { schedule: cfg.window.schedule, fromLight: false },
      windowOpen,
      valveOpen: open,
      reason,
      // the safety rules over this module's sensors (safety.ts)
      safety,
      ph,
      target: target ? { open: round(target.open), close: round(target.close) } : null,
      baseline: st.baseline,
      kh: cfg.mode === "co2" ? kh : null,
      bubblesPerMin: bpm === null ? null : Math.round(bpm),
      bubblesToday: st.daily.find((d) => d.date === today)?.bubbles ?? 0,
      bubbleCount: count,
      storageBar: bar,
      storagePercent: storagePercent === null ? null : round(storagePercent, 1),
      storageType: eq.co2StorageType,
      // liquid: the CO2 left by the bubbles counted, kg
      storageKgLeft: liquid ? round(leftKg, 3) : null,
      daysLeft,
      // the last refill (the pressure jumped up), ms
      refillAt: st.refillAt,
      daily: st.daily.slice(-14),
    } as any);
    await apiClient.setCritical(process.id, shownErrors.length > 0);
    await apiClient.setWarning(process.id, shownWarnings.length > 0);
    await apiClient.syncMessages(process.id, "error", aboutService("co2", shownErrors));
    await apiClient.syncMessages(process.id, "warning", aboutService("co2", shownWarnings));
    // the routine reports (doses, refills, calibrations done...) - events
    // for the log only, not active messages: the process's row keeps to
    // what needs attention (AGENTS_TO_DO.md 2026-10-15)
    if (messages.length > 0) await apiClient.logEvents(process.id, aboutService("co2", messages));

    if (now - entry.savedAt >= SAVE_INTERVAL_MS || messages.length > 0) {
      entry.savedAt = now;
      await apiClient
        .request(`/aquarium-processes/${process.id}/state`, { method: "PUT", body: JSON.stringify({ state: st, t: now }) })
        .catch((err: Error) => logger.warn({ processId: process.id, err }, "failed to save co2 state"));
    }
  }, { intervalMs: 2000 }); // every 2 s - the valve lease renews every third of its 60 s; the bubbles over a minute (AGENTS_TO_DO.md 2026-10-16)
}

const round = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
