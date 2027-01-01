/* eslint-disable @typescript-eslint/no-explicit-any -- the elements / metrics are loose JSON */
/**
 * The aquarium's MAINTENANCE list (AGENTS_TO_DO.md 2026-10-13 ... 10-16,
 * tech debt 3): what is due and when - consumables (UV lamp, cartridges,
 * the CO2 cylinder, fertilizer bottles), the bio-filter's cleaning, manual
 * tests, probe calibrations, the next water change. Computed by the base
 * process (control.ts - `metrics.maintenance`, for the notifications, the
 * AI, a mobile client) over the same elements the dashboard draws
 * (liveModel.ts); the dashboard shows it (ControlPanel), its demo runs the
 * same function over the demo elements.
 *
 * An item: {id, title, detail, days (until due; 0 - now; null - unknown),
 * zone ("error" | "warning" | null), popup (has a maintenance popup),
 * color?, i18n (the templates of both texts - the interface's language)}. Soonest first.
 */
import { withControlDefaults } from "./controlConfig.ts";
import { wem, type MessageParams } from "./wem.ts";

export interface MaintenanceItem {
  id: string;
  title: string;
  detail: string;
  days: number | null;
  zone?: "error" | "warning" | null;
  popup?: boolean;
  color?: string;
  i18n?: { title: Template; detail: Template };
}
type Template = { template: string; params: Record<string, string | number | null> };
// both texts of an item from their templates ([template, params])
const texts = (title: [string, MessageParams?], detail: [string, MessageParams?]) => {
  const [a, b] = [wem(...title), wem(...detail)];
  return { title: a.text, detail: b.text, i18n: { title: a.i18n, detail: b.i18n } };
};

const DAY_MS = 86_400_000;

const fixed = (value: number, decimals: number) => String(Number(value.toFixed(decimals)));

/**
 * The bio-filter's clogging growth, % a day: the least-squares slope of
 * its history ([{t, v}]) since the last cleaning (`cleanedAt`, or the
 * last drop of the curve); null - not known yet (under a day of data, not
 * growing).
 */
export function cloggingPerDay(points: { t: number; v: number }[] | null, cleanedAt: number | null): number | null {
  if (!points || points.length < 3) return null;
  let from = 0;
  points.forEach((p, i) => {
    if ((cleanedAt && p.t < cleanedAt) || (i > 0 && p.v < points[i - 1].v - 5)) from = i;
  });
  const xs = points.slice(from);
  if (xs.length < 3 || xs[xs.length - 1].t - xs[0].t < DAY_MS) return null;
  const mt = xs.reduce((a, p) => a + p.t, 0) / xs.length;
  const mv = xs.reduce((a, p) => a + p.v, 0) / xs.length;
  const den = xs.reduce((a, p) => a + (p.t - mt) ** 2, 0);
  const slope = den > 0 ? (xs.reduce((a, p) => a + (p.t - mt) * (p.v - mv), 0) / den) * DAY_MS : 0;
  return slope > 0 ? slope : null;
}

// A value's zone on its lower limits; the worse of several zones.
const zoneBelow = (value: number | null | undefined, l: any): "error" | "warning" | null =>
  value == null || !l ? null : l.errLow != null && value <= l.errLow ? "error" : l.warnLow != null && value <= l.warnLow ? "warning" : null;
const worst = (...zones: (string | null)[]): "error" | "warning" | null =>
  zones.includes("error") ? "error" : zones.includes("warning") ? "warning" : null;
const hours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;

// From the base process's metrics and settings.
function controlItems(control: { metrics?: any; config?: any }, now: number): MaintenanceItem[] {
  const m = control.metrics ?? {};
  const cfg = withControlDefaults(control.config ?? {});
  const items: MaintenanceItem[] = [];
  // a consumable never set up here (a new aquarium): due now
  if (m.uvLampSetupNeeded) {
    items.push({ id: "uvLamp", ...texts(["UV lamp"], ["Not set up - replace it and enter its life"]), days: 0, zone: "error", popup: true });
  } else if (typeof m.uvLampHoursLeft === "number") {
    const hoursPerDay = cfg.uv.windows.reduce((sum: number, w: any) => {
      const [a, b] = [hours(w.on), hours(w.off)];
      return sum + (b > a ? b - a : 24 - a + b);
    }, 0);
    items.push({
      id: "uvLamp",
      ...texts(["UV lamp replacement"], ["{{n}} lamp hours left", { n: Math.round(m.uvLampHoursLeft) }]),
      days: hoursPerDay > 0 ? m.uvLampHoursLeft / hoursPerDay : null,
      zone: m.uvLampHoursLeft <= 0 ? "error" : null,
      popup: true,
    });
  }
  if (m.services?.testsDue?.length) {
    items.push({ id: "tests", ...texts(["Manual water tests"], ["{{list}}", { list: m.services.testsDue.join(", ") }]), days: 0, zone: "warning", popup: true });
  }
  if (m.services?.calibrationDue?.length) {
    items.push({ id: "calibration", ...texts(["Probe calibration"], ["{{list}}", { list: m.services.calibrationDue.join(", ") }]), days: 0, zone: "warning", popup: true });
  }
  const times: string[] = cfg.waterChange.times;
  if (times.length > 0 && m.dosePerSlotL) {
    const date = new Date(now);
    const minute = date.getHours() * 60 + date.getMinutes();
    const next = times
      .map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
      .sort((a, b) => a - b)
      .find((t) => t > minute);
    items.push({
      id: "waterChange",
      ...texts(["Water change (automatic)"], ["{{litres}} L at {{n}} times a day", { litres: fixed(m.dosePerSlotL, 1), n: times.length }]),
      days: next !== undefined ? (next - minute) / 1440 : (1440 - minute + Number(times[0].slice(0, 2)) * 60) / 1440,
    });
  }
  return items;
}

