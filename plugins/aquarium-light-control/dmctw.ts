import type { Pool } from "pg";
import type { ProfileType } from "./mpt.ts";

// DMCTW ("Daily Minute-Channel Table of Watts" - AGENTS_TO_DO.md
// 2026-09-12/13, Seasons/profile-hierarchy spec, execution plan step
// 8, the last step) - the single method that resolves "what should
// every main channel's power be, right now, today" down through
// whichever profile type/template is currently active (dailyCurve/
// lightProfile/dailyProfile/weeklyProfile/monthlyProfile/
// yearlyProfile), then scales the result to hit the day's own WHDAY
// target (Wh) while preserving the resolved shape's own scale/spectrum
// ratios (2026-09-12 Q&A - "приведення кривої потужності каналів до
// необхідного WHDAY з збереженням масштабу і спектру").
//
// Called fresh on every use (the API's own `GET /dmctw` route, in
// turn called every orchestrator tick) rather than computed once and
// cached - deliberate simplification over the spec's own "перерахунок
// і активація" wording, which reads as aimed at a much larger-scale
// system than this one. At this project's actual scale (a single
// aquarium, a handful of profiles/curves, 1 tick/sec) a handful of
// small indexed queries plus O(1440) array math is cheap enough that
// a cache-with-invalidation layer would only add bug surface (every
// profile-edit code path would need to know to invalidate it) without
// a measurable performance benefit. Reconsider if this project ever
// runs many aquariums per process or ticks far faster than 1/sec.
export type CalcMethod = "smooth" | "raw";

interface MainChannel {
  enabled?: boolean;
  isPlant?: boolean;
  maxPowerWatts?: number;
}

export interface ComputeDmctwParams {
  activeProfileType: ProfileType;
  activeProfileId: number;
  /** Real calendar date DMCTW resolves "today" against - injected, not
   * read from the system clock internally, so a preview or a future
   * maintenance run can ask "what would apply on this other date"
   * without depending on global state. */
  today: Date;
  /** Target Wh for the whole day, from the Control tab's own WHDAY
   * field - applied as a single scale factor over whatever the
   * resolved profile's own native (unscaled) shape produces, never
   * stored on any profile itself (2026-09-12 Q&A - "WHDAY ніяк не
   * відноситься до темплейтів, до їхніх MPT і до графіків на них"). */
  whDay: number;
}

export interface DmctwRow {
  /** 0-1439, one row per minute of the day - the "Minute" in DMCTW. */
  minute: number;
  /** Parallel to `mainChannels` array order/index, same convention
   * `channel_spectrum[i]` already uses everywhere else in this
   * plugin - there's no separate per-channel id here. */
  channelWatts: number[];
}

export interface DmctwResult {
  rows: DmctwRow[];
  /** Whether `activeProfileType`/`activeProfileId` resolved to real
   * data at all - `false` means every row is a safe all-zero fallback
   * (a deleted/dangling reference, an unassigned period, or a
   * profile/curve with no points) - callers (the API route, this
   * plugin's own AUTO-mode consumer) can log/surface this without
   * `computeDmctw` itself needing a logger dependency. */
  resolved: boolean;
  /** Native (unscaled by WHDAY) Wh for the whole day - same
   * `total_wh` MPT convention as `mpt.ts`, computed fresh here rather
   * than read from a possibly-stale cached column, since it directly
   * drives `whCoefficient` below. */
  nativeTotalWh: number;
  /** `whDay / nativeTotalWh`, or `0` if there's nothing to scale
   * (native total is 0, or WHDAY itself is 0 - "we want 0 Wh today"
   * means lights off, same as the native-total-is-0 case). Already
   * baked into every `channelWatts` value in `rows` - exposed
   * separately only for visibility/debugging. */
  whCoefficient: number;
}

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function dayOfYear(month: number, day: number): number {
  let total = 0;
  for (let m = 1; m < month; m++) total += MONTH_DAYS[m - 1];
  return total + day;
}

function zeroResult(numChannels: number): DmctwResult {
  const rows: DmctwRow[] = [];
  for (let minute = 0; minute < 1440; minute++) {
    rows.push({ minute, channelWatts: new Array(numChannels).fill(0) });
  }
  return { rows, resolved: false, nativeTotalWh: 0, whCoefficient: 0 };
}

interface CurveData {
  step_minutes: number;
  points: { minute: number; powerWatts: number }[];
}
interface PeriodData {
  start: number;
  end: number;
  lightProfileId: number | null;
}
interface LightProfileData {
  base_power_watts: number;
  channel_spectrum: number[];
}

// The three "leaf" shapes every type ultimately resolves down to -
// dailyCurve has no spectrum awareness of its own (flat distribution
// across active channels, Node Aquarium Light.txt's own formula);
// lightProfile is constant all day (no curve); dailyProfile is a
// curve's own raw Watts shape combined with a spectrum assignment per
// period (the same combination `mpt.ts`'s own `computeDailyProfileMpt`
// already uses, just sampled at 1-minute resolution here instead of
// at the curve's own point granularity).
type ResolvedDay =
  | { kind: "flat"; curve: CurveData }
  | { kind: "spectrum"; curve: CurveData; periods: PeriodData[]; profilesById: Record<number, LightProfileData> }
  | { kind: "constant"; profile: LightProfileData };

