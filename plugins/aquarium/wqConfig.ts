/**
 * aquarium-water-quality settings (AGENTS_TO_DO.md 2026-10-09). The zone
 * limits of its values are NOT here - they are the aquarium's gauge
 * settings (gauges.ts, the base process's config `gauges`), edited on the
 * dashboard, so a value has one set of limits.
 */
import { configSchema, type ConfigRules } from "./configSchema.ts";

export const DEFAULT_WQ_CONFIG = {
  tdsFactor: 0.64, // TDS ppm = EC uS/cm x factor
};

export type WqConfig = typeof DEFAULT_WQ_CONFIG;

// The fields' rules (configSchema.ts - the server checks edits, the UI takes its limits).
export const WQ_CONFIG_RULES: ConfigRules = {
  tdsFactor: { min: 0.4, max: 1, description: "TDS ppm = EC uS/cm x this" },
};

export const WQ_CONFIG_SCHEMA = configSchema(DEFAULT_WQ_CONFIG, WQ_CONFIG_RULES, { title: "Aquarium Water Quality config" });

export function withWqDefaults(config: Record<string, any>): WqConfig {
  return { tdsFactor: config.tdsFactor ?? DEFAULT_WQ_CONFIG.tdsFactor };
}
