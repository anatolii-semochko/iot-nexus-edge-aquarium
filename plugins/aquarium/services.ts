/**
 * The aquarium's services (AGENTS_TO_DO.md 2026-10-12, Service -> Control):
 * the systems the owner switches on and off - filtration, heating,
 * aeration, the water exchange, CO2, plant nutrition, UV. Kept in the
 * control process's config `services` (the aquarium-wide settings), shared
 * by the dashboard and - next step - the processes, so both read one
 * definition.
 *
 * Per service: `enabled` (the ON/OFF switch, e.g. off while serviced),
 * `parents` - the services (or the attached light) it depends on: a
 * service may drive its device only while every parent's device works
 * (no heating in a flow-through heater while the pump stands; an
 * immersion heater has no parent). A parent switched off locks its
 * dependants, transitively. Filtration and heating keep their own
 * schedule here (default 24/7); the others' schedules stay in their
 * module's settings (aeration / water change / UV in the control config,
 * CO2 and nutrition in their processes' configs). AUTO (sensor-driven) is
 * the module's own mode: aeration `mode: "oxygen"`, CO2 any mode but
 * "schedule".
 */

// the internal filters (in the tank, their own pumps; Service -> Profile ->
// Filters) - one service each, the k-th internal filter row switched by
// the node's relay `internal-filter-<k>` (step 6.12)
export const INTERNAL_FILTER_IDS = ["internalFilter1", "internalFilter2", "internalFilter3", "internalFilter4"] as const;
// the light first - the order of every list (AGENTS_TO_DO.md 2026-10-15)
export const SERVICE_IDS = ["light", "filtration", "heating", "aeration", "waterExchange", "co2", "nutrition", "uv", ...INTERNAL_FILTER_IDS] as const;
/** The relay role of an internal filter service (`internalFilter3` -> `internal-filter-3`). */
export const internalFilterRole = (id: string) => `internal-filter-${id.slice("internalFilter".length)}`;
export type ServiceId = (typeof SERVICE_IDS)[number];
// the attached light - a service too (2026-10-14: switched off, it locks
// its dependants, e.g. CO2); its program (the light process) is its schedule
export const LIGHT_PARENT = "light";

export interface ServiceConfig {
  enabled: boolean;
  parents: string[];
  schedule?: { on: string; off: string }[];
  // CO2: the sensor mode AUTO returns to (the last one used)
  autoMode?: string;
}

const ALWAYS = [{ on: "00:00", off: "24:00" }];

// The defaults follow the interlocks the processes had built in (the
// heater and CO2 stopped without flow).
export const DEFAULT_SERVICES: Record<ServiceId, ServiceConfig> = {
  filtration: { enabled: true, parents: [], schedule: ALWAYS },
  heating: { enabled: true, parents: ["filtration"], schedule: ALWAYS },
  aeration: { enabled: true, parents: [] },
  waterExchange: { enabled: true, parents: [] },
  co2: { enabled: true, parents: ["filtration", LIGHT_PARENT], autoMode: "phDrop" },
  nutrition: { enabled: true, parents: ["filtration"] },
  uv: { enabled: true, parents: ["filtration"] },
  light: { enabled: true, parents: [] },
  ...(Object.fromEntries(INTERNAL_FILTER_IDS.map((id) => [id, { enabled: true, parents: [], schedule: ALWAYS }])) as Record<
    (typeof INTERNAL_FILTER_IDS)[number],
    ServiceConfig
  >),
};

/**
 * The services config merged over the defaults, service by service. The
 * light's ON/OFF is the light process's own switch (`lightOn` - its
 * Control tab, the Light card): with `lightConfig` given it is taken from
 * there - one switch.
 */
export function withServiceDefaults(services: Record<string, any> | undefined, lightConfig?: Record<string, any> | null): Record<ServiceId, ServiceConfig> {
  const out = {} as Record<ServiceId, ServiceConfig>;
  for (const id of SERVICE_IDS) {
    out[id] = { ...DEFAULT_SERVICES[id], ...(services?.[id] ?? {}) };
  }
  if (lightConfig) out.light = { ...out.light, enabled: lightConfig.lightOn !== false };
  return out;
}