async function fetchCurve(pool: Pool, id: number): Promise<CurveData | null> {
  const r = await pool.query<CurveData>("SELECT step_minutes, points FROM power_curves WHERE id = $1", [id]);
  return r.rows[0] ?? null;
}

async function fetchAllLightProfiles(pool: Pool): Promise<Record<number, LightProfileData>> {
  const r = await pool.query<{ id: number; base_power_watts: number; channel_spectrum: number[] }>(
    "SELECT id, base_power_watts, channel_spectrum FROM light_templates",
  );
  return Object.fromEntries(r.rows.map((row) => [row.id, row]));
}

function weekdayOf(date: Date): (typeof WEEKDAYS)[number] {
  const jsDay = date.getDay(); // 0 = Sunday .. 6 = Saturday
  return WEEKDAYS[jsDay === 0 ? 6 : jsDay - 1];
}

// Finds the covering period in a "start implies previous period's own
// end" list (monthly's `startDay` 1-31, yearly's `dayOfYear(startMonth,
// startDay)` 1-366) - the last period whose own start is <= the target,
// same convention migrations/015-016's own header comments establish.
function periodCoveringStart<T extends { start: number }>(periods: T[], target: number): T | undefined {
  let covering: T | undefined;
  for (const p of periods) {
    if (p.start <= target) covering = p;
    else break;
  }
  return covering;
}

async function resolveDay(pool: Pool, type: ProfileType, id: number, today: Date): Promise<ResolvedDay | null> {
  if (type === "dailyCurve") {
    const curve = await fetchCurve(pool, id);
    return curve ? { kind: "flat", curve } : null;
  }
  if (type === "lightProfile") {
    const r = await pool.query<LightProfileData>(
      "SELECT base_power_watts, channel_spectrum FROM light_templates WHERE id = $1",
      [id],
    );
    return r.rows[0] ? { kind: "constant", profile: r.rows[0] } : null;
  }
  if (type === "dailyProfile") {
    const r = await pool.query<{ power_curve_id: number | null; periods: PeriodData[] }>(
      "SELECT power_curve_id, periods FROM light_programs WHERE id = $1",
      [id],
    );
    const program = r.rows[0];
    if (!program || program.power_curve_id === null) return null;
    const curve = await fetchCurve(pool, program.power_curve_id);
    if (!curve) return null;
    const profilesById = await fetchAllLightProfiles(pool);
    return { kind: "spectrum", curve, periods: program.periods, profilesById };
  }
  if (type === "weeklyProfile") {
    const r = await pool.query<{ periods: { weekday: string; dailyProfileId: number | null }[] }>(
      "SELECT periods FROM weekly_profiles WHERE id = $1",
      [id],
    );
    const weekly = r.rows[0];
    if (!weekly) return null;
    const weekday = weekdayOf(today);
    const period = weekly.periods.find((p) => p.weekday === weekday);
    if (!period || period.dailyProfileId === null) return null;
    return resolveDay(pool, "dailyProfile", period.dailyProfileId, today);
  }
  if (type === "monthlyProfile") {
    const r = await pool.query<{ periods: { startDay: number; type: ProfileType; templateId: number | null }[] }>(
      "SELECT periods FROM monthly_profiles WHERE id = $1",
      [id],
    );
    const monthly = r.rows[0];
    if (!monthly) return null;
    const day = today.getDate(); // 1-31
    const period = periodCoveringStart(
      monthly.periods.map((p) => ({ ...p, start: p.startDay })),
      day,
    );
    if (!period || period.templateId === null) return null;
    return resolveDay(pool, period.type, period.templateId, today);
  }
  // yearlyProfile
  const r = await pool.query<{
    periods: { startMonth: number; startDay: number; type: ProfileType; templateId: number | null }[];
  }>("SELECT periods FROM yearly_profiles WHERE id = $1", [id]);
  const yearly = r.rows[0];
  if (!yearly) return null;
  const doy = dayOfYear(today.getMonth() + 1, today.getDate());
  const period = periodCoveringStart(
    yearly.periods.map((p) => ({ ...p, start: dayOfYear(p.startMonth, p.startDay) })),
    doy,
  );
  if (!period || period.templateId === null) return null;
  return resolveDay(pool, period.type, period.templateId, today);
}

// Raw = step function, holding each curve point's own value until the
// next one - same "find the covering point" shape as every other
// per-minute lookup in this codebase. Smooth = linear interpolation
// between the two bracketing points; after the last point, holds its
// value through to the end of the day (no wraparound to point 0 - the
// curve doesn't know what tomorrow's own first point will be).
function sampleCurveAtMinute(curve: CurveData, minute: number, calcMethod: CalcMethod): number {
  const points = curve.points;
  if (calcMethod === "raw") {
    let value = points[0]?.powerWatts ?? 0;
    for (const p of points) {
      if (p.minute <= minute) value = p.powerWatts;
      else break;
    }
    return value;
  }
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const next = points[i + 1];
    if (!next) return cur.powerWatts;
    if (minute >= cur.minute && minute < next.minute) {
      const t = (minute - cur.minute) / (next.minute - cur.minute);
      return cur.powerWatts + (next.powerWatts - cur.powerWatts) * t;
    }
  }
  return points[points.length - 1]?.powerWatts ?? 0;
}

