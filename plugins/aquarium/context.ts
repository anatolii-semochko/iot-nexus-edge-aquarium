/**
 * Aquarium topology for orchestrator-side processes (AGENTS_TO_DO.md
 * 2026-10-09) - everything is found by id and role, never by name
 * (nexus-edge AGENTS.md section 87):
 * - the aquarium = its Aquarium Control node (the process's own node_id);
 * - its modules = nodes whose parent_id is that node;
 * - each device = `capabilities.role` within its node (roles are unique
 *   per aquarium) - except the roles switched off in the control
 *   process's `disabledRoles` (the dashboard's Service -> Devices,
 *   2026-10-11): absent for every process;
 * - the light = an attached aquarium-light-control node; its channel
 *   devices come from its own process's `mainChannels` config.
 *
 * Shared by every aquarium process kind. Cached per aquarium for
 * TOPOLOGY_TTL_MS so a 1 Hz tick doesn't refetch nodes every second.
 */

import { unavailableRoles } from "./controlConfig.ts";
import { snapshotFrom, staleMsOfRole } from "./gauges.ts";
import { audibleLevels, type QuietHours } from "./messages.ts";

export interface TopologyDevice {
  id: number;
  role: string;
  nodeId: number;
  readOnly: boolean;
}

export interface TopologyNode {
  id: number;
  type: string;
  name: string;
  simulated: boolean;
  devices: Map<string, TopologyDevice>; // by role
}

export interface Topology {
  aquariumNodeId: number;
  nodes: TopologyNode[]; // the aquarium node first, then its modules
  byType: Map<string, TopologyNode>;
  controlProcess: { id: number; config: any } | null;
  lightProcess: { id: number; config: any } | null;
  fetchedAt: number;
}

// The caches below are dropped by change events (nexus-edge
// changeEvents.ts - a row of a watched table changed); their TTLs are the
// last safety net only (AGENTS_TO_DO.md 2026-10-16, item 10).
const TOPOLOGY_TTL_MS = 5 * 60_000;

// What each cache is built from - the tables whose change drops it.
export const FLEET_TABLES = ["processes", "nodes", "devices"];
export const RECORD_TABLES = ["aquarium_manual_tests", "aquarium_calibrations"];
const LIGHT_TABLES = ["processes", "light_templates", "light_programs", "power_curves", "weekly_profiles", "monthly_profiles", "yearly_profiles"];

type OnEntityChange = (tables: string[], listener: () => void) => void;
let onEntityChange: OnEntityChange | null = null;

/**
 * The plugin's entry hands over the orchestrator's change events (its
 * ctx.onEntityChange) before any process registers - the fleet and the
 * topologies follow processes / nodes / devices from here on.
 */
export function useChangeEvents(subscribe: OnEntityChange): void {
  onEntityChange = subscribe;
  subscribe(FLEET_TABLES, invalidateTopologies);
}

/** Calls `listener` when one of `tables` changes (after useChangeEvents). */
export function whenChanged(tables: string[], listener: () => void): void {
  if (!onEntityChange) throw new Error("aquarium plugin: useChangeEvents() must run before the processes register");
  onEntityChange(tables, listener);
}

export const NODE_TYPES = {
  control: "aquarium-control",
  co2: "aquarium-co2-control",
  waterQuality: "aquarium-water-quality",
  dosing: "aquarium-nutrient-dosing",
  light: "aquarium-light-control",
} as const;

// The fleet's nodes and processes, and each aquarium's topology - ONE cache
// for all the aquarium processes (control, CO2, dosing, water quality, the
// simulation), not one per process kind: they all ran their own list
// requests every tick (AGENTS_TO_DO.md 2026-10-16, the Raspberry budget).
// A pending load is shared too (concurrent ticks wait for the same
// request). `invalidateTopologies()` drops it all on a process / node /
// device change - it applies at the next tick, not after the TTL.
interface Fleet {
  nodes: any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  processes: any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
}
let fleet: { at: number; value: Promise<Fleet> } | null = null;
const topologies = new Map<number, { at: number; value: Promise<Topology> }>();