type ParentMap = Record<string, string[]>;

const parentsOf = (services: Record<string, ServiceConfig>): ParentMap =>
  Object.fromEntries(Object.entries(services).map(([id, s]) => [id, s.parents ?? []]));

/** True when `from` depends on `on`, directly or through other services. */
export function dependsOn(parents: ParentMap, from: string, on: string): boolean {
  const seen = new Set<string>();
  const stack = [...(parents[from] ?? [])];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (id === on) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(parents[id] ?? []));
  }
  return false;
}

/** Making `candidate` a parent of `service` would close a loop. */
export const wouldCycle = (services: Record<string, ServiceConfig>, service: string, candidate: string): boolean =>
  candidate === service || dependsOn(parentsOf(services), candidate, service);

/** The services that sit on a dependency loop (a config edited elsewhere). */
export function servicesInCycles(services: Record<string, ServiceConfig>): Set<string> {
  const parents = parentsOf(services);
  return new Set(Object.keys(services).filter((id) => dependsOn(parents, id, id)));
}

/**
 * The ancestor that locks a service - the nearest parent service switched
 * off (directly or up the chain, the light too); null when nothing locks it.
 */
export function lockedBy(services: Record<string, ServiceConfig>, id: string): string | null {
  const seen = new Set<string>([id]);
  let level = services[id]?.parents ?? [];
  while (level.length > 0) {
    const next: string[] = [];
    for (const p of level) {
      if (seen.has(p) || !services[p]) continue;
      seen.add(p);
      if (!services[p].enabled) return p;
      next.push(...(services[p].parents ?? []));
    }
    level = next;
  }
  return null;
}

// --- schedules as minutes of the day ---------------------------------------

// A scheduled run's span, minutes: a water-change time is due for this
// long and a dose runs at most this long (control.ts); the schedules'
// timelines draw a dose (water, fertilizers) this long.
export const RUN_SPAN_MIN = 30;

export const MINUTES_PER_DAY = 1440;

export const toMinute = (hhmm: string): number => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const hhmm = (minute: number): string => {
  const m = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** A local date "YYYY-MM-DD" (the host's TZ - the same clock as the schedules). */
export const localDate = (at: number): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * A daily event at `time` ("HH:MM", 00-24) that is due now - ONE rule for
 * every process (AGENTS_TO_DO.md 2026-10-16, tech debt 4: the daylight
 * saving switches). Today's (or, past midnight, yesterday's) occurrence is
 * due from the moment it happens for `spanMin` real minutes, unless
 * `isDone(its date)`. Its moment is the local wall time on that date:
 * - a time the clock skipped (spring - 03:15 when 03:00 jumps to 04:00) -
 *   the wall time resolves to the first moment after the jump (04:15):
 *   the event runs, shifted;
 * - a time the clock repeats (autumn) - its first pass; the event is done
 *   for its date then, the second pass doesn't run it again;
 * - a whole missed day (the system down) - past its span: skipped.
 * Returns the occurrence {date, lateMin} or null.
 */
export function dueOccurrence(
  time: string,
  now: number,
  spanMin: number,
  isDone: (date: string) => boolean,
): { date: string; lateMin: number } | null {
  const minute = toMinute(time);
  for (const daysBack of [0, 1]) {
    const day = new Date(now);
    day.setDate(day.getDate() - daysBack);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minute / 60), minute % 60).getTime();
    const date = localDate(day.getTime());
    if (now >= at && now < at + spanMin * 60_000 && !isDone(date)) return { date, lateMin: (now - at) / 60_000 };
  }
  return null;
}

