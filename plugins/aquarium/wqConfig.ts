/**
 * aquarium-water-quality settings (AGENTS_TO_DO.md 2026-10-09). The zone
 * limits of its values are NOT here - they are the aquarium's gauge
 * settings (gauges.ts, the base process's config `gauges`), edited on the
 * dashboard, so a value has one set of limits.
 */
export const DEFAULT_WQ_CONFIG = {
  tdsFactor: 0.64, // TDS ppm = EC uS/cm x factor
};

export type WqConfig = typeof DEFAULT_WQ_CONFIG;

export function withWqDefaults(config: Record<string, any>): WqConfig {
  return { tdsFactor: config.tdsFactor ?? DEFAULT_WQ_CONFIG.tdsFactor };
}