/**
 * The list over `elements` (liveModel.ts - or the demo's), the base
 * process (`control` - {metrics, config}, null in the demo) and the dosing
 * process; `cloggingRate` - % a day (cloggingPerDay), null - not known.
 */
export function maintenanceItems({
  elements,
  control,
  dosing,
  cloggingRate,
  now,
}: {
  elements: any[];
  control: { metrics?: any; config?: any } | null;
  dosing: { metrics?: any } | null;
  cloggingRate: number | null;
  now: number;
}): MaintenanceItem[] {
  const el: Record<string, any> = Object.fromEntries(elements.map((e) => [e.id, e]));
  const items = control ? controlItems(control, now) : [];
  ["1", "2", "3"].forEach((n) => {
    const c = el[`cartridge${n}`];
    if (c && c.state !== "absent" && c.setupNeeded) {
      items.push({ id: `cartridge${n}`, ...texts(["Water filter: {{name}} cartridge", { name: c.name }], ["Not set up - replace it and enter its resource"]), days: 0, zone: "error", popup: true });
      return;
    }
    if (!c || c.state === "absent" || c.daysLeft == null) return;
    items.push({
      id: `cartridge${n}`,
      ...texts(["Water filter: {{name}} cartridge", { name: c.name }], c.leftL != null ? ["{{n}} L left", { n: Math.max(0, Math.round(c.leftL)) }] : ["Cartridge replacement"]),
      days: c.daysLeft,
      zone: zoneBelow(c.value, c.limits),
      popup: true,
    });
  });
  if (el.co2Days && el.co2Days.state !== "absent") {
    const pressure = el.co2Days.extra?.find((x: any) => x.key === "pressure");
    items.push({
      id: "co2",
      ...texts(["CO2 cylinder"], typeof pressure?.value === "number" ? ["Refill - {{bar}} bar now", { bar: pressure.value.toFixed(pressure.decimals ?? 1) }] : ["Refill"]),
      days: el.co2Days.value,
      zone: worst(zoneBelow(pressure?.value, pressure?.limits), zoneBelow(el.co2Days.value, el.co2Days.limits)),
      popup: true,
    });
  }
  if (el.clogging && el.clogging.state !== "absent" && el.clogging.value != null) {
    const limits = el.clogging.limits ?? {};
    const limit = limits.errHigh ?? limits.max ?? 100;
    items.push({
      id: "bioFilter",
      ...texts(["Bio-filter cleaning"], ["Clogging {{n}} %", { n: Math.round(el.clogging.value) }]),
      days: cloggingRate ? Math.max(0, (limit - el.clogging.value) / cloggingRate) : null,
      zone:
        limits.errHigh != null && el.clogging.value >= limits.errHigh
          ? "error"
          : limits.warnHigh != null && el.clogging.value >= limits.warnHigh
            ? "warning"
            : null,
      popup: true,
    });
  }
  ["1", "2", "3", "4", "5"].forEach((n) => {
    const bottle = el[`bottle${n}`];
    if (!bottle || bottle.state === "absent" || bottle.daysLeft == null) return;
    items.push({
      id: `bottle${n}`,
      ...texts(["Fertilizer {{name}}", { name: bottle.fertilizer }], ["Bottle {{percent}} % of {{litres}} L", { percent: Math.round(bottle.value), litres: bottle.volumeL }]),
      days: bottle.daysLeft,
      color: bottle.capColor,
      zone: zoneBelow(bottle.value, bottle.limits),
      popup: true,
    });
  });
  // the fertilizer channels not calibrated (a new dosing module): calibrate
  // the bottle levels, then fill them, and the pumps (Service -> Calibration)
  const uncalibrated = (dosing?.metrics?.channels ?? []).filter((c: any) => c.enabled !== false && (!c.levelCalibrated || !c.mlPerSec));
  if (uncalibrated.length > 0) {
    items.push({
      id: "dosingSetup",
      ...texts(["Fertilizer channels"], ["Calibrate (Service -> Calibration), then fill: {{list}}", { list: uncalibrated.map((c: any) => c.name).join(", ") }]),
      days: 0,
      zone: "error",
    });
  }
  // an item without a date and no popup says nothing; one without a date yet (the clogging trend unknown) keeps its place last
  return items.filter((i) => i.days != null || i.popup).sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
}
