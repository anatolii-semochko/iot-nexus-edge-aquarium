import type { Pool } from "pg";
import { TABLE_BY_TYPE, type ProfileType } from "./mpt.ts";
import { buildCurveShape, MINUTES_PER_DAY, resampleToGrid, shapeWeightsAt, type CalcMethod } from "./curveShape.ts";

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
export type { CalcMethod };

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
  /** Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - ONLY meaningful
   * when the resolved leaf is `dailyCurve` (kind "flat"), which has no
   * spectrum awareness of its own by design (this file's own header
   * comment on `ResolvedDay`). Lets the Day Curves editor's own Test
   * preview pair an in-progress curve with a CHOSEN Spectrum Profile's
   * `channel_spectrum` instead of the flat-equal-split every other
   * dailyCurve resolution still uses - ignored entirely for every
   * other resolved kind. */
  spectrumOverrideId?: number;
}

export interface DmctwRow {
  /** 0-1439, one row per minute of the day - the "Minute" in DMCTW. */
  minute: number;
  /** Parallel to `mainChannels` array order/index, same convention
   * `channel_spectrum[i]` already uses everywhere else in this
   * plugin - there's no separate per-channel id here. */
  channelWatts: number[];
}

/** One cell of today's resolved day, at the leaf's NATIVE granularity
 * (one cell per curve step for flat/spectrum, a single whole-day cell
 * for constant) - the input `rows` are sampled from (curveShape.ts) and
 * what the Control tab chart draws, so the two match by construction. */
