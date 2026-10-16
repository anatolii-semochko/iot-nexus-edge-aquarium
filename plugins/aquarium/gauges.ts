/**
 * The aquarium's measured values ("gauges") - ONE definition shared by the
 * dashboard (scene gauges, History, Service -> Settings), the base process
 * (zone WEM, the per-minute history sample) and the Water Quality node's
 * LEDs (AGENTS_TO_DO.md 2026-10-09). Each value says which module's
 * process metrics it comes from; a value whose module isn't installed
 * has no reading and its gauge shows as "not added".
 *
 * Settings per value - limits, target, WEM levels - live in the base
 * process's config `gauges["<gauge>.<value>"]` (edited by the gauge gear
 * and Service -> Settings); `gaugeSettings` merges them over the
 * defaults below. One place for a value's limits: module processes don't
 * keep their own copies.
 */
import { DEFAULT_EQUIPMENT, type Equipment } from "./model.ts";
import { hasLoopFilter, profileAbsentRoles } from "./controlConfig.ts";


export type Module = "control" | "co2" | "waterQuality" | "dosing" | "light";

export interface Limits {
  min?: number;
  max?: number;
  errLow: number | null;
  warnLow: number | null;
  warnHigh: number | null;
  errHigh: number | null;
}

/** Live metrics of the aquarium's processes, by module (null = not installed). */
export interface AquariumSnapshot {
  control: any | null;
  co2: any | null;
  waterQuality: any | null;
  dosing: any | null;
  light: any | null;
  equipment: Equipment;
  waterChangeDailyPercent: number;
  // device roles switched off (the control config's `disabledRoles`)
  disabledRoles: string[];
  // device roles the profile says aren't there (controlConfig.ts
  // profileAbsentRoles) - not installed, nothing to switch on
  absentRoles: string[];
  // an external filter on the circulation loop (its clogging is measured)
  loopFilter: boolean;
  // device roles the aquarium has and uses (the control process's
  // topology); null while not known yet - then only modules count
  installedRoles: string[] | null;
}

export interface ValueDef {
  key: string; // "main" or an extra key
  title?: string;
  unit: string;
  decimals: number;
  module: Module;
  // the device roles the value comes from (node.yaml roles) - a value of
  // a device switched off (Service -> Devices) is not installed either
  roles?: string[];
  read: (s: AquariumSnapshot) => number | null | undefined;
  limits?: (s: AquariumSnapshot) => Limits;
  // the scale fixed by the equipment (Service -> Profile) - not a setting:
  // a saved min / max is ignored, Settings doesn't offer it
  scale?: (s: AquariumSnapshot) => { min: number; max: number };
  onoff?: boolean; // an on/off activity (drawn as a strip, no zones)
  device?: string; // the scene device whose on/off this is
  steps?: boolean;
  shownWhen?: string; // shown on the live faces only while this on/off value is on
  wem?: { warning: number | null; error: number | null };
  // the stale-reading default, minutes (null - not checked); else by module
  staleMin?: number | null;
  // the value needs more than its devices (e.g. the clogging - a filter on the loop)
  available?: (s: AquariumSnapshot) => boolean;
  // a process that checks this value's zones itself, with its own messages
  // (e.g. the bubbles only while the valve is open) - the base process's
  // zone messages leave it out; the limits stay one setting (Settings)
  checkedBy?: Module;
}

export interface GaugeDef {
  id: string;
  name: string;
  label: string;
  title?: string;
  scene: boolean; // drawn on the aquarium scene (else History/Configuration only)
  values: ValueDef[]; // main first
  modes: { analog?: string[]; digital?: string[]; graph?: string[] };
  graphPeriod: string;
  // the service its messages (zone, off target) belong to (services.ts id;
  // absent - the aquarium as a whole)
  service?: string;
}

const L = (min: number, max: number, errLow: number | null, warnLow: number | null, warnHigh: number | null, errHigh: number | null): Limits => ({
  min, max, errLow, warnLow, warnHigh, errHigh,
});
const fixed = (l: Limits) => () => l;
const on = (b: unknown) => (b === true ? 1 : b === false ? 0 : null);
const WEM_ON = { warning: 1, error: 1 };
const WEM_OFF = { warning: null, error: null };


