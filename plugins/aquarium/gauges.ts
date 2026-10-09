/**
 * The aquarium's measured values ("gauges") - ONE definition shared by the
 * dashboard (scene gauges, History, Configuration tab), the base process
 * (zone WEM, the per-minute history sample) and the Water Quality node's
 * LEDs (AGENTS_TO_DO.md 2026-10-09). Each value says which module's
 * process metrics it comes from; a value whose module isn't installed
 * has no reading and its gauge shows as "not added".
 *
 * Settings per value - limits, target, WEM levels - live in the base
 * process's config `gauges["<gauge>.<value>"]` (edited by the gauge gear
 * and the Configuration tab); `gaugeSettings` merges them over the
 * defaults below. One place for a value's limits: module processes don't
 * keep their own copies.
 */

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
  equipment: { volumeL: number; pumpMaxLph: number; cartridgeL: number };
  waterChangeDailyPercent: number;
}

export interface ValueDef {
  key: string; // "main" or an extra key
  title?: string;
  unit: string;
  decimals: number;
  module: Module;
  read: (s: AquariumSnapshot) => number | null | undefined;
  limits?: (s: AquariumSnapshot) => Limits;
  onoff?: boolean; // an on/off activity (drawn as a strip, no zones)
  device?: string; // the scene device whose on/off this is
  steps?: boolean;
  wem?: { warning: number | null; error: number | null };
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
}

const L = (min: number, max: number, errLow: number | null, warnLow: number | null, warnHigh: number | null, errHigh: number | null): Limits => ({
  min, max, errLow, warnLow, warnHigh, errHigh,
});
const fixed = (l: Limits) => () => l;
const on = (b: unknown) => (b === true ? 1 : b === false ? 0 : null);
const WEM_ON = { warning: 1, error: 1 };
const WEM_OFF = { warning: null, error: null };

const dailyWaterL = (s: AquariumSnapshot) => (s.equipment.volumeL * s.waterChangeDailyPercent) / 100;