/** The fleet's nodes and processes (cached TOPOLOGY_TTL_MS). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- apiClient lives in nexus-edge's orchestrator package
export function cachedFleet(apiClient: any): Promise<Fleet> {
  if (fleet && Date.now() - fleet.at < TOPOLOGY_TTL_MS) return fleet.value;
  const value = Promise.all([apiClient.listNodes(), apiClient.listProcesses()]).then(([nodes, processes]) => ({ nodes, processes }));
  fleet = { at: Date.now(), value };
  // a failed load isn't kept
  value.catch(() => {
    if (fleet?.value === value) fleet = null;
  });
  return value;
}

/** Drops the cached fleet and topologies (a node / device / process config changed). */
export function invalidateTopologies(): void {
  fleet = null;
  topologies.clear();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- apiClient lives in nexus-edge's orchestrator package (see aquarium-light-control/process.ts header)
export function createTopologyCache(apiClient: any) {
  async function load(aquariumNodeId: number): Promise<Topology> {
    const { nodes, processes } = await cachedFleet(apiClient);
    const members = nodes.filter((n: any) => n.id === aquariumNodeId || n.parent_id === aquariumNodeId);
    // Devices switched off on the dashboard (Service -> Devices): left out
    // here, so every process treats them as not installed ...
    const controlConfig = processes.find((p: any) => p.kind === NODE_TYPES.control && p.node_id === aquariumNodeId)?.config ?? {};
    // ... and the equipment the profile says isn't there (controlConfig.ts)
    const disabled = new Set<string>(unavailableRoles(controlConfig));
    members.sort((a: any, b: any) => (a.id === aquariumNodeId ? -1 : b.id === aquariumNodeId ? 1 : a.id - b.id));
    const withDevices: TopologyNode[] = await Promise.all(
      members.map(async (n: any) => {
        const full = await apiClient.request(`/nodes/${n.id}`);
        const devices = new Map<string, TopologyDevice>();
        for (const d of full.devices ?? []) {
          const role = d.capabilities?.role;
          if (role && !disabled.has(role)) devices.set(role, { id: d.id, role, nodeId: n.id, readOnly: Boolean(d.capabilities?.readOnly) });
        }
        return { id: n.id, type: n.type, name: n.name, simulated: Boolean(n.simulated), devices };
      }),
    );
    const byType = new Map<string, TopologyNode>();
    for (const n of withDevices) if (!byType.has(n.type)) byType.set(n.type, n);
    const light = byType.get(NODE_TYPES.light);
    const pick = (kind: string, nodeId: number | undefined) => {
      const p = nodeId === undefined ? undefined : processes.find((x: any) => x.kind === kind && x.node_id === nodeId);
      return p ? { id: p.id, config: p.config ?? {} } : null;
    };
    return {
      aquariumNodeId,
      nodes: withDevices,
      byType,
      controlProcess: pick(NODE_TYPES.control, aquariumNodeId),
      lightProcess: pick(NODE_TYPES.light, light?.id),
      fetchedAt: Date.now(),
    };
  }

  return {
    get(aquariumNodeId: number): Promise<Topology> {
      const cached = topologies.get(aquariumNodeId);
      if (cached && Date.now() - cached.at < TOPOLOGY_TTL_MS) return cached.value;
      const value = load(aquariumNodeId);
      topologies.set(aquariumNodeId, { at: Date.now(), value });
      value.catch(() => {
        if (topologies.get(aquariumNodeId)?.value === value) topologies.delete(aquariumNodeId);
      });
      return value;
    },
  };
}

/** Finds a device by role across the aquarium's nodes (roles are unique per aquarium by node-type design). */
export function deviceByRole(topology: Topology, role: string, nodeType?: string): TopologyDevice | undefined {
  for (const n of topology.nodes) {
    if (nodeType && n.type !== nodeType) continue;
    const d = n.devices.get(role);
    if (d) return d;
  }
  return undefined;
}

/**
 * Timed-output window tracking (device type `timed-output`): the node
 * acts on a CHANGE of the commanded value - N > 0 opens a window of N ms
 * from that moment, 0 closes it. Used by the simulation to play the
 * firmware, and by control processes to know whether their own window
 * is still running.
 */
export function createWindowTracker() {
  const last = new Map<number, { value: number; endsAt: number }>();
  return {
    observe(deviceId: number, value: number, now: number): boolean {
      const prev = last.get(deviceId);
      if (!prev || prev.value !== value) {
        // The first observation after a restart can't know when the window
        // started - treat an already-nonzero value as already ended.
        const endsAt = !prev ? now : value > 0 ? now + value : now;
        last.set(deviceId, { value, endsAt });
      }
      return now < (last.get(deviceId)?.endsAt ?? 0);
    },
  };
}

/**
 * Today's light period of the aquarium, minutes of the day - from the
 * attached light's own per-minute plan (`/dmctw`, its active profile; lit -
 * above LIT_SHARE of its most watts, the moonlight is not the day),
 * refreshed every LIGHT_PERIOD_TTL_MS. Null when no light is attached
 * (M3: options tied to photosynthesis are then unavailable) or the plan
 * is dark all day.
 */
// dropped by a change of the light's config / programs (LIGHT_TABLES)
const LIGHT_PERIOD_TTL_MS = 60 * 60_000;
// the light counts as on above this share of the day's most watts
const LIT_SHARE = 0.1;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see createTopologyCache
export function createLightPeriodCache(apiClient: any) {
  const cache = new Map<number, { at: number; period: { on: number; off: number } | null }>();
  whenChanged(LIGHT_TABLES, () => cache.clear());
  return async (topology: Topology): Promise<{ on: number; off: number } | null> => {
    const light = topology.lightProcess;
    if (!light) return null;
    const cached = cache.get(light.id);
    if (cached && Date.now() - cached.at < LIGHT_PERIOD_TTL_MS) return cached.period;
    let period: { on: number; off: number } | null = null;
    try {
      const dmctw = await apiClient.request(`/dmctw?processId=${light.id}`);
      const watts = (dmctw.rows ?? []).map((r: any, minute: number) => ({ minute, w: (r.channelWatts ?? []).reduce((a: number, b: number) => a + b, 0) }));
      // the day's light, not the night's moonlight (a watt or less all night made the period the whole day -
      // the CO2 window "23:00 - 23:00", never open, no baseline pH; 2026-11-07)
      const max = Math.max(0, ...watts.map((r: any) => r.w));
      const lit = watts.filter((r: any) => r.w > max * LIT_SHARE);
      if (lit.length > 0) period = { on: lit[0].minute, off: lit[lit.length - 1].minute + 1 };
    } catch {
      period = cached?.period ?? null;
    }
    cache.set(light.id, { at: Date.now(), period });
    return period;
  };
}

/**
 * A module node's own status LEDs (roles led-ok/led-warning/led-alarm):
 * the worst state of the process driving that node. Written on change
 * only (`last` keeps what was written per device).
 */
export async function driveStatusLeds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  apiClient: any,
  node: TopologyNode | undefined,
  state: "ok" | "warning" | "error",
  last: Map<number, boolean>,
): Promise<void> {
  if (!node) return;
  const wanted: Record<string, boolean> = {
    "led-ok": state === "ok",
    "led-warning": state === "warning",
    "led-alarm": state === "error",
  };
  await Promise.all(
    Object.entries(wanted).map(async ([role, on]) => {
      const device = node.devices.get(role);
      if (!device || last.get(device.id) === on) return;
      await apiClient.setDeviceAuto(device.id, on);
      last.set(device.id, on);
    }),
  );
}

