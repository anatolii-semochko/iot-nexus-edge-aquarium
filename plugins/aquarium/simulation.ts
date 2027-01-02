/**
 * "aquarium-simulation" process kind (AGENTS_TO_DO.md 2026-10-09) - one
 * per aquarium (`node_id` = its Aquarium Control node). Plays the
 * physical aquarium and the firmware of its virtual nodes:
 *
 * 1. reads every actuator of the aquarium (relays, pump power, timed
 *    outputs - their windows are tracked like the firmware would) and
 *    the attached light's measured power;
 * 2. advances the physics model (model.ts) by the real elapsed time;
 * 3. writes each sensor of every SIMULATED node of the aquarium
 *    (`PUT /devices/:id/simulate-auto`), only when the value changed -
 *    analog values every `publishIntervalSeconds`, switches at once.
 *    Physical nodes are never written: their sensors are real.
 *
 * Runs while its ON/OFF switch is on and at least one node of the
 * aquarium is simulated. The model state is saved through this plugin's
 * own API (aquarium_process_state) every SAVE_INTERVAL_MS, so a
 * restart doesn't refill the CO2 storage or unclog the filter; a gap
 * (orchestrator down) is fast-forwarded as the nodes would live it - the
 * last actuators for their fail-safe timeout, then their fail-safe states
 * - capped at MAX_CATCH_UP_S.
 *
 * Config (`process.config`): `params` (partial SimParams), `faults`
 * (model.ts Faults - the Simulation tab's fault injection),
 * `actionRequest` {id, action, channels?, ml?, probe?} - one-shot "physical" acts
 * done by a person in the real world (clean the filter, refill a
 * bottle, swap the CO2 cylinders...), same monotonic-id command pattern
 * as the light's testRequest. `publishIntervalSeconds` (default 5).
 */

import {
  DEFAULT_BIOLOGY,
  DEFAULT_EQUIPMENT,
  DEFAULT_SIM_PARAMS,
  FERTILIZER_CHANNELS,
  co2FullKg,
  derive,
  applyRecords,
  initialState,
  readSensors,
  stepModel,
  type Biology,
  type Equipment,
  type Faults,
  type Inputs,
  type ModelState,
  type SimParams,
  bottleCapacityMl,
} from "./model.ts";
import { createTopologyCache, createWindowTracker, deviceByRole, NODE_TYPES, readValues, RECORD_TABLES, takeCommands, type Topology, whenChanged } from "./context.ts";
import { bioFilterOf, filtersOf, internalFiltersOf, optionalFiltersOf, optionalFilterInLine } from "./controlConfig.ts";
import { LIGHT_ROLES } from "../aquarium-light-control/lightDevices.ts";
import { wem } from "./wem.ts";

const SAVE_INTERVAL_MS = 30_000;
const LIGHT_READ_INTERVAL_MS = 5_000;
const MAX_CATCH_UP_S = 24 * 3600;
const DEFAULT_PUBLISH_INTERVAL_S = 5;
// An unchanged reading is written again this often (config
// `refreshIntervalSeconds`): a real sensor reports its value even when it
// doesn't change - without it a counter with no events (the bubble counter,
// the CO2 valve closed) or a switch at rest goes "stale" and is treated as a
// failed sensor (2026-10-19, the demo).
const DEFAULT_REFRESH_INTERVAL_S = 60;
// manual tests / calibrations people entered - re-read at once when one is
// entered (change events), this interval the safety net
const RECORDS_INTERVAL_MS = 10 * 60_000;
// A tick gap longer than this = the orchestrator was down; the nodes'
// default fail-safe timeout (node docs).
const FAILSAFE_AFTER_S = 30;
const CATCH_UP_CHUNK_S = 600;

// The nodes' fail-safe states (plugins/nodes/*/docs): heater, CO2, dosing,
// fresh water and UV stop, aeration runs, the pump and the light keep
// their last level.
const failSafe = (i: Inputs): Inputs => ({
  ...i,
  heaterOn: false,
  co2ValveOpen: false,
  dosingRunning: i.dosingRunning.map(() => false),
  freshValveOpen: false,
  uvOn: false,
  aerationOn: true,
});