export const GAUGE_DEFS: GaugeDef[] = [
  {
    id: "temp", service: "heating", name: "Temperature", label: "Temp", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "heating"] },
    values: [
      { key: "main", unit: "°C", decimals: 1, module: "control", roles: ["water-temperature"], read: (s) => s.control?.waterTemp, limits: fixed(L(18, 34, 22, 24, 28, 30)), wem: WEM_ON },
      { key: "heating", title: "Heater", unit: "", decimals: 0, module: "control", roles: ["heater"], onoff: true, device: "heater", read: (s) => on(s.control?.heaterOn) },
    ],
  },
  {
    id: "ec", name: "Conductivity", label: "EC", scene: true, graphPeriod: "1w",
    modes: { analog: ["main"], digital: ["main", "tds"], graph: ["main"] },
    values: [
      { key: "main", unit: "µS/cm", decimals: 0, module: "waterQuality", roles: ["conductivity"], read: (s) => s.waterQuality?.ec, limits: fixed(L(0, 1500, null, 150, 800, 1200)), wem: WEM_ON },
      { key: "tds", title: "TDS", unit: "ppm", decimals: 0, module: "waterQuality", roles: ["conductivity"], read: (s) => s.waterQuality?.tds, limits: fixed(L(0, 1000, null, null, null, null)), wem: WEM_OFF },
    ],
  },
  {
    id: "o2", service: "aeration", name: "Oxygen", label: "O2", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "aeration"] },
    values: [
      // the agreed O2 zones (red < 50 < yellow < 70 < green < 110 < yellow < 130 < red)
      { key: "main", unit: "%", decimals: 0, module: "waterQuality", roles: ["do-saturation"], read: (s) => s.waterQuality?.o2, limits: fixed(L(30, 150, 50, 70, 110, 130)), wem: WEM_ON },
      { key: "aeration", title: "Compressor", unit: "", decimals: 0, module: "control", roles: ["aeration"], onoff: true, device: "airPump", read: (s) => on(s.control?.aerationOn) },
    ],
  },
  {
    id: "ph", service: "co2", name: "pH", label: "pH", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "supply"] },
    values: [
      { key: "main", unit: "", decimals: 2, module: "co2", roles: ["ph"], read: (s) => s.co2?.ph, limits: fixed(L(5.5, 8.5, 6.2, 6.4, 7.8, 8.2)), wem: WEM_ON },
      { key: "supply", title: "CO2", unit: "", decimals: 0, module: "co2", roles: ["co2-valve"], onoff: true, device: "co2", read: (s) => on(s.co2?.valveOpen) },
    ],
  },
  {
    id: "flow", service: "filtration", name: "Flow", label: "Flow", scene: true, graphPeriod: "2d",
    modes: { analog: ["main", "power"], digital: ["main", "power"], graph: ["main", "power"] },
    values: [
      {
        key: "main", unit: "l/h", decimals: 0, module: "control", roles: ["circulation-flow"], read: (s) => s.control?.flowLph, wem: WEM_ON,
        limits: (s) => {
          const target = s.control?.targetFlowLph ?? 1500;
          // the scale up to the calibrated maximum (the datasheet's before a calibration)
          return L(0, s.control?.pumpMaxLph ?? s.equipment.pumpMaxLph, Math.round(target * 0.5), Math.round(target * 0.8), null, null);
        },
      },
      { key: "power", title: "Power", unit: "%", decimals: 0, module: "control", roles: ["circulation-pump"], read: (s) => s.control?.pumpPower, limits: fixed(L(0, 100, null, null, 90, 99)), wem: WEM_OFF },
    ],
  },
  {
    id: "clogging", service: "filtration", name: "Bio-filter clogging", label: "Clogging", scene: true, graphPeriod: "1y",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "%", decimals: 0, module: "control", roles: ["circulation-flow"], available: (s) => s.loopFilter !== false, read: (s) => s.control?.clogPercent, limits: fixed(L(0, 100, null, null, 60, 80)), wem: WEM_ON }],
  },
  {
    id: "co2Days", service: "co2", name: "CO2 left", label: "CO2", title: "Left", scene: true, graphPeriod: "2d",
    // analog: the cylinder pressure alone, + bubbles while CO2 is supplied
    modes: { analog: ["pressure", "bubbles"], digital: ["pressure", "main", "bubbles"], graph: ["pressure", "supply", "bubbles"] },
    values: [
      { key: "main", unit: "days", decimals: 0, module: "co2", roles: ["cylinder-pressure"], read: (s) => s.co2?.daysLeft, limits: fixed(L(0, 120, 10, 25, null, null)), wem: WEM_OFF, staleMin: null },
      // the storage's warning / error - checked by the CO2 process (co2.ts)
      // the scale: the cylinder's minimum and full working pressure (Service -> Profile -> CO2)
      {
        key: "pressure", title: "Cylinder", unit: "bar", decimals: 1, module: "co2", roles: ["cylinder-pressure"], read: (s) => s.co2?.storageBar, limits: fixed(L(0, 35, 3, 6, null, null)), wem: WEM_OFF, checkedBy: "co2",
        scale: (s) => ({ min: s.equipment.co2MinBar, max: s.equipment.co2FullBar }),
      },
      { key: "supply", title: "Supply", unit: "", decimals: 0, module: "co2", roles: ["co2-valve"], onoff: true, device: "co2", read: (s) => on(s.co2?.valveOpen) },
      // the band the CO2 process checks while the valve is open and settled (co2.ts)
      {
        key: "bubbles", title: "Bubbles", unit: "/min", decimals: 0, module: "co2", roles: ["bubble-counter"], read: (s) => s.co2?.bubblesPerMin, wem: WEM_OFF, shownWhen: "supply",
        limits: fixed(L(0, 150, 20, 40, 80, 120)),
        checkedBy: "co2",
      },
    ],
  },
  // Fresh-water supply pressure at the filter inlet (AQUARIUM V3.png,
  // 2026-10-10: the three cartridges carry their own liters and days -
  // sampleExtras / liveModel - the gauge keeps only the pressure).
  {
    id: "supply", service: "waterExchange", name: "Supply pressure", label: "Supply", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "bar", decimals: 1, module: "control", roles: ["fresh-water-pressure"], read: (s) => s.control?.supplyBar, limits: fixed(L(0, 6, 1, 1.5, 4.5, 5.5)), wem: WEM_OFF }],
  },
  // Water quality row of the scene (2026-10-10).
  {
    id: "no3", name: "Nitrate", label: "NO3", scene: true, graphPeriod: "1w",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "mg/L", decimals: 1, module: "waterQuality", roles: ["nitrate"], read: (s) => s.waterQuality?.no3, limits: fixed(L(0, 80, null, 5, 40, 60)), wem: WEM_ON }],
  },
  {
    id: "nh4", name: "Ammonium", label: "NH4", scene: true, graphPeriod: "1w",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "mg/L", decimals: 3, module: "waterQuality", roles: ["ammonium"], read: (s) => s.waterQuality?.nh4, limits: fixed(L(0, 1, null, null, 0.1, 0.5)), wem: WEM_ON }],
  },
  // Not on the scene - History, Configuration, Service.
  {
    id: "roomTemp", name: "Room temperature", label: "Room", scene: false, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "°C", decimals: 1, module: "control", roles: ["room-temperature"], read: (s) => s.control?.roomTemp, limits: fixed(L(10, 35, null, 16, 28, null)), wem: WEM_OFF }],
  },
];

