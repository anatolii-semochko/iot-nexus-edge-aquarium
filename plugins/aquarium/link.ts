/* eslint-disable @typescript-eslint/no-explicit-any -- the processes' configs and metrics are loose JSON */
/**
 * An aquarium as an object of the park's panel and of the link to another Rasbora (core apps/api/src/link/types.ts,
 * AGENTS_TO_DO.md 2026-12-31): its main values with their zones, its works (the MAINTENANCE list as the base process
 * keeps it) and what is going to be a problem - only where the measured trend says so.
 */
import { GAUGE_DEFS, gaugeSettings, snapshotFrom, valueInstalled, zoneOf, type Limits } from "./gauges.ts";
import { wem } from "./wem.ts";

const NS = "aquarium-dashboard"; // where the words of the texts are
const DAY_MS = 86_400_000;
const TREND_DAYS = 10;
// a problem farther than this is no news yet; a trend this loose is no trend
const AHEAD_DAYS = 30;
const MIN_FIT = 0.7;
const MIN_DAYS = 5;
const LAST_DAYS = 4;
const TREND_CACHE_MS = 3_600_000;
// the park's values, the most telling first
const VALUES = ["temp", "ph", "o2", "no3", "ec", "flow", "nh4"];
// what a manual water test measures too: with no probe the last test's value is told, with its time
const TESTS: Record<string, string> = { ph: "pH", no3: "NO3", nh4: "NH4" };
// what may drift slowly to its limit (the rest swings within a day or has its own work)
const DRIFTING = ["temp", "ph", "o2", "no3", "nh4", "ec", "flow"];

// what the park's list tells to do for a work (maintenance.ts names it by its thing), and the log's messages that say the
// same - one line of the list, not two
const DO: Record<string, string> = {
  cartridge: "Replace the {{name}} cartridge",
  bottle: "Refill the fertilizer {{name}}",
  co2: "Refill the CO2 cylinder",
  bioFilter: "Clean the bio-filter",
  uvLamp: "Replace the UV lamp",
  tests: "Test the water",
  calibration: "Calibrate the probes",
  dosingSetup: "Calibrate the fertilizer channels",
};
const CODES: Record<string, string> = { cartridge: "cartridge_", bottle: "reserve_", uvLamp: "uv_lamp", tests: "tests_due", calibration: "calibration_due" };

export interface Point {
  t: number;
  v: number;
}

const text = (template: string, params?: Record<string, string | number | null>) => {
  const w = wem(template, params);
  return { text: w.text, i18n: { ns: NS, ...w.i18n } };
};

// a work's title as what to do, and the codes of its messages
function work(m: any): { title: { text: string; i18n: object | null }; codes: string[] } {
  const [, kind, n] = /^(co2|[a-zA-Z]+)(\d*)$/.exec(m.id) ?? [];
  const code = CODES[kind];
  const title = DO[kind] ? text(DO[kind], m.i18n?.title.params) : { text: m.title, i18n: m.i18n ? { ns: NS, ...m.i18n.title } : null };
  return { title, codes: code ? [code + (n ?? "")] : [] };
}

// the pace of the days' means, a day, and how well a line fits them
function line(xs: { d: number; v: number }[]): { perDay: number; fit: number } {
  const mean = (f: (x: { d: number; v: number }) => number) => xs.reduce((a, x) => a + f(x), 0) / xs.length;
  const [md, mv] = [mean((x) => x.d), mean((x) => x.v)];
  const [dd, dv, vv] = [mean((x) => (x.d - md) ** 2), mean((x) => (x.d - md) * (x.v - mv)), mean((x) => (x.v - mv) ** 2)];
  return dd === 0 || vv === 0 ? { perDay: 0, fit: 0 } : { perDay: dv / dd, fit: dv ** 2 / (dd * vv) };
}

/**
 * Days until a value crosses its warning limit at the pace of its daily means; null - no clear trend, too far, or it has
 * stopped: a step (a new setting, water changed) looks like a trend over all the days, not over the last ones.
 */