// Switch-like sensor roles are written as soon as they change.
// Pump currents too: a dose can be a few seconds - shorter than the analog interval.
const IMMEDIATE_ROLES = new Set([
  "level-high",
  "level-low",
  "leak",
  "bubble-counter",
  ...[1, 2, 3, 4, 5].map((n) => `pump-${n}-current`),
]);

interface Runtime {
  state: ModelState;
  t: number; // ms epoch the state is valid for
  lastSavedAt: number;
  lastPublishedAt: number;
  lastActionId: number | null;
  written: Map<number, number | boolean>; // deviceId -> last written value
  writtenAt: Map<number, number>; // deviceId -> when it was last written (ms)
  lightWatts: number;
  lightReadAt: number;
  recordsReadAt: number;
  lastInputs: Inputs | null; // the previous tick's actuators (in memory)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin (see aquarium-light-control/process.ts header)
export function registerAquariumSimulation(register: any, { apiClient, logger }: any): void {
  const topologies = createTopologyCache(apiClient);
  const windows = createWindowTracker();
  const runtimes = new Map<number, Runtime>();
  whenChanged(RECORD_TABLES, () => {
    for (const rt of runtimes.values()) rt.recordsReadAt = 0;
  });
  const gaussian = () => {
    // Box-Muller, N(0,1)
    const u = 1 - Math.random();
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  register("aquarium-simulation", async (process: any) => {
    if (process.status !== "on" || process.node_id == null) return;
    const topology = await topologies.get(process.node_id);
    const now = Date.now();
    if (!topology.nodes.some((n) => n.simulated)) {
      // Everything physical - nothing to play. Restart the clock so a
      // later switch back to simulated doesn't integrate the gap.
      const rt = runtimes.get(process.id);
      if (rt) rt.t = now;
      return;
    }

    const control = topology.controlProcess?.config ?? {};
    const eq: Equipment = { ...DEFAULT_EQUIPMENT, ...(control.equipment ?? {}) };
    const bio: Biology = { ...DEFAULT_BIOLOGY, ...nonEmpty(control.biology) };
    const sim: SimParams = { ...DEFAULT_SIM_PARAMS, ...(process.config?.params ?? {}) };
    // the filters of Service -> Profile -> Filters: the bio-filter's media
    // (and the optional pack's while in line) x their efficiency - on
    // the circulation loop; the internal ones - readInputs, by their relays
    const filters = filtersOf(control);
    const efficiency = (f: { efficiency?: string } | null) => sim.filterEfficiency[f?.efficiency ?? "middle"] ?? 1;
    const volumeOf = (f: { volumeL: number | null } | null, fallback: number) => (typeof f?.volumeL === "number" && f.volumeL > 0 ? f.volumeL : fallback);
    const bioRow = bioFilterOf(filters);
    const packL = optionalFilterInLine(control)
      ? optionalFiltersOf(filters).reduce((sum, f) => sum + volumeOf(f, sim.filterDefaultL) * efficiency(f), 0)
      : 0;
    // no bio-filter row (only internal filters, or none) - no media on the loop
    bio.biofilterL = (bioRow ? volumeOf(bioRow, bio.biofilterL) * efficiency(bioRow) : 0) + packL;
    const faults: Faults = process.config?.faults ?? {};

    let rt = runtimes.get(process.id);
    if (!rt) {
      rt = await loadRuntime(process.id, eq, sim, now);
      runtimes.set(process.id, rt);
    }

    await takeCommands(apiClient, process, (request) => applyAction(rt!, request, eq));
    // the storage switched (Profile -> CO2: gas / liquid) - what the
    // cylinder holds can't exceed its new full
    if (rt.state.co2GasKg > co2FullKg(eq)) rt.state.co2GasKg = co2FullKg(eq);
    if (now - rt.recordsReadAt >= RECORDS_INTERVAL_MS) {
      rt.recordsReadAt = now;
      const q = `aquariumNodeId=${topology.aquariumNodeId}`;
      const [tests, calibrations] = await Promise.all([
        apiClient.request(`/aquarium-manual-tests?${q}&limit=50`).catch(() => []),
        apiClient.request(`/aquarium-calibrations/latest?${q}`).catch(() => []),
      ]);
      applyRecords(rt.state, tests, calibrations);
    }

    const inputs = await readInputs(topology, rt, control, now, sim);
    const dt = Math.min(MAX_CATCH_UP_S, Math.max(0, (now - rt.t) / 1000));
    if (dt > FAILSAFE_AFTER_S) {
      // A gap: the orchestrator wasn't running, so the nodes went
      // fail-safe after their timeout (node docs) - play that, not the
      // actuators as they were when it stopped.
      const before = rt.lastInputs ?? failSafe(inputs);
      const gapStart = now - dt * 1000;
      stepModel(rt.state, FAILSAFE_AFTER_S, before, eq, bio, sim, faults);
      // in chunks, so the time of day (room temperature) moves on too
      for (let t = FAILSAFE_AFTER_S; t < dt; t += CATCH_UP_CHUNK_S) {
        const d = new Date(gapStart + t * 1000);
        const hourOfDay = d.getHours() + d.getMinutes() / 60;
        stepModel(rt.state, Math.min(CATCH_UP_CHUNK_S, dt - t), { ...failSafe(before), hourOfDay }, eq, bio, sim, faults);
      }
      logger.info({ processId: process.id, gapSeconds: Math.round(dt) }, "aquarium model caught up a gap in fail-safe");
    } else {
      stepModel(rt.state, dt, inputs, eq, bio, sim, faults);
    }
    rt.lastInputs = inputs;
    rt.t = now;

    const errors: { code: string; level: number; text: string }[] = [];
    const publishEvery = (process.config?.publishIntervalSeconds ?? DEFAULT_PUBLISH_INTERVAL_S) * 1000;
    const analogDue = now - rt.lastPublishedAt >= publishEvery;
    const refreshEvery = (process.config?.refreshIntervalSeconds ?? DEFAULT_REFRESH_INTERVAL_S) * 1000;
    const readings = readSensors(rt.state, inputs, eq, bio, sim, faults, gaussian);
    // the changed readings - in ONE request (a core without the batch
    // route - one request each; AGENTS_TO_DO.md 2026-10-16)
    const changed: { id: number; value: unknown; role: string; node: string }[] = [];
    for (const node of topology.nodes) {
      if (!node.simulated) continue;
      for (const [role, device] of node.devices) {
        if (!device.readOnly || !(role in readings)) continue;
        if (!analogDue && !IMMEDIATE_ROLES.has(role)) continue;
        const value = readings[role];
        const fresh = now - (rt.writtenAt.get(device.id) ?? 0) < refreshEvery;
        if (rt.written.get(device.id) === value && fresh) continue;
        rt.written.set(device.id, value);
        rt.writtenAt.set(device.id, now);
        changed.push({ id: device.id, value, role, node: node.name });
      }
    }
    const failed = (c: { id: number; role: string; node: string }, message: string) => {
      rt!.written.delete(c.id);
      rt!.writtenAt.delete(c.id);
      errors.push({ code: `write_${c.role}`, level: 1, ...wem("{{node}}: {{role}}: {{message}}", { node: c.node, role: c.role, message }) });
    };
    if (changed.length > 0 && typeof apiClient.simulateDevices === "function") {
      try {
        const { results } = await apiClient.simulateDevices(changed.map(({ id, value }) => ({ id, value })));
        for (const r of results) if (!r.ok) failed(changed.find((c) => c.id === r.id)!, r.error ?? "failed");
      } catch (err) {
        changed.forEach((c) => failed(c, (err as Error).message));
      }
    } else {
      await Promise.all(changed.map((c) => apiClient.simulateDevice(c.id, c.value).catch((err: Error) => failed(c, err.message))));
    }

    if (analogDue) {
      rt.lastPublishedAt = now;
      const d = derive(rt.state, inputs, eq, bio, sim, faults);
      await apiClient.setMetrics(process.id, {
        model: snapshot(rt.state, d, eq),
        biologyDefaults: isEmpty(control.biology),
        faults,
        inputs,
      } as any);
    }
    if (now - rt.lastSavedAt >= SAVE_INTERVAL_MS) {
      rt.lastSavedAt = now;
      await apiClient
        .request(`/aquarium-processes/${process.id}/state`, {
          method: "PUT",
          body: JSON.stringify({ state: rt.state, t: rt.t }),
        })
        .catch((err: Error) => logger.warn({ processId: process.id, err }, "failed to save aquarium model state"));
    }

    await apiClient.setCritical(process.id, errors.length > 0);
    await apiClient.syncMessages(process.id, "error", errors);
  }, { intervalMs: 2000 }); // every 2 s - the model advances by the real elapsed time (AGENTS_TO_DO.md 2026-10-16)

  async function loadRuntime(processId: number, eq: Equipment, sim: SimParams, now: number): Promise<Runtime> {
    let state: ModelState | null = null;
    let t = now;
    try {
      const saved = await apiClient.request(`/aquarium-processes/${processId}/state`);
      if (saved?.state) {
        const fresh = initialState(eq, sim);
        state = { ...fresh, ...saved.state, sync: { ...fresh.sync, ...(saved.state.sync ?? {}) } };
        state.bottleWater = saved.state.bottleWater ?? fresh.bottleWater;
        state.probeInSolution = saved.state.probeInSolution ?? {};
        t = Number(saved.t) || now;
      }
    } catch {
      // 404 = never saved - a fresh aquarium
    }
    return {
      state: state ?? initialState(eq, sim),
      t,
      lastSavedAt: now,
      lastPublishedAt: 0,
      lastActionId: null,
      written: new Map(),
      writtenAt: new Map(),
      lightWatts: 0,
      lightReadAt: 0,
      recordsReadAt: 0,
      lastInputs: null,
    };
  }

  function applyAction(rt: Runtime, request: any, eq: Equipment): void {
    // a command applied but not yet reported done (a restart between) - not twice
    if (!request || request.id === undefined || request.id === rt.lastActionId) return;
    rt.lastActionId = request.id;
    const s = rt.state;
    switch (request.action) {
      case "cleanFilter":
        s.clog = 0.02;
        break;
      case "refillCo2":
        s.co2GasKg = co2FullKg(eq);
        break;
      // Bottles: `channels` = 0-based channel indexes (all when absent) -
      // a person refilling, emptying, or pouring a calibration portion.
      case "refillBottle":
      case "emptyBottle":
      case "addToBottle":
        for (let i = 0; i < FERTILIZER_CHANNELS; i++) {
          if (Array.isArray(request.channels) && !request.channels.includes(i)) continue;
          if (request.action === "refillBottle") s.bottleMl[i] = bottleCapacityMl(eq, i);
          else if (request.action === "emptyBottle") s.bottleMl[i] = 0;
          else s.bottleMl[i] = Math.min(bottleCapacityMl(eq, i), s.bottleMl[i] + (Number(request.ml) || 0));
          // `water: true` - filled with water (calibrations); otherwise fertilizer
          if (request.action !== "emptyBottle") s.bottleWater[i] = Boolean(request.water);
        }
        break;
      case "triggerBloom":
        s.bloom = 1;
        break;
      case "fishDeath":
        s.nh4 += 0.5;
        break;
      // a calibration wizard step: the probe into a solution (value), or back (null)
      case "probeInSolution":
        if (request.probe) s.probeInSolution = { ...(s.probeInSolution ?? {}), [request.probe]: request.value ?? null };
        break;
      case "calibrateProbe":
        if (request.probe && request.probe in s.drift) (s.drift as any)[request.probe] = 0;
        break;
      case "reset":
        Object.assign(s, initialState(eq, DEFAULT_SIM_PARAMS));
        break;
    }
  }

  async function readInputs(topology: Topology, rt: Runtime, control: any, now: number, sim: SimParams): Promise<Inputs> {
    const internalRows = internalFiltersOf(filtersOf(control));
    const internalRoles = internalRows.map((_, k) => `internal-filter-${k + 1}`);
    const ACTUATORS = ["heater", "aeration", "uv", "circulation-pump", "fresh-water-valve", "co2-valve", ...Array.from({ length: FERTILIZER_CHANNELS }, (_, i) => `pump-${i + 1}`), ...internalRoles];
    const lightDue = now - rt.lightReadAt >= LIGHT_READ_INTERVAL_MS;
    const lightIds = lightDue ? lightDeviceIds(topology) : [];
    // every actuator (and, when due, the light's channels) in ONE batch read
    const values = await readValues(apiClient, [...ACTUATORS.map((role) => deviceByRole(topology, role)?.id), ...lightIds]);
    const value = (role: string): unknown => {
      const device = deviceByRole(topology, role);
      return device ? values.get(device.id) : undefined;
    };
    const windowOpen = (role: string): boolean => {
      const device = deviceByRole(topology, role);
      const v = Number(value(role));
      return device !== undefined && Number.isFinite(v) && windows.observe(device.id, v, now);
    };
    const [heater, aeration, uv, pump] = ["heater", "aeration", "uv", "circulation-pump"].map(value);
    const fresh = windowOpen("fresh-water-valve");
    const co2 = windowOpen("co2-valve");
    const dosing = Array.from({ length: FERTILIZER_CHANNELS }, (_, i) => windowOpen(`pump-${i + 1}`));

    if (lightDue) {
      rt.lightReadAt = now;
      rt.lightWatts = lightIds.length > 0
        ? lightIds.reduce((sum, id) => sum + (Number(values.get(id)) || 0), 0)
        : scheduledLight(control, now);
    }

    const date = new Date(now);
    return {
      heaterOn: heater === true,
      aerationOn: aeration === true,
      uvOn: uv === true,
      pumpPowerCmd: Number(pump) || 0,
      freshValveOpen: fresh as boolean,
      co2ValveOpen: co2 as boolean,
      dosingRunning: dosing as boolean[],
      lightWatts: rt.lightWatts,
      optionalFilterIn: optionalFilterInLine(control),
      // the internal filters whose relays are on: media x efficiency
      internalBiofilterL: internalRows.reduce(
        (sum, f, k) =>
          value(internalRoles[k]) === true
            ? sum + (typeof f.volumeL === "number" && f.volumeL > 0 ? f.volumeL : sim.filterDefaultL) * (sim.filterEfficiency[f.efficiency] ?? 1)
            : sum,
        0,
      ),
      hourOfDay: date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600,
    };
  }

  // The attached light's channel devices whose measured power lights the
  // tank (none when no light is attached - M3).
  // channel k's measured power - the light node's "light-actual-k" (by role)
  function lightDeviceIds(topology: Topology): number[] {
    const channels: any[] = topology.lightProcess?.config?.mainChannels ?? [];
    const light = topology.byType.get(NODE_TYPES.light);
    if (!light) return [];
    return channels
      .map((c, i) => (c?.enabled !== false ? light.devices.get(LIGHT_ROLES.actual(i + 1))?.id : undefined))
      .filter((id): id is number => id !== undefined);
  }

  // No light attached: the base module's own day/night schedule.
  function scheduledLight(control: any, now: number): number {
    const schedule = control.lightSchedule ?? { on: "10:00", off: "20:00", watts: 100 };
    const minute = new Date(now).getHours() * 60 + new Date(now).getMinutes();
    const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const on = toMin(schedule.on);
    const off = toMin(schedule.off);
    return minute >= on && minute < off ? schedule.watts : 0;
  }
}

function snapshot(s: ModelState, d: ReturnType<typeof derive>, eq: Equipment) {
  const round = (v: number, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
  return {
    waterTemp: round(s.waterTemp),
    roomTemp: round(d.roomTemp),
    o2: round(s.o2),
    o2Sat: round(d.o2Sat, 1),
    co2: round(s.co2, 1),
    ph: round(d.ph),
    kh: s.kh,
    ec: round(s.ec, 0),
    no3: round(s.no3, 1),
    nh4: round(s.nh4, 3),
    bloom: round(s.bloom),
    flowLph: round(d.flowLph, 0),
    clogPercent: round(s.clog * 100, 1),
    levelExcessL: round(s.levelExcessL, 1),
    freshTotalL: round(s.freshTotalL, 1),
    co2Bar: round(d.co2Bar),
    co2Percent: round((s.co2GasKg / co2FullKg(eq)) * 100, 1),
    bubbleRate: round(s.bubbleRate, 0),
    bottleMl: s.bottleMl.map((v) => round(v, 0)),
    photosynthesis: round(d.photosynthesis, 3),
  };
}

const isEmpty = (o: unknown) => !o || Object.values(o as object).every((v) => v === null || v === undefined || v === "");
const nonEmpty = (o: any) =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== ""));