function periodAtMinute(periods: PeriodData[], minute: number): PeriodData | undefined {
  return periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1];
}

// Node Aquarium Light.txt's own dailyCurve formula (also quoted in
// AGENTS_TO_DO.md 2026-09-12) - "світимо всі активні канали на повну
// дозволену для них в конфігурації потужність, поділену на кількість
// каналів і заданий рівень потужності на поточний момент часу":
// `channelMaxWatts / numEnabled * (curvePowerAtCell / totalMaxWatts)`.
// Verified against the spec's own worked example (120W total allowed,
// 5 active channels, one channel's own max 10W, curve at 60W ->
// `10 * (60/120) / 5 = 1W`).
function flatDistribute(curvePowerAtCell: number, mainChannels: MainChannel[]): number[] {
  const enabled = mainChannels.filter((c) => c.enabled);
  const totalMaxWatts = enabled.reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0);
  const numEnabled = enabled.length;
  if (totalMaxWatts <= 0 || numEnabled === 0) return mainChannels.map(() => 0);
  const ratio = curvePowerAtCell / totalMaxWatts;
  return mainChannels.map((c) => (c.enabled ? ((c.maxPowerWatts ?? 0) / numEnabled) * ratio : 0));
}

function spectrumDistribute(
  curvePowerAtCell: number,
  period: PeriodData | undefined,
  profilesById: Record<number, LightProfileData>,
  mainChannels: MainChannel[],
): number[] {
  const profile = period?.lightProfileId != null ? profilesById[period.lightProfileId] : null;
  return mainChannels.map((c, i) => {
    if (!c.enabled || !profile) return 0;
    const spectrum = profile.channel_spectrum?.[i] ?? 0;
    return (spectrum / 100) * curvePowerAtCell;
  });
}

function constantDistribute(profile: LightProfileData, mainChannels: MainChannel[]): number[] {
  return mainChannels.map((c, i) => (c.enabled ? ((profile.channel_spectrum?.[i] ?? 0) / 100) * profile.base_power_watts : 0));
}

export async function computeDmctw(
  pool: Pool,
  mainChannels: MainChannel[],
  calcMethod: CalcMethod,
  params: ComputeDmctwParams,
): Promise<DmctwResult> {
  const resolved = await resolveDay(pool, params.activeProfileType, params.activeProfileId, params.today);
  if (!resolved) return zeroResult(mainChannels.length);

  const nativeRows: number[][] = [];
  for (let minute = 0; minute < 1440; minute++) {
    if (resolved.kind === "flat") {
      const curvePowerAtCell = sampleCurveAtMinute(resolved.curve, minute, calcMethod);
      nativeRows.push(flatDistribute(curvePowerAtCell, mainChannels));
    } else if (resolved.kind === "spectrum") {
      const curvePowerAtCell = sampleCurveAtMinute(resolved.curve, minute, calcMethod);
      const period = periodAtMinute(resolved.periods, minute);
      nativeRows.push(spectrumDistribute(curvePowerAtCell, period, resolved.profilesById, mainChannels));
    } else {
      nativeRows.push(constantDistribute(resolved.profile, mainChannels));
    }
  }

  // Native (unscaled) Wh/day - each row is exactly 1 minute = 1/60 hour.
  let nativeTotalWh = 0;
  for (const row of nativeRows) {
    for (const w of row) nativeTotalWh += w / 60;
  }
  const whCoefficient = nativeTotalWh > 0 ? params.whDay / nativeTotalWh : 0;

  // Clamped to each channel's own `maxPowerWatts` AFTER WHDAY scaling -
  // a hardware safety floor, not optional. This means WHDAY is a
  // best-effort target, not a guarantee: if the resolved profile's own
  // native (unscaled) shape already asks a channel for more than its
  // configured max at some minute (a spectrum/curve authored without
  // that specific channel's own cap in mind - the clamp exists exactly
  // for this), the actually-delivered Wh for the day can come in below
  // WHDAY even though `whCoefficient` was computed to hit it exactly.
  // Verified live (2026-09-13): a test profile whose spectrum implied
  // ~35W on a 25W-capped channel at the curve's own peak delivered
  // ~341 Wh against a requested/native 416 Wh - correct, not a bug.
  const rows: DmctwRow[] = nativeRows.map((row, minute) => ({
    minute,
    channelWatts: row.map((w, i) => {
      const scaled = w * whCoefficient;
      const cap = mainChannels[i]?.maxPowerWatts;
      return cap !== undefined ? Math.min(scaled, cap) : scaled;
    }),
  }));

  return { rows, resolved: true, nativeTotalWh, whCoefficient };
}
