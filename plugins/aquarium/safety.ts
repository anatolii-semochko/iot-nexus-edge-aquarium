/**
 * The aquarium's safety rules (AGENTS_TO_DO.md 2026-10-12, Service ->
 * System): a measured condition -> what it does to a service. A parent
 * (services.ts) is "I need service X running"; a safety rule is "when
 * this is measured, stop / force that service" - kept apart.
 *
 * Every switchable cell and every threshold is bound to a process config
 * field, so the matrix (Service -> System) edits the real behaviour. A
 * `fixed` cell is always on - shown with a lock, not switchable (its
 * threshold may still be set).
 *
 * ONE evaluator (AGENTS_TO_DO.md 2026-10-16, tech debt 1): each rule's
 * condition (`when`) lives here with it, `evaluateSafety()` decides over
 * the readings and the configs, and the processes only apply the verdict
 * to the services they run (`safetyOf()`) - the matrix and the processes
 * can't drift apart. The base process publishes the verdict
 * (metrics.safety) for the UI and the server.
 */

import { INTERNAL_FILTER_IDS } from "./services.ts";
import { ruleOf, type FieldRule } from "./configSchema.ts";
import { CONTROL_CONFIG_RULES } from "./controlConfig.ts";
import { CO2_CONFIG_RULES } from "./co2Config.ts";
import { DOSING_CONFIG_RULES } from "./dosingConfig.ts";
import { WQ_CONFIG_RULES } from "./wqConfig.ts";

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

/**
 * The readings a rule is decided on, by device role: a number / boolean;
 * null - the sensor is there, no valid reading (failed, stale); absent -
 * no such sensor (or the caller doesn't read it - the rule isn't decided).
 */
export type SafetyInputs = Partial<Record<string, number | boolean | null>>;
/** The configs the bindings point into - each MERGED with its defaults; absent - not known to the caller. */
export type SafetyConfigs = Partial<Record<ConfigOwner, any>>;

export interface SafetyRule {
  id: string;
  name: string;
  hint: string;
  // the device role the condition is measured by (the rule is shown only with it)
  role: string;
  // its limits - the config's field rules (limitsOf)
  threshold?: { bind: Binding; unit: string; label: string; step?: number };
  cells: SafetyCell[];
  // the condition: `value` - the role's reading (null - failed, undefined
  // - no sensor), `threshold` - the bound threshold's value
  when: (value: number | boolean | null | undefined, threshold: number | undefined, configs: SafetyConfigs) => boolean;
}

const below = (value: unknown, threshold: number | undefined) => typeof value === "number" && threshold !== undefined && value < threshold;

const ctl = (...path: string[]): Binding => ({ owner: "control", path });
const co2 = (...path: string[]): Binding => ({ owner: "co2", path });
const dosing = (...path: string[]): Binding => ({ owner: "dosing", path });