export const GAUGE_DEFS: GaugeDef[] = [
  {
    id: "temp", name: "Temperature", label: "Temp", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "heating"] },
    values: [
      { key: "main", unit: "°C", decimals: 1, module: "control", read: (s) => s.control?.waterTemp, limits: fixed(L(18, 34, 22, 24, 28, 30)), wem: WEM_ON },
      { key: "heating", title: "Heater", unit: "", decimals: 0, module: "control", onoff: true, device: "heater", read: (s) => on(s.control?.heaterOn) },
    ],
  },
  {
    id: "ec", name: "Conductivity", label: "EC", scene: true, graphPeriod: "1w",
    modes: { analog: ["main"], digital: ["main", "tds"], graph: ["main"] },
    values: [
      { key: "main", unit: "µS/cm", decimals: 0, module: "waterQuality", read: (s) => s.waterQuality?.ec, limits: fixed(L(0, 1500, null, 150, 800, 1200)), wem: WEM_ON },
      { key: "tds", title: "TDS", unit: "ppm", decimals: 0, module: "waterQuality", read: (s) => s.waterQuality?.tds, limits: fixed(L(0, 1000, null, null, null, null)), wem: WEM_OFF },
    ],
  },
  {
    id: "o2", name: "Oxygen", label: "O2", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "aeration"] },
    values: [
      // the agreed O2 zones (red < 50 < yellow < 70 < green < 110 < yellow < 130 < red)
      { key: "main", unit: "%", decimals: 0, module: "waterQuality", read: (s) => s.waterQuality?.o2, limits: fixed(L(30, 150, 50, 70, 110, 130)), wem: WEM_ON },
      { key: "aeration", title: "Compressor", unit: "", decimals: 0, module: "control", onoff: true, device: "airPump", read: (s) => on(s.control?.aerationOn) },
    ],
  },
  {
    id: "ph", name: "pH", label: "pH", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main", "supply"] },
    values: [
      { key: "main", unit: "", decimals: 2, module: "co2", read: (s) => s.co2?.ph, limits: fixed(L(5.5, 8.5, 6.2, 6.4, 7.8, 8.2)), wem: WEM_ON },
      { key: "supply", title: "CO2", unit: "", decimals: 0, module: "co2", onoff: true, device: "co2", read: (s) => on(s.co2?.valveOpen) },
    ],
  },
  {
    id: "flow", name: "Flow", label: "Flow", scene: true, graphPeriod: "2d",
    modes: { analog: ["main", "power"], digital: ["main", "power"], graph: ["main", "power"] },
    values: [
      {
        key: "main", unit: "l/h", decimals: 0, module: "control", read: (s) => s.control?.flowLph, wem: WEM_ON,
        limits: (s) => {
          const target = s.control?.targetFlowLph ?? 1500;
          return L(0, s.equipment.pumpMaxLph, Math.round(target * 0.5), Math.round(target * 0.8), null, null);
        },
      },
      { key: "power", title: "Power", unit: "%", decimals: 0, module: "control", read: (s) => s.control?.pumpPower, limits: fixed(L(0, 100, null, null, 90, 99)), wem: WEM_OFF },
    ],
  },
  {
    id: "clogging", name: "Bio-filter clogging", label: "Clogging", scene: true, graphPeriod: "1y",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "%", decimals: 0, module: "control", read: (s) => s.control?.clogPercent, limits: fixed(L(0, 100, null, null, 60, 80)), wem: WEM_ON }],
  },
  {
    id: "co2Days", name: "CO2 left", label: "CO2", title: "Left", scene: true, graphPeriod: "2d",
    modes: { analog: ["main"], digital: ["pressure", "main"], graph: ["pressure", "supply"] },
    values: [
      { key: "main", unit: "days", decimals: 0, module: "co2", read: (s) => s.co2?.daysLeft, limits: fixed(L(0, 120, 10, 25, null, null)), wem: WEM_OFF },
      { key: "pressure", title: "Cylinder", unit: "bar", decimals: 1, module: "co2", read: (s) => s.co2?.storageBar, limits: fixed(L(0, 35, 3, 6, null, null)), wem: WEM_OFF },
      { key: "supply", title: "Supply", unit: "", decimals: 0, module: "co2", onoff: true, device: "co2", read: (s) => on(s.co2?.valveOpen) },
    ],
  },
  {
    id: "filterDays", name: "Filter service in", label: "Filter", title: "Service", scene: true, graphPeriod: "1y",
    modes: { analog: ["main", "pressure"], digital: ["liters", "main", "pressure"], graph: ["liters"] },
    values: [
      {
        key: "main", unit: "days", decimals: 0, module: "control", wem: WEM_OFF,
        read: (s) => {
          const left = s.control?.cartridgeLeftL;
          const daily = dailyWaterL(s);
          return typeof left === "number" && daily > 0 ? Math.max(0, Math.floor(left / daily)) : null;
        },
        limits: (s) => {
          const daily = dailyWaterL(s);
          const full = daily > 0 ? Math.ceil(s.equipment.cartridgeL / daily) : 180;
          return L(0, full, Math.round(full * 0.05), Math.round(full * 0.15), null, null);
        },
      },
      {
        key: "liters", title: "Left", unit: "L", decimals: 0, module: "control", read: (s) => s.control?.cartridgeLeftL, wem: WEM_OFF,
        limits: (s) => L(0, s.equipment.cartridgeL, Math.round(s.equipment.cartridgeL * 0.05), Math.round(s.equipment.cartridgeL * 0.15), null, null),
      },
      { key: "pressure", title: "Supply", unit: "bar", decimals: 1, module: "control", read: (s) => s.control?.supplyBar, limits: fixed(L(0, 6, 1, 1.5, 4.5, 5.5)), wem: WEM_OFF },
    ],
  },
  // Not on the scene - History, Configuration, Service.
  {
    id: "no3", name: "Nitrate", label: "NO3", scene: false, graphPeriod: "1w",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "mg/L", decimals: 1, module: "waterQuality", read: (s) => s.waterQuality?.no3, limits: fixed(L(0, 80, null, 5, 40, 60)), wem: WEM_ON }],
  },
  {
    id: "nh4", name: "Ammonium", label: "NH4", scene: false, graphPeriod: "1w",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "mg/L", decimals: 3, module: "waterQuality", read: (s) => s.waterQuality?.nh4, limits: fixed(L(0, 1, null, null, 0.1, 0.5)), wem: WEM_ON }],
  },
  {
    id: "roomTemp", name: "Room temperature", label: "Room", scene: false, graphPeriod: "2d",
    modes: { analog: ["main"], graph: ["main"] },
    values: [{ key: "main", unit: "°C", decimals: 1, module: "control", read: (s) => s.control?.roomTemp, limits: fixed(L(10, 35, null, 16, 28, null)), wem: WEM_OFF }],
  },
];

export interface ValueSettings {
  limits: Limits;
  target: number | null;
  wem: { warning: number | null; error: number | null };
}

/** A value's settings: the base process's `gauges["<id>.<key>"]` over the defaults. */
export function gaugeSettings(config: Record<string, any> | undefined, g: GaugeDef, v: ValueDef, s: AquariumSnapshot): ValueSettings {
  const saved = config?.[`${g.id}.${v.key}`] ?? {};
  const base = v.limits ? v.limits(s) : L(0, 1, null, null, null, null);
  return {
    limits: { ...base, ...(saved.limits ?? {}) },
    target: saved.target ?? null,
    wem: { ...(v.wem ?? WEM_OFF), ...(saved.wem ?? {}) },
  };
}

export function moduleInstalled(s: AquariumSnapshot, m: Module): boolean {
  return s[m] !== null && s[m] !== undefined;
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
      if (!moduleInstalled(s, v.module)) continue;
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
    equipment: { volumeL: 450, pumpMaxLph: 2400, cartridgeL: 2000, ...(cfg.equipment ?? {}) },
    waterChangeDailyPercent: cfg.waterChange?.dailyPercent ?? 10,
  };
}

/**
 * History keys beyond the gauges' own (sampleValues): bottle levels and
 * dosing-pump / UV activity, for the History tab.
 */
export function sampleExtras(s: AquariumSnapshot): Record<string, number> {
  const out: Record<string, number> = {};
  (s.dosing?.channels ?? []).forEach((c: any, i: number) => {
    if (typeof c?.percent === "number") out[`bottle${i + 1}.level`] = c.percent;
  });
  if (s.dosing) {
    for (let i = 0; i < 5; i++) out[`pump${i + 1}.on`] = s.dosing.running?.channel === i ? 1 : 0;
  }
  if (s.control) out["uv.on"] = s.control.uvOn ? 1 : 0;
  return out;
}
