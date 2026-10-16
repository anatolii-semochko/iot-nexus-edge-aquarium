/**
 * The aquarium's safety rules (AGENTS_TO_DO.md 2026-10-12, Service ->
 * System): a measured condition -> what it does to a service. A parent
 * (services.ts) is "I need service X running"; a safety rule is "when
 * this is measured, stop / force that service" - kept apart.
 *
 * This catalogue maps the rules the processes already enforce onto their
 * settings: every switchable cell and every threshold is bound to the
 * config field the process reads (control / CO2 process config), so the
 * matrix edits the real behaviour. A `fixed` cell is built into the
 * process - shown with a lock, not switchable (its threshold may still be
 * set). Next step (the logic step): one shared evaluator over this
 * catalogue instead of the per-process code.
 */

import { INTERNAL_FILTER_IDS } from "./services.ts";

export type ConfigOwner = "control" | "co2" | "dosing" | "waterQuality" | "light";
export interface Binding {
  owner: ConfigOwner;
  path: string[]; // inside that process's config
}
export type Action = "stop" | "force" | "error";

export interface SafetyCell {
  service: string; // services.ts id
  action: Action;
  bind?: Binding; // switchable - the boolean it is
  fixed?: boolean; // built in, always on
}

export interface SafetyRule {
  id: string;
  name: string;
  hint: string;
  // the device role the condition is measured by (the rule is shown only with it)
  role: string;
  threshold?: { bind: Binding; unit: string; label: string; step?: number; min?: number };
  cells: SafetyCell[];
}

const ctl = (...path: string[]): Binding => ({ owner: "control", path });
const co2 = (...path: string[]): Binding => ({ owner: "co2", path });
const dosing = (...path: string[]): Binding => ({ owner: "dosing", path });

export const SAFETY_RULES: SafetyRule[] = [
  {
    id: "lowLevel",
    name: "Low water level",
    hint: "The low level switch is dry - the pump may run dry, the heater out of water.",
    role: "level-low",
    cells: [
      { service: "filtration", action: "stop", bind: ctl("lowLevel", "pump") },
      { service: "heating", action: "stop", bind: ctl("heater", "stopOnLowLevel") },
      { service: "waterExchange", action: "stop", bind: ctl("lowLevel", "waterChange") },
      { service: "co2", action: "stop", bind: co2("safety", "stopOnLowLevel") },
      { service: "nutrition", action: "stop", bind: ctl("lowLevel", "dosing") },
      { service: "uv", action: "stop", bind: ctl("lowLevel", "uv") },
      // the internal filters' pumps (one switch for all)
      ...INTERNAL_FILTER_IDS.map((service) => ({ service, action: "stop" as Action, bind: ctl("lowLevel", "internalFilters") })),
    ],
  },
  {
    id: "overflow",
    name: "Overflow",
    hint: "The high level switch is wet - no more fresh water.",
    role: "level-high",
    cells: [{ service: "waterExchange", action: "stop", fixed: true }],
  },
  {
    id: "noFlow",
    name: "No circulation flow",
    hint: "The flow meter shows less than this - a flow-through heater or CO2 reactor without water.",
    role: "circulation-flow",
    threshold: { bind: ctl("safety", "noFlowLph"), unit: "l/h", label: "<", min: 0 },
    cells: [
      { service: "heating", action: "stop", bind: ctl("heater", "stopOnNoFlow") },
      { service: "co2", action: "stop", bind: co2("safety", "stopOnNoFlow") },
    ],
  },
  {
    id: "o2Emergency",
    name: "O2 critically low",
    hint: "Fish safety: aeration runs whatever its mode or schedule.",
    role: "do-saturation",
    threshold: { bind: ctl("aeration", "o2Emergency"), unit: "%", label: "<", min: 0 },
    cells: [{ service: "aeration", action: "force", fixed: true }],
  },
  {
    id: "o2Low",
    name: "O2 low for CO2",
    hint: "No CO2 into water short of oxygen.",
    role: "do-saturation",
    threshold: { bind: co2("safety", "o2Min"), unit: "%", label: "<", min: 0 },
    cells: [{ service: "co2", action: "stop", fixed: true }],
  },
  {
    id: "phLow",
    name: "pH too low",
    hint: "Too much CO2 - the valve closes.",
    role: "ph",
    threshold: { bind: co2("safety", "phMin"), unit: "pH", label: "<", step: 0.05 },
    cells: [{ service: "co2", action: "stop", fixed: true }],
  },
  {
    id: "overheat",
    name: "Overheating",
    hint: "The water is warmer than the heater's off point by more than this - an error (a stuck heater relay, a hot room).",
    role: "water-temperature",
    threshold: { bind: ctl("safety", "overheatC"), unit: "°C over off", label: ">", step: 0.5, min: 0 },
    cells: [{ service: "heating", action: "error", fixed: true }],
  },
  {
    id: "tempSensor",
    name: "Water temperature sensor failed",
    hint: "No reading - the heater stays off.",
    role: "water-temperature",
    cells: [{ service: "heating", action: "stop", fixed: true }],
  },
];