export const SAFETY_RULES: SafetyRule[] = [
  {
    id: "lowLevel",
    name: "Low water level",
    hint: "The low level switch is dry - the pump may run dry, the heater out of water.",
    role: "level-low",
    // the switch reads "wet" (true) at the normal level
    when: (v) => v === false,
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
    when: (v) => v === true,
    cells: [{ service: "waterExchange", action: "stop", fixed: true }],
  },
  {
    id: "leak",
    name: "Water on the floor",
    hint: "The leak sensor under the cabinet is wet - a joint, a cracked filter, a hose off. No more fresh water; the pump stops too if switched on here (an external filter leaks while it runs).",
    role: "leak",
    when: (v) => v === true,
    cells: [
      { service: "filtration", action: "stop", bind: ctl("leak", "pump") },
      { service: "waterExchange", action: "stop", fixed: true },
    ],
  },
  {
    id: "noFlow",
    name: "No circulation flow",
    hint: "The flow meter shows less than this - a flow-through heater or CO2 reactor without water.",
    role: "circulation-flow",
    threshold: { bind: ctl("safety", "noFlowLph"), unit: "l/h", label: "<" },
    // a failed meter counts as no flow (a heater / reactor must not run blind); no meter - not decided
    when: (v, t) => v === null || below(v, t),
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
    threshold: { bind: ctl("aeration", "o2Emergency"), unit: "%", label: "<" },
    when: (v, t) => below(v, t),
    cells: [{ service: "aeration", action: "force", fixed: true }],
  },
  {
    id: "o2Low",
    name: "O2 low for CO2",
    hint: "No CO2 into water short of oxygen.",
    role: "do-saturation",
    threshold: { bind: co2("safety", "o2Min"), unit: "%", label: "<" },
    when: (v, t) => below(v, t),
    cells: [{ service: "co2", action: "stop", fixed: true }],
  },
  {
    id: "phLow",
    name: "pH too low",
    hint: "Too much CO2 - the valve closes.",
    role: "ph",
    threshold: { bind: co2("safety", "phMin"), unit: "pH", label: "<", step: 0.05 },
    when: (v, t) => below(v, t),
    cells: [{ service: "co2", action: "stop", fixed: true }],
  },
  {
    id: "overheat",
    name: "Overheating",
    hint: "The water is warmer than the heater's off point by more than this - an error (a stuck heater relay, a hot room).",
    role: "water-temperature",
    threshold: { bind: ctl("safety", "overheatC"), unit: "°C over off", label: ">", step: 0.5 },
    // relative to the heater's off point
    when: (v, t, c) => typeof v === "number" && t !== undefined && c.control !== undefined && v > c.control.heater.offAbove + t,
    cells: [{ service: "heating", action: "error", fixed: true }],
  },
  {
    id: "tempSensor",
    name: "Water temperature sensor failed",
    hint: "No reading - the heater stays off.",
    role: "water-temperature",
    when: (v) => v === null,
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

const RULES: Record<ConfigOwner, Record<string, FieldRule>> = {
  control: CONTROL_CONFIG_RULES,
  co2: CO2_CONFIG_RULES,
  dosing: DOSING_CONFIG_RULES,
  waterQuality: WQ_CONFIG_RULES,
  light: {},
};
/** A bound field's limits - the same rules the server checks edits by (configSchema.ts). */
export const limitsOf = (bind: Binding): FieldRule => ruleOf(RULES[bind.owner], bind.path) ?? {};

/** A value at `path` inside a (merged) config. */
export const readPath = (config: any, path: string[]): any => path.reduce((o, k) => (o == null ? undefined : o[k]), config);

/** What a rule in force does to a service. */
export interface SafetyHit {
  rule: string;
  service: string;
  action: Action;
}
export interface SafetyVerdict {
  // the rules whose condition holds (a rule with every cell switched off included - its condition is still a fact)
  active: string[];
  // what they do - the cells switched on (fixed or bound true)
  hits: SafetyHit[];
}

/**
 * The safety rules over `inputs` and `configs`. A rule is decided only
 * when its role is in `inputs` and its threshold's config is known; a
 * cell - only when its binding's config is known (a process passes the
 * configs of the services it runs).
 */
export function evaluateSafety(inputs: SafetyInputs, configs: SafetyConfigs): SafetyVerdict {
  const active: string[] = [];
  const hits: SafetyHit[] = [];
  for (const rule of SAFETY_RULES) {
    if (!(rule.role in inputs)) continue;
    let threshold: number | undefined;
    if (rule.threshold) {
      const config = configs[rule.threshold.bind.owner];
      if (config === undefined) continue;
      const t = Number(readPath(config, rule.threshold.bind.path));
      if (!Number.isFinite(t)) continue;
      threshold = t;
    }
    if (!rule.when(inputs[rule.role], threshold, configs)) continue;
    active.push(rule.id);
    for (const cell of rule.cells) {
      const on = cell.fixed || (cell.bind !== undefined && configs[cell.bind.owner] !== undefined && Boolean(readPath(configs[cell.bind.owner], cell.bind.path)));
      if (on) hits.push({ rule: rule.id, service: cell.service, action: cell.action });
    }
  }
  return { active, hits };
}

/** The rules (ids, in catalogue order) stopping / forcing / raising an error for `service`. */
export function safetyOf(verdict: SafetyVerdict, service: string): { stop: string[]; force: string[]; error: string[] } {
  const of = (action: Action) => verdict.hits.filter((h) => h.service === service && h.action === action).map((h) => h.rule);
  return { stop: of("stop"), force: of("force"), error: of("error") };
}

/** A rule's name, for a message ("Heater off: low water level"). */
export const ruleName = (id: string): string => SAFETY_RULES.find((r) => r.id === id)?.name ?? id;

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