/**
 * The aquarium's live state by module (gauges.ts snapshotFrom) from the
 * cached topology's nodes and a fresh process list (metrics change every
 * tick, unlike the topology).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildSnapshot(topology: Topology, processes: any[], controlMetrics: any) {
  const nodes = topology.nodes.map((n) => ({ id: n.id, type: n.type, parent_id: n.id === topology.aquariumNodeId ? null : topology.aquariumNodeId }));
  return { ...snapshotFrom(topology.aquariumNodeId, nodes, processes, controlMetrics), installedRoles: installedRoles(topology) };
}

/** The device roles the aquarium has and uses (switched-off ones are already out of the topology). */
export function installedRoles(topology: Topology): string[] {
  return [...new Set(topology.nodes.flatMap((n) => [...n.devices.keys()]))];
}

/**
 * A module node's signaling (R1, AGENTS_TO_DO.md 2026-10-09): the node
 * shows any WEM cast to it by configuration - `config.messageGroupIds`
 * (the same message groups the light panel and the annunciators react
 * to) - on top of its own process's state:
 * - status LEDs (led-ok/warning/alarm): the worst of the own state and
 *   the selected groups' state;
 * - buzzer (role `buzzer`): sounds for the selected groups' active
 *   levels by the core's alarm policy (Message Levels: mode, beeps,
 *   repeat), less what the aquarium's quiet hours silence; silent without
 *   groups.
 * `alarm` = the core's alarm helpers handed to process plugins
 * (determineAlarmPlan, driveSoundOutput, silenceSoundOutput).
 */
