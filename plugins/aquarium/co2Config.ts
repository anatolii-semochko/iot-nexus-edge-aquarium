/**
 * aquarium-co2-control settings: defaults and merge (AGENTS_TO_DO.md
 * 2026-10-09, answers 15-18, P1-P3, T4) - shared by the process (co2.ts)
 * and its settings UI.
 *
 * Modes:
 * - schedule - valve open for the whole CO2 window;
 * - ph - hold pH between `ph.closeBelow` and `ph.openAbove`;
 * - phDrop (default) - the target is the morning baseline pH minus
 *   `phDrop.drop` (1.0 ~ 30 mg/L CO2). The baseline is measured each day
 *   just before the window opens (the water is degassed after the night),
 *   so the target doesn't depend on KH-test errors. A missed morning (the
 *   system was down) uses the last baseline up to 3 days old;
 * - co2 - target CO2 mg/L, turned into a pH target through the latest KH
 *   manual test (CO2 = 3 KH 10^(7-pH)).
 * Never any CO2 in the dark: the window is the light period
 * (`window.startBeforeLightMin` .. `window.stopBeforeLightEndMin`), or
 * `window.schedule` without a light. A failed pH sensor falls back to
 * schedule mode.
 */
import { configSchema, type ConfigRules } from "./configSchema.ts";

export const DEFAULT_CO2_CONFIG = {
  mode: "phDrop",
  window: { startBeforeLightMin: 60, stopBeforeLightEndMin: 60, schedule: [{ on: "09:00", off: "19:00" }] },
  ph: { openAbove: 6.7, closeBelow: 6.6 },
  // baselineMaxAgeDays - a missed morning uses the last baseline up to this old
  phDrop: { drop: 1.0, hysteresis: 0.05, baselineMaxAgeDays: 3 },
  co2: { targetMgL: 30, hysteresis: 0.05, khFallback: 4 },
  safety: { phMin: 6.2, o2Min: 70, stopOnNoFlow: true, stopOnLowLevel: true },
  // bubbles per minute: their band is the Bubbles gauge's zones (Service
  // -> Settings, gauges.ts); checked only after `settleSeconds` - bubbles
  // follow the valve slowly
  bubbles: { settleSeconds: 120 },
  // the storage: its warning / error - the Cylinder gauge's zones (bar);
  // the days left from the pressure trend of the last `trendDays` days
  // `refillBar` - the pressure up this much within half an hour is a refill
  storage: { trendDays: 7, refillBar: 1 },
  leaseSeconds: 60,
};

export type Co2Config = typeof DEFAULT_CO2_CONFIG;

// The fields' rules (configSchema.ts - the server checks edits, the UI takes its limits).
export const CO2_CONFIG_RULES: ConfigRules = {
  mode: { enum: ["schedule", "ph", "phDrop", "co2"] },
  "window.startBeforeLightMin": { min: 0, max: 240 },
  "window.stopBeforeLightEndMin": { min: 0, max: 240 },
  "window.schedule[].on": { time: true },
  "window.schedule[].off": { time: true },
  "ph.openAbove": { min: 4, max: 9 },
  "ph.closeBelow": { min: 4, max: 9 },
  "phDrop.drop": { min: 0, max: 3 },
  "phDrop.hysteresis": { min: 0, max: 1 },
  "phDrop.baselineMaxAgeDays": { min: 1, max: 30, integer: true },
  "co2.targetMgL": { min: 0, max: 100 },
  "co2.hysteresis": { min: 0, max: 1 },
  "co2.khFallback": { min: 0, max: 30 },
  "safety.phMin": { min: 4, max: 9 },
  "safety.o2Min": { min: 0, max: 200 },
  "bubbles.settleSeconds": { min: 0, max: 3600 },
  "storage.trendDays": { min: 1, max: 60, integer: true },
  "storage.refillBar": { min: 0 },
  leaseSeconds: { min: 10, max: 600 },
};

export const CO2_CONFIG_SCHEMA = configSchema(DEFAULT_CO2_CONFIG, CO2_CONFIG_RULES, {
  title: "Aquarium CO2 config",
  description: "CO2 injection: mode, window, pH / CO2 targets, safety, storage",
});

export function withCo2Defaults(config: Record<string, any>): Co2Config {
  const out: Record<string, unknown> = {};
  for (const [key, defaults] of Object.entries(DEFAULT_CO2_CONFIG)) {
    out[key] =
      typeof defaults === "object" && defaults !== null ? { ...defaults, ...(config[key] ?? {}) } : (config[key] ?? defaults);
  }
  return out as Co2Config;
}

/** pH that corresponds to a CO2 concentration at a KH (dKH). */
export const phForCo2 = (co2MgL: number, kh: number) => 7 + Math.log10((3 * kh) / co2MgL);