export interface ValueSettings {
  limits: Limits;
  // the target where it is the gauge's own (targets.ts kind "gauge");
  // a service's target lives in its controller's settings
  target: number | null;
  // tolerance around a target that has no controller hysteresis (flow)
  hysteresis: number | null;
  wem: { warning: number | null; error: number | null };
  // a reading older than this is stale - the sensor counts as failed
  // (null - not checked)
  staleMin: number | null;
  // the "off target" alert: a warning when the value stays outside
  // target +/- hysteresis longer than `afterMin`
  offTarget: { notify: boolean; afterMin: number };
}

// Stale-reading defaults by module, minutes: the control and CO2 sensors
// report every few seconds, the water quality probes less often.
const STALE_MIN: Record<Module, number | null> = { control: 10, co2: 10, waterQuality: 30, dosing: 60, light: 10 };
const OFF_TARGET = { notify: true, afterMin: 60 };

/** A value's stale-reading limit, minutes (null - not checked). */
export function staleMinOf(config: Record<string, any> | undefined, g: GaugeDef, v: ValueDef): number | null {
  const saved = config?.[`${g.id}.${v.key}`] ?? {};
  return saved.staleMin !== undefined ? saved.staleMin : v.staleMin !== undefined ? v.staleMin : STALE_MIN[v.module];
}

