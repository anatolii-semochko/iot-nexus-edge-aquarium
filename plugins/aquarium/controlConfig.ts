/**
 * aquarium-control settings: defaults and merge (AGENTS_TO_DO.md
 * 2026-10-09) - shared by the process (control.ts) and its settings UI,
 * so both always agree on what an unset field means. Each top-level
 * section merges over its defaults key by key.
 */

import { DEFAULT_SERVICES } from "./services.ts";
import { configSchema, type ConfigRules } from "./configSchema.ts";

export const DEFAULT_CONTROL_CONFIG = {
  // the aquarium's services - ON/OFF, parents, filtration/heating
  // schedules (services.ts; merge them with withServiceDefaults)
  services: DEFAULT_SERVICES,
  heater: { onBelow: 24.8, offAbove: 25.2, stopOnNoFlow: true, stopOnLowLevel: true },
  // Safety thresholds shared by the processes (Service -> System,
  // safety.ts): below `noFlowLph` the circulation counts as stopped (the
  // heater's and CO2's "no flow" rules); the water more than `overheatC`
  // above the heater's off point is an error.
  // `clogStepPercent` - the clogging changing this much within a few
  // minutes is a step, not clogging: the water's path changed (the
  // optional filter switched in / out by hand, a valve)
  safety: { noFlowLph: 100, overheatC: 2, clogStepPercent: 15 },
  pump: { targetFlowLph: 1500, calibrationMinutes: 3, calibrationLagSeconds: 4 },
  // o2Emergency: below it aeration runs in any mode (T4, fish safety)
  aeration: { mode: "schedule", windows: [{ on: "22:00", off: "07:00" }], o2OnBelow: 85, o2OffAbove: 95, o2Emergency: 70 },
  // noProgressS - a dose stops when the meter hasn't moved this long with
  // the valve open; leak - the meter moving leakLiters within
  // leakWindowMin with the valve closed
  waterChange: {
    dailyPercent: 10,
    times: ["02:00", "08:00", "14:00", "20:00"],
    minSupplyBar: 1,
    expectedLpm: 8,
    noProgressS: 20,
    leakLiters: 0.5,
    leakWindowMin: 10,
  },
  uv: { windows: [{ on: "12:00", off: "14:00" }], lampLifeHours: 9000 },
  // The filters (Service -> Profile, AGENTS_TO_DO.md 2026-10-14/15): one
  // list, 0-4 rows (FilterDef) - null until the profile is saved (then
  // derived from the old mainFilter / optionalFilter fields, filtersOf).
  // At most one external permanent filter (the bio-filter on the
  // circulation loop); external optional ones (in series, with a bypass)
  // - any number, switched in / out together as one pack: the flow has
  // two curves only (the bio-filter alone, with the pack); internal
  // filters (with their own pump) - any number, their parameters not
  // controlled.
  filters: null as FilterDef[] | null, // merged (withControlDefaults): always a list
  // The optional filters' state (the whole pack; not their description):
  // `present` - switched on in Service -> Devices (off = physically out),
  // `inLine` - in line now, not bypassed (switched by hand).
  optionalFilter: { present: true, inLine: false },
  // on low water level, stop: (the heater - heater.stopOnLowLevel)
  lowLevel: { pump: true, dosing: true, waterChange: true, uv: true, internalFilters: true },
  // on water on the floor (the leak sensor) the fresh water always stops; the circulation pump - only if chosen:
  // without it the biofilter starves in hours, with it an external filter's leak goes on
  leak: { pump: false },
  // Fresh-water filter (AQUARIUM V3.png, 2026-10-10): three cartridges,
  // each its own capacity, counter and replacement - like the fertilizer
  // channels. Warning / error when its share left drops to the percents -
  // a cartridge's own (`list[i].warnPercent` / `errorPercent`, Service ->
  // Settings) or these shared ones.
  cartridge: {
    warnPercent: 15,
    errorPercent: 5,
    list: [
      { name: "Mesh", capacityL: 3000 },
      { name: "Pleated", capacityL: 4000 },
      { name: "Carbon", capacityL: 6000 },
    ] as { name: string; capacityL: number; warnPercent?: number; errorPercent?: number }[],
  },
  // Aquarium-wide services (T7/N4): reminder intervals in days (0 = none)
  // and how far a probe may differ from a fresh manual test.
  manualTests: {
    intervalDays: { KH: 7, GH: 14, pH: 7, NO3: 7, NO2: 14, NH4: 7, PO4: 14, Fe: 14 } as Record<string, number>,
    tolerance: { pH: 0.2, NO3: 5, NH4: 0.1 } as Record<string, number>,
  },
  calibration: { intervalDays: { ph: 30, ec: 60, no3: 14, nh4: 14, do: 90 } as Record<string, number> },
  // Signaling (Service -> Settings -> Messages, 2026-10-14): the WEM
  // levels of the message kinds that are not a gauge value's zone
  // (messages.ts - `levels[<kind>] = {warning, error}`, missing = 1, null
  // = no message) and the quiet hours of the modules' buzzers - warnings
  // silent, errors sound from `errorsFromLevel` (a higher level is more
  // critical; core Message Levels say how each level sounds). The
  // processes follow it in the logic step.
  signaling: {
    levels: {} as Record<string, { warning?: number | null; error?: number | null }>,
    quietHours: { enabled: false, on: "22:00", off: "07:00", errorsFromLevel: 1 },
  },
  // Maintenance (Service -> Control's first card, 2026-10-14): the
  // "normal" state of the services (ON/OFF, AUTO) saved by the user, and a
  // running maintenance period - started for `durationMin`, ended by Stop
  // or (the logic step - the control process) when `endsAt` passes: the
  // normal state is restored then. ISO times; null - none.
  maintenance: {
    durationMin: 60,
    normal: null as null | { services: Record<string, boolean>; aerationMode: string; co2Mode: string | null },
    normalSavedAt: null as string | null,
    startedAt: null as string | null,
    endsAt: null as string | null,
  },
};