/**
 * Tuning values that were constants in the processes (Service -> System,
 * Advanced) - each bound to its config field.
 */
export const SAFETY_ADVANCED: { id: string; label: string; hint: string; unit: string; bind: Binding; step?: number; role?: string; module?: string }[] = [
  { id: "clogStep", label: "Filtration: clogging step", hint: "Clogging changing this much within minutes is a changed water path (the optional filter switched), not clogging.", unit: "%", bind: ctl("safety", "clogStepPercent"), role: "circulation-flow" },
  { id: "noProgress", label: "Water change: no meter progress", hint: "A dose stops when the meter hasn't moved this long with the valve open.", unit: "s", bind: ctl("waterChange", "noProgressS"), role: "fresh-water-valve" },
  { id: "leakLiters", label: "Water change: leak volume", hint: "Fresh water through the closed valve that counts as a leak...", unit: "L", bind: ctl("waterChange", "leakLiters"), step: 0.1, role: "fresh-water-valve" },
  { id: "leakWindow", label: "Water change: leak window", hint: "...within this time.", unit: "min", bind: ctl("waterChange", "leakWindowMin"), role: "fresh-water-valve" },
  { id: "catchUp", label: "Fertilizers: catch-up window", hint: "A dose missed while the system was down is given within this, else skipped.", unit: "min", bind: dosing("timing", "catchUpMin"), module: "dosing" },
  { id: "baselineAge", label: "CO2: oldest morning pH baseline", hint: "A missed morning uses the last baseline up to this old.", unit: "days", bind: co2("phDrop", "baselineMaxAgeDays"), module: "co2" },
  { id: "bubbleSettle", label: "CO2: bubble settle time", hint: "Bubbles follow the valve slowly - the bubble band is checked only this long after it opens (a leak - twice as long after it closes).", unit: "s", bind: co2("bubbles", "settleSeconds"), role: "bubble-counter", module: "co2" },
  { id: "storageTrend", label: "CO2: days-left trend", hint: "The days left come from the cylinder pressure's fall over this many days.", unit: "days", bind: co2("storage", "trendDays"), role: "cylinder-pressure", module: "co2" },
  { id: "refillStep", label: "CO2: a refill is a rise of", hint: "The cylinder pressure up this much within half an hour counts as a refill - the days left restart from it.", unit: "bar", bind: co2("storage", "refillBar"), role: "cylinder-pressure", module: "co2", step: 0.1 },
  { id: "valveLease", label: "CO2: valve lease", hint: "The valve is opened for this long and renewed every third of it - a lost orchestrator closes it within one lease.", unit: "s", bind: co2("leaseSeconds"), role: "co2-valve", module: "co2" },
  { id: "checkWarn", label: "Fertilizers: daily check warning", hint: "The bottle's level drop vs. what the pump dispensed - a difference beyond this is a warning...", unit: "%", bind: dosing("check", "warnPercent"), module: "dosing" },
  { id: "checkError", label: "Fertilizers: daily check error", hint: "...beyond this an error (a leak, a wrong pump rate).", unit: "%", bind: dosing("check", "errorPercent"), module: "dosing" },
  { id: "checkMin", label: "Fertilizers: daily check from", hint: "Checked only after this much dispensed since the refill - the level sensor's noise outweighs less.", unit: "ml", bind: dosing("check", "minDispensedMl"), module: "dosing" },
  { id: "currentMin", label: "Fertilizers: pump current min", hint: "Less while dosing - a dry run or no pump.", unit: "mA", bind: dosing("current", "minMa"), module: "dosing" },
  { id: "currentMax", label: "Fertilizers: pump current max", hint: "More while dosing - a jammed pump or a blocked hose.", unit: "mA", bind: dosing("current", "maxMa"), module: "dosing" },
];

/** A value at `path` inside a (merged) config. */
export const readPath = (config: any, path: string[]): any => path.reduce((o, k) => (o == null ? undefined : o[k]), config);

/** The top-level section changes that set `path` to `value` over a merged config. */
export function patchFor(config: any, path: string[], value: unknown): Record<string, unknown> {
  const [section, ...rest] = path;
  // an array stays an array (a path key is then its index)
  const set = (obj: any, keys: string[]): any => {
    if (keys.length === 0) return value;
    const copy = Array.isArray(obj) ? [...obj] : { ...(obj ?? {}) };
    copy[keys[0]] = set(obj?.[keys[0]], keys.slice(1));
    return copy;
  };
  return { [section]: set(config?.[section], rest) };
}