/**
 * The stale-reading limit, ms, of a sensor by its device role - the
 * first measured value it feeds (null - not checked / no such value).
 */
export function staleMsOfRole(config: Record<string, any> | undefined, role: string): number | null {
  for (const g of GAUGE_DEFS) {
    const v = g.values.find((x) => !x.onoff && (x.roles ?? []).includes(role));
    if (v) {
      const min = staleMinOf(config, g, v);
      return min == null ? null : min * 60_000;
    }
  }
  return null;
}

/** The settings fields stored per value (`gauges["<id>.<key>"]`). */
export const SETTING_KEYS = ["limits", "target", "hysteresis", "wem", "staleMin", "offTarget"] as const;

/** A value's settings: the base process's `gauges["<id>.<key>"]` over the defaults. */
export function gaugeSettings(config: Record<string, any> | undefined, g: GaugeDef, v: ValueDef, s: AquariumSnapshot): ValueSettings {
  const saved = config?.[`${g.id}.${v.key}`] ?? {};
  const base = v.limits ? v.limits(s) : L(0, 1, null, null, null, null);
  return {
    limits: { ...base, ...(saved.limits ?? {}), ...(v.scale && s ? v.scale(s) : {}) },
    target: saved.target ?? null,
    hysteresis: saved.hysteresis ?? null,
    wem: { ...(v.wem ?? WEM_OFF), ...(saved.wem ?? {}) },
    staleMin: staleMinOf(config, g, v),
    offTarget: { ...OFF_TARGET, ...(saved.offTarget ?? {}) },
  };
}

/**
 * A value's limits as set - the base process's `gauges` config over the
 * defaults - for a process that checks the value itself (`checkedBy`; fixed
 * default limits only). null - no such value.
 */
export function valueLimits(gaugeConfig: Record<string, any> | undefined, gaugeId: string, key: string): Limits | null {
  const g = GAUGE_DEFS.find((x) => x.id === gaugeId);
  const v = g?.values.find((x) => x.key === key);
  if (!g || !v) return null;
  return gaugeSettings(gaugeConfig, g, v, null as unknown as AquariumSnapshot).limits;
}

export function moduleInstalled(s: AquariumSnapshot, m: Module): boolean {
  return s[m] !== null && s[m] !== undefined;
}

/** A device role is missing: switched off, or not on any of the aquarium's nodes. */
export function roleMissing(s: AquariumSnapshot, role: string): boolean {
  return (
    s.disabledRoles.includes(role) ||
    (s.absentRoles ?? []).includes(role) ||
    (s.installedRoles !== null && !s.installedRoles.includes(role))
  );
}

/**
 * A device role the aquarium has on its nodes - in use or switched off in
 * Service -> Devices (its settings still apply), not one the profile says
 * isn't there.
 */
export function roleRegistered(s: AquariumSnapshot, role: string): boolean {
  if ((s.absentRoles ?? []).includes(role)) return false;
  return !roleMissing(s, role) || s.disabledRoles.includes(role);
}

/** A value is there when its module is and none of its devices is missing. */
export function valueInstalled(s: AquariumSnapshot, v: Pick<ValueDef, "module" | "roles" | "available">): boolean {
  return moduleInstalled(s, v.module) && !(v.roles ?? []).some((r) => roleMissing(s, r)) && (!v.available || v.available(s));
}

