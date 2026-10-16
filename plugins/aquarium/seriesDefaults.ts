/**
 * The aquarium's logged values (AGENTS_TO_DO.md 2026-10-16, the time
 * series): the base process publishes them in `metrics.values` and
 * declares each as a series (nexus-edge `POST /series/declare`) with the
 * default recording policy below; the core Data Logger writes them, a
 * person tunes the policy in Service -> Settings -> Logs (a declared series
 * keeps a changed policy). The keys are the history's own: a gauge value
 * "<gauge>.<value>", "bottle<n>.level", "cartridge<n>.level",
 * "pump<n>.on", "uv.on", "power.<device>", "counter.<name>".
 */
import { GAUGE_DEFS } from "./gauges.ts";

export interface SeriesDefault {
  valueKey: string;
  name: string;
  unit: string | null;
  kind: "gauge" | "counter" | "state";
  mode: "period" | "change";
  periodS: number | null;
  deadband: number | null;
}

const MIN = 60;
const HOUR = 3600;

// a measured value's period: most change slowly (15 min - the user's
// example for the temperature); the flow and the clogging - 5 min; what
// runs out over days - an hour
const GAUGE_PERIOD_S: Record<string, number> = {
  "flow.main": 5 * MIN,
  "flow.power": 5 * MIN,
  "clogging.main": 5 * MIN,
  "co2Days.main": HOUR,
  "co2Days.pressure": HOUR,
};
const DEFAULT_GAUGE_PERIOD_S = 15 * MIN;

const COUNTER_NAMES: Record<string, [string, string]> = {
  freshL: ["Fresh water (water change)", "L"],
  bubbles: ["CO2 bubbles", ""],
};
const POWER_NAMES: Record<string, string> = {
  heater: "Heater power",
  pump: "Circulation pump power",
  aerator: "Air compressor power",
  uv: "UV sterilizer power",
  light: "Main light power",
  dosing: "Fertilizer pumps power",
};

/** The default series of one of the aquarium's value keys (null - not a logged value). */
export function seriesDefault(key: string): SeriesDefault | null {
  const [head, tail] = key.split(".");
  const gauge = GAUGE_DEFS.find((g) => g.id === head);
  const value = gauge?.values.find((v) => v.key === tail);
  if (gauge && value) {
    const name = tail === "main" ? gauge.name : `${gauge.name} - ${value.title ?? tail}`;
    // an on / off activity: its changes
    if (value.onoff) return { valueKey: key, name, unit: null, kind: "state", mode: "change", periodS: null, deadband: null };
    return { valueKey: key, name, unit: value.unit || null, kind: "gauge", mode: "period", periodS: GAUGE_PERIOD_S[key] ?? DEFAULT_GAUGE_PERIOD_S, deadband: null };
  }
  let m = /^bottle(\d)\.level$/.exec(key);
  if (m) return { valueKey: key, name: `Fertilizer bottle ${m[1]}`, unit: "%", kind: "gauge", mode: "period", periodS: HOUR, deadband: null };
  m = /^cartridge(\d)\.level$/.exec(key);
  if (m) return { valueKey: key, name: `Water filter cartridge ${m[1]}`, unit: "%", kind: "gauge", mode: "period", periodS: HOUR, deadband: null };
  m = /^pump(\d)\.on$/.exec(key);
  if (m) return { valueKey: key, name: `Dosing pump ${m[1]}`, unit: null, kind: "state", mode: "change", periodS: null, deadband: null };
  if (key === "uv.on") return { valueKey: key, name: "UV sterilizer", unit: null, kind: "state", mode: "change", periodS: null, deadband: null };
  m = /^power\.(.+)$/.exec(key);
  // a power in steps (on / off, the pump's power) - weighted by time for the energy
  if (m) return { valueKey: key, name: POWER_NAMES[m[1]] ?? `${m[1]} power`, unit: "W", kind: "state", mode: "change", periodS: null, deadband: 0.5 };
  m = /^counter\.(.+)$/.exec(key);
  if (m) {
    const dosed = /^dosed(\d)$/.exec(m[1]);
    const [name, unit] = dosed ? [`Fertilizer dosed, channel ${dosed[1]}`, "ml"] : (COUNTER_NAMES[m[1]] ?? [m[1], ""]);
    return { valueKey: key, name, unit: unit || null, kind: "counter", mode: "period", periodS: HOUR, deadband: null };
  }
  return null;
}
