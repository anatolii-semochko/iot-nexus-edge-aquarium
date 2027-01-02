/**
 * aquarium-nutrient-dosing settings (AGENTS_TO_DO.md 2026-10-09, answers
 * 20-22, Q1-Q5) - shared by the process (dosing.ts) and its UI.
 *
 * One dose per channel per day, before photosynthesis: at `timing.time`
 * (schedule) or `timing.beforeLightMin` before the attached light comes
 * on (auto, needs a light). Channels are dosed one after another with
 * `pauseSeconds` between them (e.g. Fe and P never mixed at once).
 */
import { configSchema, type ConfigRules } from "./configSchema.ts";

export const CHANNELS = 5;

export const DEFAULT_DOSING_CONFIG = {
  // `mode`: "daily" - dailyMl once a day; "freshWater" - a water conditioner, mlPer100L of the liters the
  // fresh-water meter counted (conditioner.ts), after every water change
  channels: [
    { name: "N", dailyMl: 20, enabled: true, mode: "daily", mlPer100L: 2 },
    { name: "P", dailyMl: 5, enabled: true, mode: "daily", mlPer100L: 2 },
    { name: "K", dailyMl: 10, enabled: true, mode: "daily", mlPer100L: 2 },
    { name: "Fe", dailyMl: 3, enabled: true, mode: "daily", mlPer100L: 2 },
    { name: "Micro", dailyMl: 5, enabled: true, mode: "daily", mlPer100L: 2 },
  ],
  // catchUpMin - a dose missed (the system was down) is caught up within this, else skipped
  timing: { mode: "schedule", time: "09:00", beforeLightMin: 30, catchUpMin: 120 },
  pauseSeconds: 60,
  // daily check (once a day, before the day's dose): the bottle's level
  // drop since the last refill vs. what was dispensed - warning once /
  // error every day (Q5). Not before `minDispensedMl` (the level sensor's
  // few-ml noise would dominate small volumes).
  check: { warnPercent: 5, errorPercent: 10, minDispensedMl: 100 },
  // what is left in a bottle: a warning (refill) / an error (empty soon)
  reserve: { warnPercent: 15, errorPercent: 5 },
  // pump supply current while dosing (Q22) - outside = dry run / jammed
  current: { minMa: 140, maxMa: 240 },
  levelCalibration: { portionMl: 50 },
  pumpCalibration: { pulseSeconds: 30, pauseSeconds: 10 },
};

export type DosingConfig = typeof DEFAULT_DOSING_CONFIG;

// The fields' rules (configSchema.ts - the server checks edits, the UI takes its limits).
export const DOSING_CONFIG_RULES: ConfigRules = {
  "channels[].dailyMl": { min: 0, max: 1000 },
  "channels[].mode": { enum: ["daily", "freshWater"] },
  "channels[].mlPer100L": { min: 0, max: 100 },
  "timing.mode": { enum: ["schedule", "beforeLight"] },
  "timing.time": { time: true },
  "timing.beforeLightMin": { min: 0, max: 600 },
  "timing.catchUpMin": { min: 0, max: 1440 },
  pauseSeconds: { min: 0, max: 3600 },
  "check.warnPercent": { min: 0, max: 100 },
  "check.errorPercent": { min: 0, max: 100 },
  "check.minDispensedMl": { min: 0 },
  "reserve.warnPercent": { min: 0, max: 100 },
  "reserve.errorPercent": { min: 0, max: 100 },
  "current.minMa": { min: 0, max: 5000 },
  "current.maxMa": { min: 0, max: 5000 },
  "levelCalibration.portionMl": { min: 1, max: 1000 },
  "pumpCalibration.pulseSeconds": { min: 1, max: 600 },
  "pumpCalibration.pauseSeconds": { min: 0, max: 600 },
};

export const DOSING_CONFIG_SCHEMA = configSchema(DEFAULT_DOSING_CONFIG, DOSING_CONFIG_RULES, {
  title: "Aquarium Nutrient Dosing config",
  description: "Fertilizer channels, dose timing, daily check, reserve, pump current, calibrations",
});

export function withDosingDefaults(config: Record<string, any>): DosingConfig {
  const out: Record<string, any> = {};
  for (const [key, defaults] of Object.entries(DEFAULT_DOSING_CONFIG)) {
    if (key === "channels") {
      const given = Array.isArray(config.channels) ? config.channels : [];
      out.channels = DEFAULT_DOSING_CONFIG.channels.map((d, i) => ({ ...d, ...(given[i] ?? {}) }));
    } else {
      out[key] = typeof defaults === "object" ? { ...defaults, ...(config[key] ?? {}) } : (config[key] ?? defaults);
    }
  }
  return out as DosingConfig;
}

/** Milliliters for a raw level reading, linear between calibration points (sorted by raw). */
export function mlForRaw(table: { raw: number; ml: number }[] | undefined, raw: number): number | null {
  if (!table || table.length < 2) return null;
  const t = [...table].sort((a, b) => a.raw - b.raw);
  if (raw <= t[0].raw) return t[0].ml;
  if (raw >= t[t.length - 1].raw) return t[t.length - 1].ml;
  for (let i = 1; i < t.length; i++) {
    if (raw <= t[i].raw) {
      const span = t[i].raw - t[i - 1].raw;
      return t[i - 1].ml + (span > 0 ? ((raw - t[i - 1].raw) / span) * (t[i].ml - t[i - 1].ml) : 0);
    }
  }
  return null;
}