export async function driveNodeSignaling(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  processId: number,
  config: { messageGroupIds?: number[] } | undefined,
  node: TopologyNode | undefined,
  ownState: "ok" | "warning" | "error",
  ledMemory: Map<number, boolean>,
  // the aquarium's quiet hours (control config `signaling.quietHours`)
  quiet?: QuietHours,
): Promise<void> {
  if (!node) return;
  const { apiClient, determineAlarmPlan, driveSoundOutput, silenceSoundOutput } = ctx;
  const groupIds = Array.isArray(config?.messageGroupIds) ? config!.messageGroupIds : [];
  const groups = groupIds.length > 0 ? await apiClient.getMessageGroupsActiveState() : [];
  const groupError = groupIds.some((id) => groups.find((x: { id: number }) => x.id === id)?.hasActiveError);
  const groupWarning = groupIds.some((id) => groups.find((x: { id: number }) => x.id === id)?.hasActiveWarning);
  const state = ownState === "error" || groupError ? "error" : ownState === "warning" || groupWarning ? "warning" : "ok";
  // the LEDs show the state whatever the hour
  await driveStatusLeds(apiClient, node, state, ledMemory);

  const buzzer = node.devices.get("buzzer");
  if (!buzzer) return;
  const now = new Date();
  const levels = audibleLevels(groups, groupIds, quiet, now.getHours() * 60 + now.getMinutes());
  if (levels.error.length === 0 && levels.warning.length === 0) {
    silenceSoundOutput(processId, buzzer.id);
    return;
  }
  const plan = determineAlarmPlan(levels, await apiClient.getMessageLevels());
  await driveSoundOutput(processId, buzzer.id, plan);
}

/**
 * WEM debouncing (AGENTS_TO_DO.md 2026-10-10 - found after a night stop):
 * a message is raised only once its condition has held for a while, so a
 * restart's first ticks (readings not published yet, a pump still
 * ramping) don't flood the log with failures. The protective ACTION is
 * never delayed - only the message. Per process and message type; a code
 * absent from a tick starts over. `holdMs(code)` - how long a code must
 * hold (default DEFAULT_HOLD_MS).
 */
const DEFAULT_HOLD_MS = 10_000;

/**
 * A process's pending one-shot commands (nexus-edge process_commands - a
 * calibration start, a replacement done, a test; AGENTS_TO_DO.md
 * 2026-10-16, tech debt 6 - no longer `config.actionRequest`): each is
 * applied as the request `{id, action, ...params}` and reported done
 * (a failure - done with `{error}`, never retried forever). They come with
 * the tick's process list; one older than the api's TTL never comes.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function takeCommands(apiClient: any, process: any, apply: (request: any) => unknown): Promise<void> {
  for (const command of process.commands ?? []) {
    let result: unknown = { ok: true };
    try {
      await apply({ ...(command.params ?? {}), id: command.id, action: command.action });
    } catch (err) {
      result = { error: err instanceof Error ? err.message : String(err) };
    }
    await apiClient.completeCommand(process.id, command.id, result).catch(() => undefined);
  }
}

/**
 * A module's messages about its one service (AGENTS_TO_DO.md 2026-10-16,
 * tech debt 2): each gets `subject` (the services.ts id - the CO2 module's
 * "co2", the dosing module's "nutrition") unless it names its own. The
 * core stores it with the message; the dashboard groups by it.
 */