export interface DmctwChartCell {
  /** 0-1439 - the cell's start minute (always 0 for constant). */
  minute: number;
  /** Sum of the enabled channels' `channelWatts` - the real output
   * total for this cell. */
  totalW: number;
  /** Sum of the Plant channels' `channelWatts`. */
  plantW: number;
  /** Per-channel Watts, WHDAY-scaled and clamped to each channel's own
   * `maxPowerWatts` - exactly what the process drives for this cell. */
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
  /** Today's cells (see `DmctwChartCell`). `rows` is these cells sampled
   * per minute through curveShape.ts - the same curve
   * `AquariumProfileChart` draws from them (AGENTS_TO_DO.md 2026-10-05:
   * the chart and the real output used to be two different curves). */
  chartCells: DmctwChartCell[];
  /** Cell width (minutes) for `chartCells` - a curve's own
   * `step_minutes` for flat/spectrum, `1440` (one flat cell spanning
   * the whole day) for constant. */
  chartCellUnits: number;
  /** Item 4 (AGENTS_TO_DO.md 2026-09-20) - Control tab's own dynamic
   * Y-axis ceiling, so the chart's peak touches exactly 100% at WHDAY =
   * the ACTIVE leaf's own `max_total_wh` - `nativePeak x
   * (maxTotalWh / totalWh)`, i.e. today's native channel-sum peak scaled
   * by the exact same `scaleHeadroom` ratio `max_total_wh` is built from
   * (uniform scaling preserves proportions, so the new peak after that
   * scale is exactly `nativePeak * scaleHeadroom`). Read from whichever
   * SPECIFIC leaf (`resolved.leafType`/`leafId`) resolves for TODAY,
   * not the container's own persisted MIN-aggregated-across-ALL-
   * children number - AGENTS.md's own "Item 3" analysis: those are a
   * different, more conservative quantity that generally won't let
   * today's own curve touch 100% even at its own reported ceiling.
   * `null` when the leaf's own MPT isn't computable yet (e.g. a Day
   * Curve/Light Profile with no channel-aware Plant split, or a
   * profile that's never been saved since some upstream MPT change). */
  referenceCeiling: { common: number | null; plant: number | null };
  /** Day periods (minutes) of today's resolved Day Profile - the Control
   * tab chart's blue period dividers, same as the Day Profiles tab's own
   * diagram (AGENTS_TO_DO.md 2026-09-27). Empty for a bare Day Curve /
   * Light Profile leaf, which has no periods. */
  periods: { start: number; end: number }[];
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
  return {
    rows,
    resolved: false,
    nativeTotalWh: 0,
    whCoefficient: 0,
    chartCells: [{ minute: 0, totalW: 0, plantW: 0, channelWatts: new Array(numChannels).fill(0) }],
    chartCellUnits: 1440,
    referenceCeiling: { common: null, plant: null },
    periods: [],
  };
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
// `leafType`/`leafId` (item 4, AGENTS_TO_DO.md 2026-09-20) - which
// SPECIFIC dailyCurve/lightProfile/dailyProfile row today's own
// resolution bottomed out at, carried through every recursive
// weekly/monthly/yearly hop unchanged (each just returns its own
// recursive call's result). Lets a caller look up that ONE leaf's own
// already-cached native `max_watts`/`total_wh`/`max_total_wh` columns
// directly - the container's own (MIN-aggregated-across-ALL-children)
// numbers are a DIFFERENT, more conservative quantity (AGENTS.md's own
// "Item 3" analysis) and would defeat the point of a per-day-specific
// reference ceiling.
type ResolvedDay =
  | { kind: "flat"; curve: CurveData; leafType: "dailyCurve"; leafId: number }
  | {
      kind: "spectrum";
      curve: CurveData;
      periods: PeriodData[];
      profilesById: Record<number, LightProfileData>;
      leafType: "dailyProfile";
      leafId: number;
    }
  | { kind: "constant"; profile: LightProfileData; leafType: "lightProfile"; leafId: number };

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
    return curve ? { kind: "flat", curve, leafType: "dailyCurve", leafId: id } : null;
  }
  if (type === "lightProfile") {
    const r = await pool.query<LightProfileData>(
      "SELECT base_power_watts, channel_spectrum FROM light_templates WHERE id = $1",
      [id],
    );
    return r.rows[0] ? { kind: "constant", profile: r.rows[0], leafType: "lightProfile", leafId: id } : null;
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
    return { kind: "spectrum", curve, periods: program.periods, profilesById, leafType: "dailyProfile", leafId: id };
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

// `spectrumOverrideId`'s own distribution (Test/Stop epic, AGENTS_TO_DO.md
// 2026-09-21) - a dailyCurve paired with a CHOSEN Spectrum Profile
// instead of `flatDistribute`'s equal-max-split - the curve's own
// Watts at this instant split by the override profile's own
// `channel_spectrum` percentages, same shape `spectrumDistribute`
// already uses for a real dailyProfile period, just without needing a
// `PeriodData` (the whole curve uses the ONE chosen profile).
function overrideDistribute(curvePowerAtCell: number, overrideProfile: LightProfileData, mainChannels: MainChannel[]): number[] {
  return mainChannels.map((c, i) => (c.enabled ? ((overrideProfile.channel_spectrum?.[i] ?? 0) / 100) * curvePowerAtCell : 0));
}

// Native (unscaled) per-channel Watts of each of today's cells - one
// cell per curve step (the Day Curves editor's own cell model), or one
// whole-day cell for a constant Light Profile. A Day Profile's period
// boundaries are rounded to the curve's step, so each cell lies in
// exactly one period.
function nativeCellsFor(
  resolved: ResolvedDay,
  mainChannels: MainChannel[],
  overrideProfile: LightProfileData | null,
): { cells: { minute: number; channelWatts: number[] }[]; cellUnits: number } {
  if (resolved.kind === "constant") {
    return { cellUnits: MINUTES_PER_DAY, cells: [{ minute: 0, channelWatts: constantDistribute(resolved.profile, mainChannels) }] };
  }
  const step = resolved.curve.step_minutes;
  const cells = resampleToGrid(resolved.curve.points, step).map((point) => ({
    minute: point.minute,
    channelWatts:
      resolved.kind === "flat"
        ? overrideProfile
          ? overrideDistribute(point.powerWatts, overrideProfile, mainChannels)
          : flatDistribute(point.powerWatts, mainChannels)
        : spectrumDistribute(point.powerWatts, periodAtMinute(resolved.periods, point.minute), resolved.profilesById, mainChannels),
  }));
  return { cells, cellUnits: step };
}

// Per-minute rows from cells - each channel's own curve through
// curveShape.ts, sampled at the middle of each minute (the same moments
// `cellEnergyHours` integrates over, so Wh totals match the output).
// Every channel shares the cells' TOTAL zero flags as geometry, so the
// channel curves add up to exactly the total curve the chart draws.
function sampleRows(
  cells: { minute: number; channelWatts: number[] }[],
  cellUnits: number,
  numChannels: number,
  calcMethod: CalcMethod,
): number[][] {
  const shape = buildCurveShape(
    cells.map((c) => c.minute),
    cells.map((c) => c.channelWatts.every((w) => w === 0)),
    cellUnits,
    MINUTES_PER_DAY,
    calcMethod,
  );
  const rows: number[][] = [];
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    const row = new Array(numChannels).fill(0);
    for (const [k, w] of shapeWeightsAt(shape, minute + 0.5)) {
      cells[k].channelWatts.forEach((watts, i) => {
        row[i] += w * watts;
      });
    }
    rows.push(row.map((v) => Math.max(v, 0)));
  }
  return rows;
}