export function crossing(points: Point[], limits: Limits): { days: number; perDay: number; limit: number } | null {
  const byDay = new Map<number, number[]>();
  for (const p of points) byDay.set(Math.floor(p.t / DAY_MS), [...(byDay.get(Math.floor(p.t / DAY_MS)) ?? []), p.v]);
  const xs = [...byDay].map(([d, v]) => ({ d, v: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => a.d - b.d);
  if (xs.length < MIN_DAYS) return null;
  const { perDay, fit } = line(xs);
  if (fit < MIN_FIT || line(xs.slice(-LAST_DAYS)).perDay / perDay < 0.5) return null;
  const limit = perDay > 0 ? limits.warnHigh : limits.warnLow;
  if (limit == null) return null;
  const days = (limit - xs[xs.length - 1].v) / perDay;
  return days > 0 && days <= AHEAD_DAYS ? { days, perDay, limit } : null;
}

export function aquariumLink(series: { query(keys: string[], from: number, to: number, points?: number): Promise<Record<string, Point[]>> } | null) {
  const trends = new Map<number, { at: number; points: Promise<Record<string, Point[]>> }>();
  const history = (processId: number, now: number): Promise<Record<string, Point[]>> => {
    if (!series) return Promise.resolve({});
    const hit = trends.get(processId);
    if (hit && now - hit.at < TREND_CACHE_MS) return hit.points;
    const points = series.query(DRIFTING.map((g) => `process:${processId}:${g}.main`), now - TREND_DAYS * DAY_MS, now, 240).catch(() => ({}));
    trends.set(processId, { at: now, points });
    return points;
  };

  return {
    kind: "aquarium",
    processKind: "aquarium-control",
    async describe(control: any, system: { nodes: any[]; processes: any[] }) {
      const node = system.nodes.find((n) => n.id === control.node_id);
      if (!node) return null;
      const now = Date.now();
      const members = new Set(system.nodes.filter((n) => n.id === node.id || n.parent_id === node.id).map((n) => n.id));
      const processes = system.processes.filter((p) => members.has(p.node_id));
      const snap = snapshotFrom(node.id, system.nodes, processes);
      const curves = await history(control.id, now);
      const values: any[] = [];
      const forecasts: any[] = [];
      for (const id of VALUES) {
        const g = GAUGE_DEFS.find((x) => x.id === id)!;
        const v = g.values[0];
        if (!valueInstalled(snap, v)) {
          const test = control.metrics?.services?.lastTests?.[TESTS[id]];
          // no zone: the limits of a probe that isn't there are only the defaults
          if (typeof test?.value === "number")
            values.push({ key: id, label: g.label, value: test.value, unit: v.unit, decimals: v.decimals, zone: null, testedAt: test.at });
          continue;
        }
        const read = v.read(snap);
        const value = typeof read === "number" && Number.isFinite(read) ? read : null;
        const { limits } = gaugeSettings(control.config?.gauges, g, v, snap);
        values.push({ key: id, label: g.label, value, unit: v.unit, decimals: v.decimals, zone: value === null ? null : zoneOf(value, limits) });
        const c = DRIFTING.includes(id) ? crossing(curves[`process:${control.id}:${id}.main`] ?? [], limits) : null;
        if (c && value !== null && zoneOf(value, limits) === "ok")
          forecasts.push({
            id,
            title: text(c.perDay > 0 ? "{{name}} is growing" : "{{name}} is falling", { name: g.name }),
            detail: text("Now {{now}}, the limit {{limit}} {{unit}}: {{pace}} a day over the last {{days}} days", {
              now: value.toFixed(v.decimals),
              limit: c.limit,
              unit: v.unit,
              pace: `${c.perDay > 0 ? "+" : ""}${c.perDay.toFixed(v.decimals + 1)}`,
              days: TREND_DAYS,
            }),
            days: Math.round(c.days),
          });
      }
      return {
        name: node.name,
        detail: `${snap.equipment.volumeL} L`,
        values,
        // the automatic water change is no work of a person
        tasks: (control.metrics?.maintenance ?? [])
          .filter((m: any) => m.id !== "waterChange")
          .map((m: any) => ({
            id: m.id,
            ...work(m),
            detail: { text: m.detail, i18n: m.i18n ? { ns: NS, ...m.i18n.detail } : null },
            days: m.days,
            zone: m.zone ?? null,
          })),
        forecasts,
        processIds: processes.map((p) => p.id),
      };
    },
  };
}