/** The minutes a set of windows covers (a window may cross midnight; "24:00" = end of day). */
export function windowsMinutes(windows: { on: string; off: string }[]): boolean[] {
  const day = new Array<boolean>(MINUTES_PER_DAY).fill(false);
  for (const w of windows) {
    const on = toMinute(w.on);
    const off = w.off === "24:00" ? MINUTES_PER_DAY : toMinute(w.off);
    const length = off > on ? off - on : off === on ? 0 : MINUTES_PER_DAY - on + off;
    for (let i = 0; i < length; i++) day[(on + i) % MINUTES_PER_DAY] = true;
  }
  return day;
}

/** Fixed-length runs starting at the given times (a water-change dose, the daily dosing). */
export const runsMinutes = (times: string[], minutes: number): boolean[] =>
  windowsMinutes(times.map((t) => ({ on: t, off: hhmm(toMinute(t) + minutes) })));

/** The periods when `child` runs but `parent` doesn't - [{on, off}] as "HH:MM". */
export function scheduleGaps(child: boolean[], parent: boolean[]): { on: string; off: string }[] {
  const gap = child.map((c, i) => c && !parent[i]);
  if (gap.every(Boolean)) return [{ on: "00:00", off: "24:00" }];
  // start the scan at a minute outside any gap, so a gap across midnight stays one
  const start = gap.findIndex((g) => !g);
  const out: { on: string; off: string }[] = [];
  let open: number | null = null;
  for (let k = 1; k <= MINUTES_PER_DAY; k++) {
    const i = (start + k) % MINUTES_PER_DAY;
    if (gap[i] && open === null) open = i;
    if (!gap[i] && open !== null) {
      out.push({ on: hhmm(open), off: i === 0 ? "24:00" : hhmm(i) });
      open = null;
    }
  }
  return out;
}

/** Windows sorted by their start; times sorted - a form's rows after Save. */
export const sortWindows = <T extends { on: string }>(windows: T[]): T[] =>
  [...windows].sort((a, b) => toMinute(a.on) - toMinute(b.on));
export const sortTimes = (times: string[]): string[] => [...times].sort((a, b) => toMinute(a) - toMinute(b));

// --- running a service (the processes, logic step 2026-10-14) -------------

export interface Gate {
  allowed: boolean;
  // why not: "off" - switched off, "locked" - a parent switched off,
  // "parent" - a parent isn't working, "schedule" - outside its schedule
  why: "off" | "locked" | "parent" | "schedule" | null;
  reason: string | null;
}

const SERVICE_LABELS: Record<string, string> = {
  filtration: "Filtration",
  heating: "Heating",
  aeration: "Aeration",
  waterExchange: "Water exchange",
  co2: "CO2",
  nutrition: "Plant nutrition",
  uv: "UV",
  light: "Light",
  ...Object.fromEntries(INTERNAL_FILTER_IDS.map((id, i) => [id, `Internal filter ${i + 1}`])),
};

/**
 * May a service run now: switched on, no switched-off ancestor, every
 * parent working, inside its own schedule (filtration / heating - the
 * services config; the others keep theirs in their module). `working(p)`
 * - a parent's device works now (undefined - not known in this process:
 * not held by it). `minuteOfDay` - for the schedule (omitted - not
 * checked).
 */
export function gateOf(
  services: Record<string, ServiceConfig>,
  id: string,
  working: (parent: string) => boolean | undefined,
  minuteOfDay?: number,
): Gate {
  const svc = services[id];
  if (!svc) return { allowed: true, why: null, reason: null };
  if (!svc.enabled) return { allowed: false, why: "off", reason: `${SERVICE_LABELS[id] ?? id} switched off` };
  const lock = lockedBy(services, id);
  if (lock) return { allowed: false, why: "locked", reason: `${SERVICE_LABELS[lock] ?? lock} switched off` };
  const idle = (svc.parents ?? []).find((p) => services[p] && working(p) === false);
  if (idle) return { allowed: false, why: "parent", reason: `${SERVICE_LABELS[idle] ?? idle} not running` };
  if (minuteOfDay !== undefined && svc.schedule && !windowsMinutes(svc.schedule)[minuteOfDay]) {
    return { allowed: false, why: "schedule", reason: "outside its schedule" };
  }
  return { allowed: true, why: null, reason: null };
}