// Item 4's own reference ceiling - see `DmctwResult.referenceCeiling`'s
// own comment for the full "why the leaf's own MPT, not the container's"
// reasoning. The peak is today's native cells' own channel sum (each
// channel clamped to its max, as MPT's totals are), not the leaf's stored
// `max_watts`: that one is the curve's DECLARED ceiling (mpt.ts header),
// equal to the channels' sum only when a period's spectrum adds up to
// exactly 100% - the seeded templates don't (Sunny Day 305%, Moonlight
// 45%), and the chart then drew its peak far above its own 100% line
// (2026-10-19, the demo's light). The scale is the leaf's MPT headroom
// (`max_total_wh / total_wh`); `totalWh > 0` guards both a genuine
// divide-by-zero AND the "nothing to scale" case zeroResult already
// treats as "no ceiling" elsewhere in this file.
async function referenceCeilingFor(
  pool: Pool,
  resolved: ResolvedDay,
  nativeCells: { channelWatts: number[] }[],
  mainChannels: MainChannel[],
): Promise<{ common: number | null; plant: number | null }> {
  const table = TABLE_BY_TYPE[resolved.leafType];
  const r = await pool.query<{
    total_wh: number | null;
    max_total_wh: number | null;
    plant_wh: number | null;
    plant_max_total_wh: number | null;
  }>(`SELECT total_wh, max_total_wh, plant_wh, plant_max_total_wh FROM ${table} WHERE id = $1`, [resolved.leafId]);
  const row = r.rows[0];
  if (!row) return { common: null, plant: null };
  let peak = 0;
  let plantPeak = 0;
  for (const cell of nativeCells) {
    let total = 0;
    let plant = 0;
    mainChannels.forEach((ch, i) => {
      if (!ch.enabled) return;
      const native = cell.channelWatts[i] ?? 0;
      const watts = ch.maxPowerWatts !== undefined ? Math.min(native, ch.maxPowerWatts) : native;
      total += watts;
      if (ch.isPlant) plant += watts;
    });
    peak = Math.max(peak, total);
    plantPeak = Math.max(plantPeak, plant);
  }
  const scale = (peakWatts: number, totalWh: number | null, maxTotalWh: number | null) =>
    totalWh !== null && totalWh > 0 && maxTotalWh !== null ? peakWatts * (maxTotalWh / totalWh) : null;
  return {
    common: scale(peak, row.total_wh, row.max_total_wh),
    plant: scale(plantPeak, row.plant_wh, row.plant_max_total_wh),
  };
}