export type ControlConfig = typeof DEFAULT_CONTROL_CONFIG;

// The fields' rules (configSchema.ts - the server checks edits by them,
// the UI takes its limits from them). Times "HH:MM", 00-24.
export const CONTROL_CONFIG_RULES: ConfigRules = {
  services: { any: true, description: "The services (services.ts): ON/OFF, parents, schedules" },
  "heater.onBelow": { min: 0, max: 40 },
  "heater.offAbove": { min: 0, max: 40 },
  "safety.noFlowLph": { min: 0 },
  "safety.overheatC": { min: 0, max: 10 },
  "safety.clogStepPercent": { min: 1, max: 100 },
  "pump.targetFlowLph": { min: 0 },
  "pump.calibrationMinutes": { min: 1, max: 30, integer: true },
  "pump.calibrationLagSeconds": { min: 0, max: 60 },
  "aeration.mode": { enum: ["schedule", "oxygen"] },
  "aeration.windows[].on": { time: true },
  "aeration.windows[].off": { time: true },
  "aeration.o2OnBelow": { min: 0, max: 200 },
  "aeration.o2OffAbove": { min: 0, max: 200 },
  "aeration.o2Emergency": { min: 0, max: 200 },
  "waterChange.dailyPercent": { min: 0, max: 50 },
  "waterChange.times[]": { time: true },
  "waterChange.minSupplyBar": { min: 0, max: 10 },
  "waterChange.expectedLpm": { min: 0 },
  "waterChange.noProgressS": { min: 1, max: 600 },
  "waterChange.leakLiters": { min: 0 },
  "waterChange.leakWindowMin": { min: 1, max: 1440 },
  "uv.windows[].on": { time: true },
  "uv.windows[].off": { time: true },
  "uv.lampLifeHours": { min: 1 },
  filters: { any: true, description: "The filters (FilterDef list, at most MAX_FILTERS; null - from the old fields)" },
  "cartridge.warnPercent": { min: 0, max: 100 },
  "cartridge.errorPercent": { min: 0, max: 100 },
  "cartridge.list[].capacityL": { min: 1 },
  "cartridge.list[].warnPercent": { min: 0, max: 100 },
  "cartridge.list[].errorPercent": { min: 0, max: 100 },
  "manualTests.intervalDays": { map: true, description: "Reminder interval in days per test (0 - none)" },
  "manualTests.intervalDays{}": { min: 0, max: 365 },
  "manualTests.tolerance": { map: true, description: "How far a probe may differ from a fresh manual test" },
  "manualTests.tolerance{}": { min: 0 },
  "calibration.intervalDays": { map: true, description: "Calibration interval in days per probe (0 - none)" },
  "calibration.intervalDays{}": { min: 0, max: 365 },
  "signaling.levels": { map: true, description: "WEM levels per message kind (messages.ts): {warning, error}, null - not raised" },
  "signaling.levels{}": { any: true },
  "signaling.quietHours.on": { time: true },
  "signaling.quietHours.off": { time: true },
  "signaling.quietHours.errorsFromLevel": { min: 1, integer: true },
  "maintenance.durationMin": { min: 1, max: 1440 },
};

export const CONTROL_CONFIG_SCHEMA = configSchema(DEFAULT_CONTROL_CONFIG, CONTROL_CONFIG_RULES, {
  title: "Aquarium Control config",
  description: "The aquarium's base process: services, heater, pump, aeration, water change, UV, filters, cartridges, tests, signaling, maintenance",
});

// --- filters ----------------------------------------------------------------

