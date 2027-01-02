/**
 * "aquarium-nutrient-dosing" process kind (AGENTS_TO_DO.md 2026-10-09) -
 * one per Nutrient Dosing node (`node_id`), attached to its aquarium by
 * `nodes.parent_id`. Settings: dosingConfig.ts.
 *
 * Daily dose: once a day per channel at the dose time (schedule, or N min
 * before the light comes on). Channels go one after another; each dose is
 * ONE command to the node - a timed-output window of dailyMl / rate ms -
 * so a lost orchestrator can never overdose. Skipped on low water level
 * when the base module says so (`lowLevel.dosing`); a missed time is
 * caught up within `timing.catchUpMin`, else skipped with a warning.
 *
 * A channel in the "freshWater" mode (a water conditioner) is dosed by the
 * liters of the fresh-water meter instead, after each water change
 * (conditioner.ts); stopped midway, the rest stays owed.
 *
 * While a pump runs its current must stay in `current.minMa..maxMa`
 * (low = dry run / no pump, high = jammed / blocked hose).
 *
 * Level sensors give raw counts; a per-bottle table (raw -> ml) from the
 * level calibration turns them into milliliters. Daily check (Q5): the
 * level drop since the last refill vs. what was dispensed - beyond
 * `check.warnPercent` a warning, beyond `check.errorPercent` an error.
 * A refill (level jumps up) restarts the comparison.
 *
 * Calibrations (batch - any subset of channels at once), driven by
 * `config.actionRequest`:
 * - level: levelCalStart {channels, portionMl} (bottles empty -> point 0),
 *   levelCalStep (one more portion poured -> next point), levelCalFinish,
 *   levelCalCancel;
 * - pump: pumpCalStart {channels} (bottles full) -> pulses of
 *   `pulseSeconds` with `pauseSeconds` pauses until the level sensor
 *   shows the bottle empty (no level change over two pulses, or ~0 ml);
 *   rate = bottle volume / total pulse time. pumpCalCancel.
 * The process never checks that a person did the physical step - the UI
 * says what to do (and for a simulated node also does it in the model).
 */

import { duringMaintenance, inMaintenance, withLevels } from "./messages.ts";
import { withControlDefaults } from "./controlConfig.ts";
import { dueOccurrence, gateOf, hhmm, localDate, withServiceDefaults } from "./services.ts";
import { cachedFleet, createLightPeriodCache, createTopologyCache, driveNodeSignaling, readValues, aquariumHoldMs, createMessageDebouncer, aboutService, takeCommands } from "./context.ts";
import { DEFAULT_EQUIPMENT, bottleCapacityMl } from "./model.ts";
import { countWater, followMotion, MIN_WINDOW_MS, type WaterLedger, type WaterMotion } from "./conditioner.ts";
import { CHANNELS, mlForRaw, withDosingDefaults } from "./dosingConfig.ts";
import { evaluateSafety, ruleName, safetyOf } from "./safety.ts";
import { wem } from "./wem.ts";

const SAVE_INTERVAL_MS = 30_000;
const CURRENT_SETTLE_MS = 2_000;
const HISTORY_DAYS = 60;
// raw level change below this between two pulses = the bottle is empty
// (above the sensor's noise; one 30 s pulse moves it by ~50)
const STILL_RAW = 15;

type Msg = { code: string; level: number; text: string; subject?: string };

interface DosingState {
  levelTables: ({ raw: number; ml: number }[] | null)[];
  pumpRates: ({ mlPerSec: number; at: number } | null)[];
  lastDoseDate: string | null;
  running: { channel: number; startedAt: number; windowMs: number; ml: number } | null;
  queue: number[];
  nextAt: number;
  // per channel since the last refill: measured ml at refill, ml dispensed since
  sinceRefill: ({ startMl: number; dispensedMl: number; warned: boolean; errorDate: string | null } | null)[];
  daily: { date: string; ml: number[] }[];
  // pending - steps asked for but not recorded yet (a point waits for the level to rise and settle),
  // lastRaw - the previous tick's reading, since - when the oldest pending step was asked, finish - asked
  levelCal: {
    channels: number[];
    portionMl: number;
    points: { raw: number; ml: number }[][];
    steps?: number[]; // the steps taken per channel, recorded or not (0 - the empty bottle still ahead)
    pending?: number[];
    lastRaw?: (number | null)[];
    since?: (number | null)[];
    finish?: boolean;
    asked?: number; // the steps taken so far (a caller waits for its step: asked grown, nothing pending)
  } | null;
  pumpCal: {
    channels: number[];
    phase: "pulse" | "pause";
    phaseStartedAt: number;
    pulseCount: number;
    pumpSeconds: number[];
    lastRaw: (number | null)[];
    still: number[];
    done: boolean[];
    // this run's pulse / pause, s (set in the wizard; the config's before)
    pulseSeconds: number;
    pauseSeconds: number;
  } | null;
  lastWindow: number[];
  // the last daily check's failure per channel (null = fine / not checked)
  checks: ({ at: number; error: string | null; i18n?: ReturnType<typeof wem>["i18n"] } | null)[];
  water: (WaterLedger | null)[]; // the "freshWater" channels' liters counted and ml owed
  totalMl: number[]; // dosed since the start, per channel (statistics)
  lastActionId: number | null;
}