export async function computeDmctw(
  pool: Pool,
  mainChannels: MainChannel[],
  calcMethod: CalcMethod,
  params: ComputeDmctwParams,
): Promise<DmctwResult> {
  const resolved = await resolveDay(pool, params.activeProfileType, params.activeProfileId, params.today);
  if (!resolved) return zeroResult(mainChannels.length);

  // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - only fetched/used
  // when the resolved leaf is a bare dailyCurve AND the caller asked
  // for a spectrum override (`ComputeDmctwParams.spectrumOverrideId`'s
  // own comment) - `null` for every other resolved kind, or when no
  // override id was given, in which case `flatDistribute`'s own
  // equal-split behavior is unchanged from before this epic.
  let overrideProfile: LightProfileData | null = null;
  if (resolved.kind === "flat" && params.spectrumOverrideId !== undefined) {
    const r = await pool.query<LightProfileData>(
      "SELECT base_power_watts, channel_spectrum FROM light_templates WHERE id = $1",
      [params.spectrumOverrideId],
    );
    overrideProfile = r.rows[0] ?? null;
  }

  const numChannels = mainChannels.length;
  const { cells: nativeCells, cellUnits } = nativeCellsFor(resolved, mainChannels, overrideProfile);

  // Native (unscaled) Wh/day of the curve actually driven - each row is
  // exactly 1 minute = 1/60 hour.
  let nativeTotalWh = 0;
  for (const row of sampleRows(nativeCells, cellUnits, numChannels, calcMethod)) {
    for (const w of row) nativeTotalWh += w / 60;
  }
  const whCoefficient = nativeTotalWh > 0 ? params.whDay / nativeTotalWh : 0;

  // Clamped to each channel's own `maxPowerWatts` AFTER WHDAY scaling -
  // a hardware safety floor, not optional. This means WHDAY is a
  // best-effort target, not a guarantee: if the resolved profile's own
  // native (unscaled) shape already asks a channel for more than its
  // configured max at some moment (a spectrum/curve authored without
  // that specific channel's own cap in mind - the clamp exists exactly
  // for this), the actually-delivered Wh for the day can come in below
  // WHDAY even though `whCoefficient` was computed to hit it exactly.
  // Verified live (2026-09-13): a test profile whose spectrum implied
  // ~35W on a 25W-capped channel at the curve's own peak delivered
  // ~341 Wh against a requested/native 416 Wh - correct, not a bug.
  // The clamp is applied to the CELLS, before the curve is built: the
  // smooth curve never exceeds its largest cell (curveShape.ts), so the
  // cap still holds at every minute, and the chart drawn from these same
  // cells shows exactly what the channels get.
  const chartCells: DmctwChartCell[] = nativeCells.map((cell) => {
    const channelWatts = cell.channelWatts.map((w, i) => {
      const scaled = w * whCoefficient;
      const cap = mainChannels[i]?.maxPowerWatts;
      return cap !== undefined ? Math.min(scaled, cap) : scaled;
    });
    let totalW = 0;
    let plantW = 0;
    mainChannels.forEach((ch, i) => {
      if (!ch.enabled) return;
      totalW += channelWatts[i];
      if (ch.isPlant) plantW += channelWatts[i];
    });
    return { minute: cell.minute, totalW, plantW, channelWatts };
  });
  const rows: DmctwRow[] = sampleRows(chartCells, cellUnits, numChannels, calcMethod).map((channelWatts, minute) => ({
    minute,
    channelWatts,
  }));
  const chartCellUnits = cellUnits;
  const referenceCeiling = await referenceCeilingFor(pool, resolved, nativeCells, mainChannels);

  const periods = resolved.kind === "spectrum" ? resolved.periods.map((p) => ({ start: p.start, end: p.end })) : [];

  return { rows, resolved: true, nativeTotalWh, whCoefficient, chartCells, chartCellUnits, referenceCeiling, periods };
}