export const MAX_FILTERS = 4;
export type FilterEfficiency = "low" | "middle" | "high";
export interface FilterDef {
  // "internal" - in the tank with its own pump; "external" - inline on the
  // circulation loop
  type: "internal" | "external";
  name: string;
  volumeL: number | null;
  // the user's estimate - information (the simulation, statistics)
  efficiency: FilterEfficiency;
  // an external one that may be bypassed (its own flow curve)
  optional: boolean;
}

/** A new filter row. */
export const newFilter = (type: FilterDef["type"] = "internal"): FilterDef => ({ type, name: "", volumeL: null, efficiency: "middle", optional: false });

/** The aquarium's filters from the control config - from the old fields (mainFilter, optionalFilter, biology.biofilterL) before the list was saved. */
export function filtersOf(config: Record<string, any>): FilterDef[] {
  if (Array.isArray(config?.filters)) return config.filters.map((f: Partial<FilterDef>) => ({ ...newFilter(), ...f, optional: f.type === "external" && Boolean(f.optional) }));
  const main = config?.mainFilter ?? {};
  const opt = config?.optionalFilter ?? {};
  return [
    { type: "external", name: main.name ?? "", volumeL: config?.biology?.biofilterL ?? null, efficiency: main.efficiency ?? "middle", optional: false },
    { type: "external", name: opt.name ?? "", volumeL: opt.volumeL ?? null, efficiency: opt.efficiency ?? "middle", optional: true },
  ];
}

/** The bio-filter: the external permanent one. */
export const bioFilterOf = (filters: FilterDef[]) => filters.find((f) => f.type === "external" && !f.optional) ?? null;
/** The optional filters: the external ones with a bypass - one pack, switched in / out together. */
export const optionalFiltersOf = (filters: FilterDef[]) => filters.filter((f) => f.type === "external" && f.optional);
/** How the optional pack is called: its filters' names (or "Optional filter(s)"). */
export function optionalPackName(filters: FilterDef[]): string {
  const pack = optionalFiltersOf(filters);
  const names = pack.map((f) => f.name).filter(Boolean);
  return names.length === pack.length && names.length > 0 ? names.join(" + ") : pack.length > 1 ? "Optional filters" : "Optional filter";
}
/** The internal filters (each with its own pump). */
export const internalFiltersOf = (filters: FilterDef[]) => filters.filter((f) => f.type === "internal");

/** What is wrong with a filter list (empty - fine). */
export function filterProblems(filters: FilterDef[]): string[] {
  const out: string[] = [];
  // none is a bare tank (a bowl, an air-driven sponge) - allowed
  if (filters.length > MAX_FILTERS) out.push(`${MAX_FILTERS} filters at most`);
  if (filters.filter((f) => f.type === "external" && !f.optional).length > 1) out.push("one external permanent filter (the bio-filter) at most");
  return out;
}

/**
 * The equipment the profile says the aquarium doesn't have (Service ->
 * Profile, AGENTS_TO_DO.md 2026-10-16): its device roles count as not
 * installed - for the processes and the dashboard alike - besides the
 * ones switched off in Service -> Devices (`disabledRoles`). No
 * circulation pump (`equipment.circulationPump: false`) - no pump and no
 * flow on its loop.
 */
export function profileAbsentRoles(config: Record<string, any>): string[] {
  return config?.equipment?.circulationPump === false ? ["circulation-pump", "circulation-flow"] : [];
}
/** Every role the aquarium can't use now: switched off or not in its profile. */
export const unavailableRoles = (config: Record<string, any>): string[] => [
  ...new Set([...(config?.disabledRoles ?? []), ...profileAbsentRoles(config)]),
];
/** An external filter is on the circulation loop (its clogging is measured): the bio-filter or the optional pack. */
export const hasLoopFilter = (config: Record<string, any>): boolean =>
  config?.equipment?.circulationPump !== false && filtersOf(config).some((f) => f.type === "external");

/** The optional pack is in the water's path now: there is one, it is switched on and not bypassed. */
export const optionalFilterInLine = (config: Record<string, any>): boolean =>
  optionalFiltersOf(filtersOf(config)).length > 0 && config?.optionalFilter?.present !== false && Boolean(config?.optionalFilter?.inLine);

export function withControlDefaults(config: Record<string, any>): ControlConfig {
  const out: Record<string, unknown> = {};
  for (const [key, defaults] of Object.entries(DEFAULT_CONTROL_CONFIG)) {
    // a list (or an unset one) is taken whole, a section merged key by key
    out[key] = defaults === null || Array.isArray(defaults) || Array.isArray(config[key]) ? (config[key] ?? defaults) : { ...defaults, ...(config[key] ?? {}) };
  }
  // always a list - derived from the old fields until the profile saves one
  out.filters = filtersOf(config);
  return out as ControlConfig;
}