const freshState = (): DosingState => ({
  levelTables: Array(CHANNELS).fill(null),
  pumpRates: Array(CHANNELS).fill(null),
  lastDoseDate: null,
  running: null,
  queue: [],
  nextAt: 0,
  sinceRefill: Array(CHANNELS).fill(null),
  daily: [],
  levelCal: null,
  pumpCal: null,
  lastWindow: Array(CHANNELS).fill(0),
  checks: Array(CHANNELS).fill(null),
  water: Array(CHANNELS).fill(null),
  totalMl: Array(CHANNELS).fill(0),
  lastActionId: null,
});

const cfg0 = (process: any) => withDosingDefaults(process.config ?? {});

const toMinute = (hhmm: string) => Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5));

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin
export function registerAquariumNutrientDosing(register: any, ctx: any): void {
  const { apiClient, logger } = ctx;
  const topologies = createTopologyCache(apiClient);
  const debounce = createMessageDebouncer();
  const lightPeriod = createLightPeriodCache(apiClient);
  const entries = new Map<number, { state: DosingState; savedAt: number }>();
  const leds = new Map<number, boolean>();
  const waterMotion = new Map<number, WaterMotion>(); // the fresh-water meter's movement, per process

  register("aquarium-nutrient-dosing", async (process: any) => {
    if (process.node_id == null) return;
    const now = Date.now();
    const { nodes } = await cachedFleet(apiClient);
    const self = nodes.find((n: any) => n.id === process.node_id);
    if (!self?.parent_id) {
      await apiClient.setWarning(process.id, true);
      await apiClient.syncMessages(process.id, "warning", [
        { code: "not_attached", level: 1, ...wem("Nutrient Dosing is not attached to an aquarium (Node settings -> Attached to)") },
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
        state.checks ??= Array(CHANNELS).fill(null);
      } catch {
        // never saved
      }
      entry = { state, savedAt: now };
      entries.set(process.id, entry);
      // A level table whose readings don't rise with the volume is no calibration (2026-11-13: points
      // recorded before the sensor followed the portion) - dropped, so the channel asks to be calibrated
      for (let c = 0; c < CHANNELS; c++) {
        if (!levelTableValid(state.levelTables[c])) {
          if (!state.levelTables[c]) continue;
          state.levelTables[c] = null;
          state.sinceRefill[c] = null;
          state.checks[c] = null;
          await apiClient.syncMessages(process.id, "message", [
            { code: `level_table_invalid_${c + 1}_${now}`, level: 1, subject: "nutrition", ...wem("{{name}}: its level calibration has steps the sensor didn't follow - calibrate the bottle levels again", { name: cfg0(process).channels[c]?.name ?? `Channel ${c + 1}` }) },
          ], "never");
        }
      }
      // Safe state after a restart (2026-10-14): a dose that was running
      // ended with its timed window (the node closes it by itself) - it is
      // counted as given, the rest of the day's queue is dropped (a later
      // catch-up would double it); the pumps' windows are reset below.
      if (state.running) {
        const r = state.running;
        state.totalMl[r.channel] = (state.totalMl[r.channel] ?? 0) + r.ml;
        state.running = null;
        state.queue = [];
        await apiClient.syncMessages(process.id, "message", [
          { code: `dose_interrupted_${now}`, level: 1, subject: "nutrition", text: `${cfg0(process).channels[r.channel]?.name ?? `Channel ${r.channel + 1}`}: a dose was running at a restart - counted as given, the rest of today's doses dropped` },
        ], "never");
      }
      // A pump calibration can't survive a restart: the pulse running at
      // that moment is lost but already counted - its rate would be wrong.
      if (state.pumpCal) {
        state.pumpCal = null;
        await apiClient.syncMessages(process.id, "message", [
          { code: `pump_cal_interrupted_${now}`, level: 1, subject: "nutrition", ...wem("Pump calibration interrupted by a restart - refill the bottles and start it again") },
        ], "never");
      }
    }
    const st = entry.state;
    const cfg: any = withDosingDefaults(process.config ?? {});
    const control = topology.controlProcess?.config ?? {};
    const eq = { ...DEFAULT_EQUIPMENT, ...(control.equipment ?? {}) };
    const errors: Msg[] = [];
    const warnings: Msg[] = [];
    const messages: Msg[] = [];
    const notices: Msg[] = [];
    const today = localDate(now);
    const channelName = (i: number) => cfg.channels[i]?.name || `Channel ${i + 1}`;

    const device = (role: string) => node?.devices.get(role)?.id;
    const idx = [...Array(CHANNELS).keys()];
    // every reading of this tick in ONE batch read
    const levelLowId = topology.byType.get("aquarium-control")?.devices.get("level-low")?.id;
    const flowId = topology.byType.get("aquarium-control")?.devices.get("circulation-flow")?.id;
    const meterId = topology.byType.get("aquarium-control")?.devices.get("fresh-water-counter")?.id;
    const values = await readValues(apiClient, [
      ...idx.map((i) => device(`bottle-${i + 1}-level`)),
      ...idx.map((i) => device(`pump-${i + 1}-current`)),
      levelLowId,
      flowId,
      meterId,
    ]);
    const num = (id: number | undefined): number | null => {
      const n = Number(id === undefined ? undefined : values.get(id));
      return id !== undefined && values.has(id) && Number.isFinite(n) ? n : null;
    };
    const raws = idx.map((i) => num(device(`bottle-${i + 1}-level`)));
    const currents = idx.map((i) => num(device(`pump-${i + 1}-current`)));
    const levelLowRaw = levelLowId === undefined ? undefined : values.get(levelLowId);
    const flow = num(flowId);
    const meter = num(meterId);
    const byWater = (i: number) => cfg.channels[i].enabled && cfg.channels[i].mode === "freshWater" && cfg.channels[i].mlPer100L > 0;
    // the safety rules (safety.ts - one evaluator) over the sensors read
    // here; the control config merged with its defaults, like the base
    // process reads it
    const safety = evaluateSafety(
      {
        "level-low": levelLowId === undefined ? undefined : typeof levelLowRaw === "boolean" ? levelLowRaw : null,
        "circulation-flow": flowId === undefined ? undefined : flow,
      },
      { control: withControlDefaults(control) },
    );
    const safetyStop = safetyOf(safety, "nutrition").stop[0] ?? null;
    // the plant nutrition service (services.ts): switched on, no ancestor
    // off, its parents working - the filtration by the flow
    const noFlowLph = withControlDefaults(control).safety.noFlowLph;
    const gate = gateOf(withServiceDefaults(control.services, topology.lightProcess?.config), "nutrition", (p) =>
      p === "filtration" ? (flow !== null ? flow >= noFlowLph : undefined) : undefined,
    );
    const ml = idx.map((i) => (raws[i] === null ? null : mlForRaw(st.levelTables[i] ?? undefined, raws[i] as number)));

    // one command per dose: a timed-output window (value change starts it)
    const startWindow = async (i: number, windowMs: number) => {
      const id = device(`pump-${i + 1}`);
      if (id === undefined) return false;
      const v = st.lastWindow[i] === windowMs ? windowMs + 1 : windowMs;
      await apiClient.setDeviceAuto(id, v);
      st.lastWindow[i] = v;
      return true;
    };
    const stopWindow = async (i: number) => {
      const id = device(`pump-${i + 1}`);
      if (id === undefined) return;
      await apiClient.setDeviceAuto(id, 0);
      st.lastWindow[i] = 0;
    };

    await takeCommands(apiClient, process, (request) => applyAction(st, cfg, request, raws, now, messages));

    // --- refill detection (the level jumps up) restarts the ledger
    for (const i of idx) {
      const m = ml[i];
      if (m === null) continue;
      if (st.pumpCal || st.levelCal) {
        st.sinceRefill[i] = null; // calibrations move liquid outside the dose ledger
        st.checks[i] = null;
        continue;
      }
      const since = st.sinceRefill[i];
      if (!since || m > since.startMl - since.dispensedMl + bottleCapacityMl(eq, i) * 0.1) {
        st.sinceRefill[i] = { startMl: m, dispensedMl: 0, warned: false, errorDate: null };
        st.checks[i] = null;
      }
    }
    // a failed daily check stays active until the next check or a refill
    for (const i of idx) {
      const c = st.checks[i];
      if (c?.error) errors.push({ code: `check_${i + 1}`, level: 1, text: c.error, ...(c.i18n ? { i18n: c.i18n } : {}) });
    }

    // --- the fresh water's conditioner: the liters that came in -> ml owed
    if (meter !== null && meter >= 0) waterMotion.set(process.id, followMotion(waterMotion.get(process.id), meter, now));
    const motion = waterMotion.get(process.id);
    for (const i of idx) {
      // not in this mode, switched off or not able to dose yet - counted from when it can
      if (!byWater(i) || !st.pumpRates[i] || gate.why === "off") {
        if (st.water[i]) st.queue = st.queue.filter((c) => c !== i); // its turn was for the water - not a daily dose now
        st.water[i] = null;
        continue;
      }
      if (meter === null || meter < 0 || !motion) {
        warnings.push({ code: `conditioner_no_meter_${i + 1}`, level: 1, ...wem("{{channel}}: the fresh-water meter doesn't answer - not dosed", { channel: channelName(i) }) });
        continue;
      }
      st.water[i] = countWater(st.water[i], motion, cfg.channels[i].mlPer100L, eq.volumeL, now);
    }

    // --- calibrations take the pumps over
    if (st.pumpCal) {
      await runPumpCalibration(st, cfg, eq, raws, now, startWindow, stopWindow, messages);
    } else if (st.levelCal) {
      // the steps come from the UI (or a service visit); each is recorded when the sensor follows it
      stepLevelCalibration(st, raws, now, channelName, messages);
    } else {
      // --- the daily dose
      const period = await lightPeriod(topology);
      const auto = cfg.timing.mode === "beforeLight";
      if (auto && !period) warnings.push({ code: "no_light", level: 1, ...wem("Auto dosing needs an attached light - using the schedule time") });
      const doseMinute = auto && period ? (period.on - cfg.timing.beforeLightMin + 1440) % 1440 : toMinute(cfg.timing.time);
      // the day's dose: due for the catch-up window, once per its date
      // (services.ts dueOccurrence - a dose time the DST switch skipped is
      // given shifted, a repeated one not twice; one at 23:30 caught up past
      // midnight counts for its own day)
      const occurrence =
        !st.running && st.queue.length === 0 ? dueOccurrence(hhmm(doseMinute), now, cfg.timing.catchUpMin, (date) => st.lastDoseDate === date) : null;
      const due = occurrence !== null;
      const late = occurrence?.lateMin ?? 0;
      const doseDate = occurrence?.date ?? today;
      if (due && !gate.allowed && gate.why === "parent") {
        // waits for its parent within the catch-up window, then skips
        if (late + 1 >= cfg.timing.catchUpMin) {
          st.lastDoseDate = doseDate;
          warnings.push({ code: "skipped_parent", level: 1, ...wem("Today's dosing skipped - {{reason}}", { reason: gate.reason }) });
        } else {
          warnings.push({ code: "waiting_parent", level: 1, ...wem("Dosing waits - {{reason}}", { reason: gate.reason }) });
        }
      } else if (due && !gate.allowed) {
        // switched off (or a parent switched off): no dose today
        st.lastDoseDate = doseDate;
      } else if (due) {
        st.lastDoseDate = doseDate;
        dailyCheck(st, cfg, ml, channelName, now, notices);
        if (safetyStop) {
          warnings.push({ code: "skipped_low_level", level: 1, ...wem("Today's dosing skipped - {{v}}", { v: ruleName(safetyStop).toLowerCase() }) });
        } else {
          st.queue = idx.filter((i) => cfg.channels[i].enabled && cfg.channels[i].mode !== "freshWater" && cfg.channels[i].dailyMl > 0);
          st.nextAt = now;
        }
      }
      if (gate.allowed && !safetyStop) {
        for (const i of idx) {
          const owed = st.water[i]?.owedMl ?? 0;
          const rate = st.pumpRates[i]?.mlPerSec ?? 0;
          if (rate > 0 && (owed / rate) * 1000 >= MIN_WINDOW_MS && !st.queue.includes(i) && st.running?.channel !== i) st.queue.push(i);
        }
      }
      if (st.running) {
        const r = st.running;
        const elapsed = now - r.startedAt;
        const current = currents[r.channel];
        if (elapsed > CURRENT_SETTLE_MS && elapsed < r.windowMs && current !== null) {
          if (current < cfg.current.minMa) errors.push({ code: `current_low_${r.channel + 1}`, level: 1, ...wem("{{channel}} pump: {{current}} mA - dry run or no pump", { channel: channelName(r.channel), current }) });
          else if (current > cfg.current.maxMa) errors.push({ code: `current_high_${r.channel + 1}`, level: 1, ...wem("{{channel}} pump: {{current}} mA - jammed or blocked hose", { channel: channelName(r.channel), current }) });
        }
        if (!gate.allowed) {
          await stopWindow(r.channel);
          keepOwed(st, r, now);
          warnings.push({ code: "stopped_parent", level: 1, ...wem("{{channel}} dose stopped - {{reason}}", { channel: channelName(r.channel), reason: gate.reason }) });
          st.queue = [];
          st.running = null;
        } else if (safetyStop) {
          await stopWindow(r.channel);
          keepOwed(st, r, now);
          errors.push({ code: "stopped_low_level", level: 1, ...wem("{{channel}} dose stopped - {{v}}", { channel: channelName(r.channel), v: ruleName(safetyStop).toLowerCase() }) });
          st.queue = [];
          st.running = null;
        } else if (elapsed >= r.windowMs) {
          const since = st.sinceRefill[r.channel];
          if (since) since.dispensedMl += r.ml;
          addDaily(st, today, r.channel, r.ml);
          st.totalMl[r.channel] = (st.totalMl[r.channel] ?? 0) + r.ml;
          messages.push({ code: st.water[r.channel] ? `dose_${r.channel + 1}_${now}` : `dose_${r.channel + 1}_${today}`, level: 1, ...wem("{{channel}}: {{ml}} ml dosed", { channel: channelName(r.channel), ml: r.ml.toFixed(1) }) });
          st.running = null;
          st.nextAt = now + cfg.pauseSeconds * 1000;
        }
      } else if (st.queue.length > 0 && now >= st.nextAt) {
        const i = st.queue.shift() as number;
        const rate = st.pumpRates[i]?.mlPerSec;
        if (!rate) {
          errors.push({ code: `uncalibrated_${i + 1}`, level: 1, ...wem("{{i}}: pump not calibrated - not dosed", { i: channelName(i) }) });
        } else {
          const ledger = st.water[i];
          const doseMl = ledger ? ledger.owedMl : cfg.channels[i].dailyMl;
          const windowMs = Math.round((doseMl / rate) * 1000);
          if (windowMs > 0 && (await startWindow(i, windowMs))) {
            st.running = { channel: i, startedAt: now, windowMs, ml: doseMl };
            if (ledger) {
              ledger.owedMl = 0;
              entry.savedAt = 0; // saved at once - a restart must not owe the same liters again
            }
          }
        }
      }
    }

    // --- reserve and setup warnings; the calibrations missing - one warning
    // of each kind for all their channels (a new dosing module has them all
    // missing - five lines each said nothing more)
    const enabled = idx.filter((i) => cfg.channels[i].enabled);
    const levelMissing = enabled.filter((i) => !st.levelTables[i]).map(channelName);
    const pumpMissing = enabled.filter((i) => !st.pumpRates[i]).map(channelName);
    if (levelMissing.length > 0)
      warnings.push({ code: "level_uncal_", level: 1, ...wem("Bottle level sensors not calibrated: {{levelMissing}} - calibrate, then fill the bottles", { levelMissing: levelMissing.join(", ") }) });
    if (pumpMissing.length > 0) warnings.push({ code: "pump_uncal_", level: 1, ...wem("Pumps not calibrated: {{pumpMissing}}", { pumpMissing: pumpMissing.join(", ") }) });
    for (const i of idx) {
      if (!cfg.channels[i].enabled) continue;
      const m = ml[i];
      if (m !== null && m < (bottleCapacityMl(eq, i) * cfg.reserve.errorPercent) / 100) {
        errors.push({ code: `reserve_${i + 1}`, level: 1, ...wem("{{i}}: {{m}} ml left - the bottle is almost empty", { i: channelName(i), m: m.toFixed(0) }) });
      } else if (m !== null && m < (bottleCapacityMl(eq, i) * cfg.reserve.warnPercent) / 100) {
        warnings.push({ code: `reserve_${i + 1}`, level: 1, ...wem("{{i}}: {{m}} ml left - refill the bottle", { i: channelName(i), m: m.toFixed(0) }) });
      }
    }

    // what is raised (and shown on LEDs) - after its hold time (createMessageDebouncer)
    // levels from Service -> Settings -> Messages (null - not raised)
    const aquarium = withControlDefaults(control);
    const signaling = aquarium.signaling;
    // a maintenance period: only the critical messages
    const muted = inMaintenance(aquarium.maintenance, now);
    const shownErrors = debounce(process.id, "error", withLevels("aquarium-nutrient-dosing", "error", muted ? duringMaintenance("aquarium-nutrient-dosing", errors) : errors, signaling.levels), now, aquariumHoldMs);
    const shownWarnings = debounce(process.id, "warning", withLevels("aquarium-nutrient-dosing", "warning", muted ? duringMaintenance("aquarium-nutrient-dosing", warnings) : warnings, signaling.levels), now, aquariumHoldMs);
    const worst = shownErrors.length > 0 ? "error" : shownWarnings.length > 0 ? "warning" : "ok";
    await driveNodeSignaling(ctx, process.id, process.config, node, worst, leds, signaling.quietHours);
    // a conditioner's use a day - by the daily water change set (what is filled by hand is not known ahead)
    const waterDailyMl = (i: number) =>
      Math.round(((eq.volumeL * aquarium.waterChange.dailyPercent) / 100) * cfg.channels[i].mlPer100L) / 100;
    await apiClient.setMetrics(process.id, {
      // the safety rules over this module's sensors (safety.ts)
      safety,
      channels: idx.map((i) => ({
        name: channelName(i),
        enabled: cfg.channels[i].enabled,
        mode: cfg.channels[i].mode,
        dailyMl: cfg.channels[i].mode === "freshWater" ? waterDailyMl(i) : cfg.channels[i].dailyMl,
        owedMl: st.water[i] ? Math.round(st.water[i]!.owedMl * 100) / 100 : null,
        raw: raws[i],
        ml: ml[i] === null ? null : Math.round(ml[i] as number),
        percent: ml[i] === null ? null : Math.round(((ml[i] as number) / bottleCapacityMl(eq, i)) * 100),
        daysLeft: daysLeft(ml[i], cfg.channels[i].mode === "freshWater" ? waterDailyMl(i) : cfg.channels[i].dailyMl),
        mlPerSec: st.pumpRates[i]?.mlPerSec ?? null,
        pumpCalibratedAt: st.pumpRates[i]?.at ?? null,
        levelCalibrated: Boolean(st.levelTables[i]),
        current: currents[i],
        sinceRefill: st.sinceRefill[i],
      })),
      running: st.running ? { channel: st.running.channel, ml: st.running.ml } : null,
      queue: st.queue,
      lastDoseDate: st.lastDoseDate,
      levelCal: st.levelCal ? { channels: st.levelCal.channels, portionMl: st.levelCal.portionMl, points: st.levelCal.points.map((p) => p.length), pending: st.levelCal.pending ?? null, asked: st.levelCal.asked ?? 0 } : null,
      pumpCal: st.pumpCal
        ? { channels: st.pumpCal.channels, done: st.pumpCal.done, pulseCount: st.pumpCal.pulseCount, pumpSeconds: st.pumpCal.pumpSeconds.map(Math.round) }
        : null,
      daily: st.daily.slice(-14),
      totalMl: st.totalMl,
    } as any);
    await apiClient.setCritical(process.id, shownErrors.length > 0);
    await apiClient.setWarning(process.id, shownWarnings.length > 0);
    await apiClient.syncMessages(process.id, "error", aboutService("nutrition", shownErrors));
    await apiClient.syncMessages(process.id, "warning", aboutService("nutrition", shownWarnings));
    // the routine reports (doses, refills, calibrations done...) - events
    // for the log only, not active messages: the process's row keeps to
    // what needs attention (AGENTS_TO_DO.md 2026-10-15)
    if (messages.length > 0) await apiClient.logEvents(process.id, aboutService("nutrition", messages));
    // a pump's dosing drifting from the level drop - a notice to read and
    // dismiss (it asks for a recalibration), not a routine report
    if (notices.length > 0) await apiClient.syncMessages(process.id, "message", aboutService("nutrition", notices), "never");

    if (now - entry.savedAt >= SAVE_INTERVAL_MS || messages.length > 0) {
      entry.savedAt = now;
      await apiClient
        .request(`/aquarium-processes/${process.id}/state`, { method: "PUT", body: JSON.stringify({ state: st, t: now }) })
        .catch((err: Error) => logger.warn({ processId: process.id, err }, "failed to save dosing state"));
    }
  }, { intervalMs: 5000 }); // every 5 s - a dose runs as a timed window on the node itself (AGENTS_TO_DO.md 2026-10-16)

  function applyAction(st: DosingState, cfg: any, request: any, raws: (number | null)[], now: number, messages: Msg[]) {
    if (!request || request.id === undefined || request.id === st.lastActionId) return;
    st.lastActionId = request.id;
    const channels: number[] = (request.channels ?? []).filter((c: number) => c >= 0 && c < CHANNELS);
    switch (request.action) {
      case "levelCalStart": {
        const portionMl = Number(request.portionMl) || cfg.levelCalibration.portionMl;
        // point 0 (the empty bottles) is a pending step too - recorded once two readings agree
        st.levelCal = { channels, portionMl, points: channels.map(() => []), steps: channels.map(() => 0), pending: channels.map(() => 1), lastRaw: channels.map(() => null), since: channels.map(() => now) };
        break;
      }
      case "levelCalStep":
        // recorded when the level has risen and settled (stepLevelCalibration, each tick)
        if (st.levelCal) {
          const cal = st.levelCal;
          cal.pending ??= cal.channels.map(() => 0);
          cal.since ??= cal.channels.map(() => null);
          cal.channels.forEach((_c, k) => {
            cal.pending![k] += 1;
            cal.since![k] ??= now;
          });
          cal.asked = (cal.asked ?? 0) + 1;
        }
        break;
      case "levelCalFinish":
        // saved once every asked step is recorded
        if (st.levelCal) st.levelCal.finish = true;
        break;
      case "levelCalCancel":
        st.levelCal = null;
        break;
      case "pumpCalStart":
        st.queue = [];
        st.pumpCal = {
          channels,
          phase: "pause",
          phaseStartedAt: 0,
          pulseCount: 0,
          pumpSeconds: channels.map(() => 0),
          lastRaw: channels.map((c) => raws[c]),
          still: channels.map(() => 0),
          done: channels.map(() => false),
          pulseSeconds: Number(request.pulseSeconds) > 0 ? Number(request.pulseSeconds) : cfg.pumpCalibration.pulseSeconds,
          pauseSeconds: Number(request.pauseSeconds) >= 0 && request.pauseSeconds != null ? Number(request.pauseSeconds) : cfg.pumpCalibration.pauseSeconds,
        };
        break;
      case "pumpCalCancel":
        st.pumpCal = null;
        break;
    }
  }

  async function runPumpCalibration(
    st: DosingState,
    cfg: any,
    eq: { bottleMl: number },
    raws: (number | null)[],
    now: number,
    startWindow: (i: number, ms: number) => Promise<boolean>,
    stopWindow: (i: number) => Promise<void>,
    messages: Msg[],
  ) {
    const cal = st.pumpCal!;
    const pulseMs = (cal.pulseSeconds ?? cfg.pumpCalibration.pulseSeconds) * 1000;
    const pauseMs = (cal.pauseSeconds ?? cfg.pumpCalibration.pauseSeconds) * 1000;
    if (cal.phase === "pulse" && now - cal.phaseStartedAt >= pulseMs) {
      cal.phase = "pause";
      cal.phaseStartedAt = now;
    } else if (cal.phase === "pause" && now - cal.phaseStartedAt >= pauseMs) {
      // end of a pause: judge the last pulse by the level, then pulse again
      cal.channels.forEach((c, k) => {
        if (cal.done[k] || cal.pulseCount === 0) return;
        const raw = raws[c];
        const table = st.levelTables[c] ?? undefined;
        const mlNow = raw === null ? null : mlForRaw(table, raw);
        const moved = raw !== null && cal.lastRaw[k] !== null ? Math.abs((cal.lastRaw[k] as number) - raw) : Infinity;
        cal.still[k] = moved <= STILL_RAW ? cal.still[k] + 1 : 0;
        cal.lastRaw[k] = raw;
        const empty = (mlNow !== null && mlNow <= bottleCapacityMl(eq, c) * 0.01) || cal.still[k] >= 2;
        if (empty) {
          cal.done[k] = true;
          // pulses that moved nothing (bottle already empty) don't count
          const effectiveS = cal.pumpSeconds[k] - cal.still[k] * (cal.pulseSeconds ?? cfg.pumpCalibration.pulseSeconds);
          if (effectiveS > 0) {
            st.pumpRates[c] = { mlPerSec: bottleCapacityMl(eq, c) / effectiveS, at: now };
            messages.push({
              code: `pump_cal_${c + 1}_${now}`,
              level: 1,
              ...wem("Pump {{v}} calibrated: {{v2}} ml/s ({{effectiveS}} s of pumping)", { v: c + 1, v2: (bottleCapacityMl(eq, c) / effectiveS).toFixed(3), effectiveS }),
            });
          }
        }
      });
      if (cal.done.every(Boolean)) {
        st.pumpCal = null;
        return;
      }
      cal.phase = "pulse";
      cal.phaseStartedAt = now;
      cal.pulseCount += 1;
      for (const [k, c] of cal.channels.entries()) {
        if (cal.done[k]) {
          await stopWindow(c);
          continue;
        }
        await startWindow(c, pulseMs);
        cal.pumpSeconds[k] += cal.pulseSeconds ?? cfg.pumpCalibration.pulseSeconds;
      }
    }
  }
}

const daysLeft = (ml: number | null, dailyMl: number) => (ml !== null && dailyMl > 0 ? Math.floor(ml / dailyMl) : null);

// A conditioner's dose stopped midway: what the pump didn't give is owed again.
function keepOwed(st: DosingState, r: { channel: number; startedAt: number; windowMs: number; ml: number }, now: number) {
  const ledger = st.water[r.channel];
  if (ledger) ledger.owedMl += r.ml * Math.max(0, 1 - (now - r.startedAt) / r.windowMs);
}

// A level table is valid when each next point reads higher than the one before (a reading that didn't
// rise was taken before the sensor followed the portion poured).
function levelTableValid(table: { raw: number; ml: number }[] | null | undefined): boolean {
  if (!table || table.length < 2) return false;
  const t = [...table].sort((a, b) => a.ml - b.ml);
  return t.every((p, i) => i === 0 || p.raw > t[i - 1].raw);
}

// A level calibration's pending steps: a point is recorded once its channel's reading has risen above
// the last point by more than the sensor's noise and has settled (two readings in a row agree, or the step
// is LEVEL_STEP_SETTLE_MS old); a step whose level
// hasn't risen in LEVEL_STEP_TIMEOUT_MS gets no point, with a message (a portion under the sensor's step, a
// full bottle - a flat point would break the table). Its portion is still in the bottle, so it counts in the
// next points' volume. A finish asked is done once nothing is pending.
const LEVEL_STEP_TIMEOUT_MS = 120_000;
const LEVEL_STEP_SETTLE_MS = 10_000;
function stepLevelCalibration(st: DosingState, raws: (number | null)[], now: number, channelName: (i: number) => string, messages: Msg[]) {
  const cal = st.levelCal!;
  cal.steps ??= cal.points.map((p) => p.length); // a calibration begun before the steps were counted
  cal.pending ??= cal.channels.map(() => 0);
  cal.lastRaw ??= cal.channels.map(() => null);
  cal.since ??= cal.channels.map(() => null);
  cal.channels.forEach((c, k) => {
    const raw = raws[c];
    const prev = cal.lastRaw![k];
    cal.lastRaw![k] = raw;
    if (cal.pending![k] <= 0 || raw === null) return;
    const last = cal.points[k][cal.points[k].length - 1];
    const risen = !last || raw > last.raw + STILL_RAW;
    // two readings in a row agree - or the step was asked LEVEL_STEP_SETTLE_MS ago (the portion is poured
    // before the step; on a busy server the ticks are far apart)
    const settled = (prev !== null && Math.abs(raw - prev) <= STILL_RAW) || now - (cal.since![k] ?? now) >= LEVEL_STEP_SETTLE_MS;
    const late = now - (cal.since![k] ?? now) >= LEVEL_STEP_TIMEOUT_MS;
    if ((risen && settled) || late) {
      if (risen) cal.points[k].push({ raw, ml: cal.steps![k] * cal.portionMl });
      else messages.push({ code: `level_step_flat_${c + 1}_${now}`, level: 1, ...wem("{{name}}: the level didn't rise after a portion - no point stored, the portion is counted; not poured - start the calibration again", { name: channelName(c) }) });
      cal.steps![k] += 1;
      cal.pending![k] -= 1;
      cal.since![k] = cal.pending![k] > 0 ? now : null;
    }
  });
  if (cal.finish && cal.pending.every((n) => n <= 0)) {
    cal.channels.forEach((c, k) => {
      if (cal.points[k].length >= 2) st.levelTables[c] = cal.points[k];
    });
    messages.push({ code: `level_cal_${now}`, level: 1, ...wem("Bottle level calibration saved: channels {{v}}", { v: cal.channels.map((c) => c + 1).join(", ") }) });
    st.levelCal = null;
  }
}

// Once a day, before the day's dose (Q5): per channel, the level drop
// since the last refill vs. what was dispensed. Beyond errorPercent - an
// error that stays until the next check or refill; beyond warnPercent - a
// one-time warning message.
function dailyCheck(st: DosingState, cfg: any, ml: (number | null)[], channelName: (i: number) => string, now: number, notices: { code: string; level: number; text: string }[]) {
  for (let i = 0; i < CHANNELS; i++) {
    const since = st.sinceRefill[i];
    const m = ml[i];
    if (!since || m === null || since.dispensedMl < cfg.check.minDispensedMl) continue;
    const measuredDrop = since.startMl - m;
    const diffPercent = ((measuredDrop - since.dispensedMl) / since.dispensedMl) * 100;
    const said = wem("{{i}}: level dropped {{drop}} ml, dispensed {{dispensed}} ml ({{diff}} %) - recalibrate the pump or check the hose", {
      i: channelName(i),
      drop: measuredDrop.toFixed(0),
      dispensed: since.dispensedMl.toFixed(0),
      diff: `${diffPercent > 0 ? "+" : ""}${diffPercent.toFixed(0)}`,
    });
    if (Math.abs(diffPercent) > cfg.check.errorPercent) {
      st.checks[i] = { at: now, error: said.text, i18n: said.i18n };
    } else {
      st.checks[i] = { at: now, error: null };
      if (Math.abs(diffPercent) > cfg.check.warnPercent && !since.warned) {
        since.warned = true;
        notices.push({ code: `check_warn_${i + 1}_${now}`, level: 1, ...said });
      }
    }
  }
}

function addDaily(st: DosingState, date: string, channel: number, ml: number) {
  let day = st.daily.find((d) => d.date === date);
  if (!day) {
    day = { date, ml: Array(CHANNELS).fill(0) };
    st.daily.push(day);
    st.daily = st.daily.slice(-HISTORY_DAYS);
  }
  day.ml[channel] += ml;
}
