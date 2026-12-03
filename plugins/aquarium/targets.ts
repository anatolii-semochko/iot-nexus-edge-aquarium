/**
 * The targets of the aquarium's measured values (AGENTS_TO_DO.md
 * 2026-10-13, Service -> Settings): a value has a target only while a
 * service holds it - the target and its hysteresis ARE that service's
 * controller settings, so Settings edits the real behaviour (like the
 * System matrix, safety.ts):
 * - band - an on/off controller: on below `low`, off above `high` (or the
 *   other way round) -> target = the middle, hysteresis = half the band;
 * - point - a set point, with the controller's own hysteresis field or
 *   none (a continuous controller - then Settings keeps a tolerance of
 *   its own in the gauge settings, for the "off target" alert only);
 * - gauge - no controller: the target is the gauge settings' own (a
 *   reference, e.g. the middle of the bubble band set by hand).
 * No entry (or `null` from `targetOf`) - the value has no target.
 */

import type { Binding } from "./safety.ts";

export type TargetDef =
  | { kind: "band"; label: string; low: Binding; high: Binding; step: number }
  | { kind: "point"; label: string; unit?: string; point: Binding; hysteresis?: Binding; hysteresisUnit?: string; step: number }
  | { kind: "gauge"; label: string; step: number };

export interface TargetContext {
  // merged configs of the aquarium's processes (null - not installed)
  control: any | null;
  co2: any | null;
  // the services the aquarium has (services.ts ids)
  installed: (service: string) => boolean;
}

const ctl = (...path: string[]): Binding => ({ owner: "control", path });
const co2 = (...path: string[]): Binding => ({ owner: "co2", path });

/** The target of one value (`<gauge>.<value>`) and the service holding it, or null. */
export function targetOf(key: string, c: TargetContext): (TargetDef & { service: string }) | null {
  switch (key) {
    case "temp.main":
      return c.control && c.installed("heating")
        ? { service: "heating", kind: "band", label: "Target", low: ctl("heater", "onBelow"), high: ctl("heater", "offAbove"), step: 0.1 }
        : null;
    case "o2.main":
      // only in AUTO - otherwise the aeration runs by its schedule
      return c.control && c.installed("aeration") && c.control.aeration?.mode === "oxygen"
        ? { service: "aeration", kind: "band", label: "Target", low: ctl("aeration", "o2OnBelow"), high: ctl("aeration", "o2OffAbove"), step: 1 }
        : null;
    case "flow.main":
      return c.control && c.installed("filtration")
        ? { service: "filtration", kind: "point", label: "Target", point: ctl("pump", "targetFlowLph"), step: 10 }
        : null;
    case "ph.main": {
      if (!c.co2 || !c.installed("co2")) return null;
      switch (c.co2.mode) {
        case "ph":
          return { service: "co2", kind: "band", label: "Target", low: co2("ph", "closeBelow"), high: co2("ph", "openAbove"), step: 0.01 };
        case "phDrop":
          // relative: the morning baseline minus the drop
          return { service: "co2", kind: "point", label: "Drop", unit: "pH", point: co2("phDrop", "drop"), hysteresis: co2("phDrop", "hysteresis"), hysteresisUnit: "pH", step: 0.05 };
        case "co2":
          return { service: "co2", kind: "point", label: "CO2", unit: "mg/L", point: co2("co2", "targetMgL"), hysteresis: co2("co2", "hysteresis"), hysteresisUnit: "pH", step: 1 };
        default:
          return null; // "schedule" - no dosing, nothing to hold
      }
    }
    case "co2Days.bubbles":
      return c.co2 && c.installed("co2") ? { service: "co2", kind: "gauge", label: "Target", step: 1 } : null;
    default:
      return null;
  }
}

// rounded one decimal finer than `step` (a band of 0.1 halves to 0.05)
const rounder = (step: number) => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return (x: number) => Number(x.toFixed(decimals));
};

/** A band's target and hysteresis from its two points. */
export function bandToTarget(low: number | null | undefined, high: number | null | undefined, step: number) {
  if (typeof low !== "number" || typeof high !== "number") return { target: null, hysteresis: null };
  const round = rounder(step);
  return { target: round((low + high) / 2), hysteresis: round((high - low) / 2) };
}

/** A band's two points from a target and hysteresis. */
export function targetToBand(target: number, hysteresis: number, step: number) {
  const round = rounder(step);
  return { low: round(target - hysteresis), high: round(target + hysteresis) };
}

/**
 * The band a held value should stay in - target +/- hysteresis (the
 * "off target" alert, the control process): a band controller's own
 * points; a point with its hysteresis (or, without one, the gauge
 * settings' tolerance - none, no band); a relative pH target - the pH the
 * CO2 process holds now (`co2Metrics.target {open, close}`); the gauge's
 * own target with its tolerance. null - no target or no band.
 */
export function targetBand(
  def: (TargetDef & { service: string }) | null,
  configs: { control: any; co2: any },
  gaugeEntry: { target?: number | null; hysteresis?: number | null } | undefined,
  co2Metrics: { target?: { open: number; close: number } | null; windowOpen?: boolean } | null | undefined,
): { low: number; high: number } | null {
  if (!def) return null;
  const read = (b: Binding) => b.path.reduce((o: any, k) => (o == null ? undefined : o[k]), b.owner === "co2" ? configs.co2 : configs.control);
  if (def.kind === "band") {
    const low = read(def.low);
    const high = read(def.high);
    return typeof low === "number" && typeof high === "number" ? { low, high } : null;
  }
  if (def.kind === "point") {
    if (def.unit !== undefined) {
      // relative (pH drop, CO2 mg/L): the pH band the CO2 process holds now -
      // none outside its CO2 window (no CO2 at night, the pH rises by design)
      if (co2Metrics?.windowOpen === false) return null;
      const t = co2Metrics?.target;
      return t ? { low: t.close, high: t.open } : null;
    }
    const target = read(def.point);
    const h = def.hysteresis ? read(def.hysteresis) : gaugeEntry?.hysteresis;
    return typeof target === "number" && typeof h === "number" && h > 0 ? { low: target - h, high: target + h } : null;
  }
  const target = gaugeEntry?.target;
  const h = gaugeEntry?.hysteresis;
  return typeof target === "number" && typeof h === "number" && h > 0 ? { low: target - h, high: target + h } : null;
}
