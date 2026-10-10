/**
 * aquarium-control settings: defaults and merge (AGENTS_TO_DO.md
 * 2026-10-09) - shared by the process (control.ts) and its settings UI,
 * so both always agree on what an unset field means. Each top-level
 * section merges over its defaults key by key.
 */

export const DEFAULT_CONTROL_CONFIG = {
  heater: { onBelow: 24.8, offAbove: 25.2, stopOnNoFlow: true, stopOnLowLevel: true },
  pump: { targetFlowLph: 1500, calibrationMinutes: 3, calibrationLagSeconds: 4 },
  // o2Emergency: below it aeration runs in any mode (T4, fish safety)
  aeration: { mode: "schedule", windows: [{ on: "22:00", off: "07:00" }], o2OnBelow: 85, o2OffAbove: 95, o2Emergency: 70 },
  waterChange: { dailyPercent: 10, times: ["02:00", "08:00", "14:00", "20:00"], minSupplyBar: 1, expectedLpm: 8 },
  uv: { windows: [{ on: "12:00", off: "14:00" }], lampLifeHours: 9000 },
  treatment: { days: 5, uvWindows: [{ on: "00:00", off: "24:00" }] },
  optionalFilter: { present: true, name: "", inLine: false },
  lowLevel: { pump: true, heater: true, dosing: true, waterChange: true, uv: true },
  // Fresh-water filter (AQUARIUM V3.png, 2026-10-10): three cartridges,
  // each its own capacity, counter and replacement - like the fertilizer
  // channels. Warning / error when its share left drops to the percents.
  cartridge: {
    warnPercent: 15,
    errorPercent: 5,
    list: [
      { name: "Mesh", capacityL: 3000 },
      { name: "Pleated", capacityL: 4000 },
      { name: "Carbon", capacityL: 6000 },
    ] as { name: string; capacityL: number }[],
  },
  // Aquarium-wide services (T7/N4): reminder intervals in days (0 = none)
  // and how far a probe may differ from a fresh manual test.
  manualTests: {
    intervalDays: { KH: 7, GH: 14, pH: 7, NO3: 7, NO2: 14, NH4: 7, PO4: 14, Fe: 14 } as Record<string, number>,
    tolerance: { pH: 0.2, NO3: 5, NH4: 0.1 } as Record<string, number>,
  },
  calibration: { intervalDays: { ph: 30, ec: 60, no3: 14, nh4: 14, do: 90 } as Record<string, number> },
};

export type ControlConfig = typeof DEFAULT_CONTROL_CONFIG;

export function withControlDefaults(config: Record<string, any>): ControlConfig {
  const out: Record<string, unknown> = {};
  for (const [key, defaults] of Object.entries(DEFAULT_CONTROL_CONFIG)) {
    out[key] = { ...defaults, ...(config[key] ?? {}) };
  }
  return out as ControlConfig;
}