export function aboutService<T extends { subject?: string | null }>(subject: string, messages: T[]): T[] {
  return messages.map((m) => (m.subject === undefined ? { ...m, subject } : m));
}

export function createMessageDebouncer() {
  const since = new Map<string, Map<string, number>>(); // "<process>:<type>" -> code -> first seen
  return <T extends { code: string }>(
    processId: number,
    type: string,
    messages: T[],
    now: number,
    holdMs: (code: string) => number = () => DEFAULT_HOLD_MS,
  ): T[] => {
    const key = `${processId}:${type}`;
    const seen = since.get(key) ?? new Map<string, number>();
    const next = new Map<string, number>();
    const out: T[] = [];
    for (const m of messages) {
      const first = seen.get(m.code) ?? now;
      next.set(m.code, first);
      if (now - first >= holdMs(m.code)) out.push(m);
    }
    since.set(key, next);
    return out;
  };
}

/** Hold times of the aquarium processes' messages, by code. */
export function aquariumHoldMs(code: string): number {
  if (code.startsWith("zone_")) return 60_000; // a value outside its zone
  if (code === "no_flow" || code === "heater_blocked" || code === "flow_unreachable") return 30_000;
  return DEFAULT_HOLD_MS;
}

/**
 * Current values of several devices in ONE call (core's POST
 * /devices/values, nexus-edge AGENTS.md section 88) - instead of one GET
 * /devices/:id (= one EdgeX round trip) per device per tick. Ids may
 * repeat or be undefined. A device the batch couldn't read maps to
 * undefined, like a failed single read. Falls back to single reads
 * against an older core without the batch route.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readValues(
  apiClient: any,
  ids: (number | undefined)[],
  // filled with each reading's time, ms (null - a commanded value / not known)
  ages?: Map<number, number | null>,
): Promise<Map<number, unknown>> {
  const unique = [...new Set(ids.filter((id): id is number => typeof id === "number"))];
  const out = new Map<number, unknown>();
  if (unique.length === 0) return out;
  if (typeof apiClient.getDeviceValues === "function") {
    const { values } = await apiClient.getDeviceValues(unique);
    for (const id of unique) {
      const v = values?.[id];
      if (v && v.source !== "error") {
        out.set(id, v.value);
        ages?.set(id, typeof v.at === "number" ? v.at : null);
      }
    }
    return out;
  }
  await Promise.all(
    unique.map(async (id) => {
      try {
        out.set(id, (await apiClient.getDevice(id)).value);
      } catch {
        // left undefined - a failed read
      }
    }),
  );
  return out;
}

/**
 * Readings older than their value's stale limit (Service -> Settings, a
 * row's "stale after"; gauges.ts staleMsOfRole) count as a failed sensor:
 * removed from `values` - the processes' fallbacks take over (heater off,
 * aeration by schedule, CO2 by schedule ...). Returns the stale roles with
 * their age, for a warning.
 */
export function dropStale(
  values: Map<number, unknown>,
  ages: Map<number, number | null>,
  sensors: { role: string; id: number | undefined }[],
  gaugeConfig: Record<string, any> | undefined,
  now: number,
): { role: string; minutes: number }[] {
  const stale: { role: string; minutes: number }[] = [];
  for (const { role, id } of sensors) {
    if (id === undefined || !values.has(id)) continue;
    const at = ages.get(id);
    const limit = staleMsOfRole(gaugeConfig, role);
    if (at == null || limit == null || now - at <= limit) continue;
    values.delete(id);
    stale.push({ role, minutes: Math.round((now - at) / 60_000) });
  }
  return stale;
}