export function zoneOf(value: number, l: Limits): "ok" | "warning" | "error" {
  if ((l.errLow != null && value < l.errLow) || (l.errHigh != null && value > l.errHigh)) return "error";
  if ((l.warnLow != null && value < l.warnLow) || (l.warnHigh != null && value > l.warnHigh)) return "warning";
  return "ok";
}

/** Every value of every gauge now, as `"<gauge>.<value>"` -> number (history sample). */
export function sampleValues(s: AquariumSnapshot): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of GAUGE_DEFS) {
    for (const v of g.values) {
      if (!valueInstalled(s, v)) continue;
      const x = v.read(s);
      if (typeof x === "number" && Number.isFinite(x)) out[`${g.id}.${v.key}`] = x;
    }
  }
  return out;
}

// Module -> its process kind and node type.
export const MODULES: Record<Exclude<Module, "control">, { kind: string; nodeType: string }> = {
  co2: { kind: "aquarium-co2-control", nodeType: "aquarium-co2-control" },
  waterQuality: { kind: "aquarium-water-quality", nodeType: "aquarium-water-quality" },
  dosing: { kind: "aquarium-nutrient-dosing", nodeType: "aquarium-nutrient-dosing" },
  light: { kind: "aquarium-light-control", nodeType: "aquarium-light-control" },
};

/**
 * The aquarium's snapshot from plain lists (by id, never by name): the
 * aquarium = its Aquarium Control node; a module = a node attached to it
 * (`parent_id`) of the module's type, and that node's process. Used by
 * the base process and the dashboard alike. `controlMetrics` overrides
 * the control process's (published) metrics with fresher ones.
 */
export function snapshotFrom(
  aquariumNodeId: number,
  nodes: { id: number; type: string; parent_id: number | null }[],
  processes: { kind: string; node_id: number | null; metrics?: any; config?: any }[],
  controlMetrics?: any,
): AquariumSnapshot {
  const control = processes.find((p) => p.kind === "aquarium-control" && p.node_id === aquariumNodeId);
  const moduleMetrics = (m: keyof typeof MODULES) => {
    const node = nodes.find((n) => n.parent_id === aquariumNodeId && n.type === MODULES[m].nodeType);
    if (!node) return null;
    return processes.find((p) => p.kind === MODULES[m].kind && p.node_id === node.id)?.metrics ?? {};
  };
  const cfg = control?.config ?? {};
  return {
    control: controlMetrics ?? control?.metrics ?? null,
    co2: moduleMetrics("co2"),
    waterQuality: moduleMetrics("waterQuality"),
    dosing: moduleMetrics("dosing"),
    light: moduleMetrics("light"),
    equipment: { ...DEFAULT_EQUIPMENT, ...(cfg.equipment ?? {}) },
    waterChangeDailyPercent: cfg.waterChange?.dailyPercent ?? 10,
    disabledRoles: cfg.disabledRoles ?? [],
    absentRoles: profileAbsentRoles(cfg),
    loopFilter: hasLoopFilter(cfg),
    installedRoles: Array.isArray(control?.metrics?.installedRoles) ? control.metrics.installedRoles : null,
  };
}

/**
 * History keys beyond the gauges' own (sampleValues): bottle levels,
 * fresh-water cartridges' share left, dosing-pump / UV activity, for the
 * History tab.
 */
export function sampleExtras(s: AquariumSnapshot): Record<string, number> {
  const out: Record<string, number> = {};
  (s.dosing?.channels ?? []).forEach((c: any, i: number) => {
    if (typeof c?.percent === "number") out[`bottle${i + 1}.level`] = c.percent;
  });
  if (s.dosing) {
    for (let i = 0; i < 5; i++) out[`pump${i + 1}.on`] = s.dosing.running?.channel === i ? 1 : 0;
  }
  (s.control?.cartridges ?? []).forEach((c: any, i: number) => {
    if (typeof c?.percent === "number") out[`cartridge${i + 1}.level`] = c.percent;
  });
  if (s.control) out["uv.on"] = s.control.uvOn ? 1 : 0;
  return out;
}
