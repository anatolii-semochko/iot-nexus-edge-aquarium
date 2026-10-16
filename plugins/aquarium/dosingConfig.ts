/**
 * aquarium-nutrient-dosing settings (AGENTS_TO_DO.md 2026-10-09, answers
 * 20-22, Q1-Q5) - shared by the process (dosing.ts) and its UI.
 *
 * One dose per channel per day, before photosynthesis: at `timing.time`
 * (schedule) or `timing.beforeLightMin` before the attached light comes
 * on (auto, needs a light). Channels are dosed one after another with
 * `pauseSeconds` between them (e.g. Fe and P never mixed at once).
 */
export const CHANNELS = 5;

export const DEFAULT_DOSING_CONFIG = {
  channels: [
    { name: "N", dailyMl: 20, enabled: true },
    { name: "P", dailyMl: 5, enabled: true },
    { name: "K", dailyMl: 10, enabled: true },
    { name: "Fe", dailyMl: 3, enabled: true },
    { name: "Micro", dailyMl: 5, enabled: true },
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
