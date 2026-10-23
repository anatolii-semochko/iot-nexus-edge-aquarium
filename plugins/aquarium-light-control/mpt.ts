import type { Pool } from "pg";
import { buildCurveShape, cellEnergyHours, MINUTES_PER_DAY, resampleToGrid, type CalcMethod } from "./curveShape.ts";

// Cascading MPT (Max/Plant/Total) recalculation - AGENTS_TO_DO.md
// 2026-09-13 Seasons/profile-hierarchy spec, execution plan step 7.
// "MPT кожного профайлу - це його ВЛАСНІ 'рідні' (немасштабовані
// WHDAY) Max/Plant/Total" (2026-09-12 Q&A) - every function here
// computes the UNSCALED native values of a single profile row, using
// only that row's own data plus its already-stored children's own MPT
// (never descending all the way back to raw curve data through more
// than one level) - this is the whole reason migration 013 stores MPT
// on every level instead of only computing it live.
//
// Semantics per field, fixed across all 6 levels:
// - maxWatts: instantaneous peak Watts the profile can ever demand -
//   the curve/profile's own DECLARED ceiling, deliberately never
//   clamped per channel (AquariumLightControlProgramsTab.jsx's own
//   2026-09-15 fix - a channel-weighted sum distorts this exact value
//   for reasons unrelated to this file).
// - plantWh: Wh/day ACTUALLY drawn by channels flagged `isPlant` -
//   "actually" is load-bearing (AGENTS_TO_DO.md 2026-09-19, "Total -
//   кількість світла за день", the second "Total <= Max Total" round):
//   each channel's own native (unscaled) Watts is clamped to its own
//   `maxPowerWatts` BEFORE being summed into this integral, same as
//   `process.ts`'s own real AUTO/MANUAL clamp - this is the REAL
//   deliverable energy at native scale, not an idealized "as if no
//   channel ever clipped" sum. At the three container levels
//   (weekly/monthly/yearly) this is a plain MINIMUM across children,
//   not a day-weighted average (see `maxTotalWh` below for why - the
//   third "Total <= Max Total" round, "Month Profiles April: DOUBLE
//   FAIL").
// - totalWh: same idea as plantWh, but every enabled channel (Plant or
//   not) - Plant is always <= Total.
// - maxTotalWh: the largest WHDAY (Control tab's Total/Day dial) this
//   profile could absorb via UNIFORM scaling before any one enabled
//   channel would clip against its own `maxPowerWatts` ceiling and
//   distort the relative spectrum (migrations/018, AGENTS_TO_DO.md
//   2026-09-19 item 5 - "не можемо піднімати наш total більше [...]
//   без втрати спектру"). This is genuinely a different calculation
//   per level, not just a scaled totalWh:
//   - dailyProfile/lightProfile have a per-channel spectrum, so the
//     binding constraint is whichever (channel, moment) sits closest
//     to its own `maxPowerWatts` - the same clamp process.ts's own
//     AUTO/MANUAL branches already apply per channel
//     (`Math.min(targetW, channel.maxPowerWatts)`), just solved in
//     reverse for "how far can everything scale up together". Because
//     totalWh/plantWh are now themselves already clamped (see above),
//     the ratio driving this is always `cap / clampedWatts >= 1` -
//     `maxTotalWh` (and `plantMaxTotalWh`) can never come out below
//     their own native totalWh/plantWh anymore (2026-09-19, "Total не
//     може бути більшим за Max Total... або рівним, якщо в темплейті
//     є макс пік = 100%" - exactly the `clampedWatts === cap` case).
//   - dailyCurve has no channel breakdown at all, so its own headroom
//     is instead computed against the process's aggregate channel-max
//     ceiling ("просто інший розрахунок" - item 5's own words), same
//     clamp-first treatment against that aggregate ceiling.
//   - weekly/monthly/yearly take the MINIMUM of their children's own
//     maxTotalWh - AND, as of this round, totalWh/plantWh aggregate
//     the exact same way (previously a day-weighted average, which
//     broke `totalWh <= maxTotalWh` for any container mixing a low-
//     total/tight-ceiling child with high-total/loose-ceiling ones -
//     caught live via "Month Profiles April", whose own single Week
//     Profile child mixed 7 Day Profiles of wildly different
//     tightness). WHDAY is a single persistent dial, not reset per
//     day, so a container is only ever as safe/as-much-guaranteed as
//     its single tightest child. Proof this MIN/MIN pairing always
//     holds, for ANY mix of children: every child i already satisfies
//     total_i <= maxTotal_i (this same invariant, one level down). Let
//     j = argmin(maxTotal). Then min(total) <= total_j <= maxTotal_j
//     = min(maxTotal) - unconditionally.
// - plantMaxWatts: same as maxWatts, but the peak drawn by Plant-
//   flagged channels ALONE (migrations/019, AGENTS_TO_DO.md 2026-09-19
//   - "Total" already split common/plant on Wh, Max/Max Total never
//     did, so a Plant-heavy setup had no way to see its own Plant-only
//     peak). Aggregates the same way as maxWatts (plain MAX).
// - plantMaxTotalWh: NOT an independently-computed ceiling - WHDAY is
//   one single global dial, there's no separate "Plant-only" scale
//   factor to solve for, so this is just the SAME `scaleHeadroom`
//   ratio maxTotalWh already uses, applied to plantWh instead of
//   totalWh. Aggregates the same way as maxTotalWh (MIN, not a
//   weighted average).
// A value is `null` when it genuinely isn't computable (e.g. a Day
// Profile referencing a deleted/missing Power Curve) - same "-"
// rendering convention the UI's own (pre-existing) computeMaxPlant
// already uses for "not available".

export type ProfileType =
  | "dailyCurve"
  | "lightProfile"
  | "dailyProfile"
  | "weeklyProfile"
  | "monthlyProfile"
  | "yearlyProfile";

export interface Mpt {
  maxWatts: number | null;
  plantWh: number | null;
  totalWh: number | null;
  maxTotalWh: number | null;
  plantMaxWatts: number | null;
  plantMaxTotalWh: number | null;
}

interface MainChannel {
  enabled?: boolean;
  isPlant?: boolean;
  maxPowerWatts?: number;
}

export const TABLE_BY_TYPE: Record<ProfileType, string> = {
  dailyCurve: "power_curves",
  lightProfile: "light_templates",
  dailyProfile: "light_programs",
  weeklyProfile: "weekly_profiles",
  monthlyProfile: "monthly_profiles",
  yearlyProfile: "yearly_profiles",
};

const EMPTY_MPT: Mpt = {
  maxWatts: null,
  plantWh: null,
  totalWh: null,
  maxTotalWh: null,
  plantMaxWatts: null,
  plantMaxTotalWh: null,
};

// `processes` is nexus-edge core's own table, reachable here because
// core's apiPlugins.ts hands this plugin the same shared `pool` it
// uses itself (api.ts's own header comment) - a plain SELECT against
// it, no import of core's own route module needed.
//
// Every light its own library (migration 045 - templates, curves,
// programs, week/month/year profiles belong to an aquarium-light-control
// process): a row's stored metrics (Wh, max W) are computed against its
// own light's channel limits - the process the row belongs to.
async function getMainChannels(pool: Pool, processId: number): Promise<MainChannel[]> {
  const result = await pool.query<{ config: { mainChannels?: MainChannel[] } }>(
    "SELECT config FROM processes WHERE id = $1",
    [processId],
  );
  return result.rows[0]?.config?.mainChannels ?? [];
}

/** The light process a library row belongs to. */
async function processOfRow(pool: Pool, type: ProfileType, id: number): Promise<number | null> {
  const r = await pool.query<{ process_id: number }>(`SELECT process_id FROM ${TABLE_BY_TYPE[type]} WHERE id = $1`, [id]);
  return r.rows[0]?.process_id ?? null;
}

function periodAtMinute<T extends { start: number; end: number }>(periods: T[], minute: number): T {
  return periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1];
}

// Hours each of the curve's cells contributes to the day's Wh, for the
// curve the process really drives (curveShape.ts - smooth cells near a
// 0W stretch give up part of their area to the ramp, so a plain
// `watts * step` sum would overstate them). `zeroCells` is the geometry
// - for a Day Profile, cells whose channels all get 0W, the same flags
// dmctw.ts builds the real output from. This row's own `calc_method`:
// the process uses the ACTIVE row's method, so a container whose own
// method differs from a child's can differ from these stored numbers -
// the Control tab's live chart/Max always reflect the real one.
function energyHours(
  grid: { minute: number }[],
  zeroCells: boolean[],
  stepMinutes: number,
  calcMethod: CalcMethod,
): number[] {
  return cellEnergyHours(buildCurveShape(grid.map((p) => p.minute), zeroCells, stepMinutes, MINUTES_PER_DAY, calcMethod));
}

function computeDailyCurveMpt(
  curve: { step_minutes: number; calc_method: CalcMethod; points: { minute: number; powerWatts: number }[] },
  mainChannels: MainChannel[],
): Mpt {
  const maxWatts = Math.max(...curve.points.map((p) => p.powerWatts), 0);
  // Same as the UI's own (pre-existing) computeMaxPlant for dailyCurve
  // - a bare curve has no spectrum/channel breakdown attached, so
  // Plant/Total aren't computable at this level alone.
  //
  // maxTotalWh still is, using the process's own aggregate channel-max
  // ceiling as the stand-in for "the one channel closest to clipping"
  // that a spectrum-aware level would use instead (this function's own
  // header comment). Clamped against that aggregate ceiling BEFORE
  // integrating (2026-09-19, "Total не може бути більшим за Max
  // Total") - a curve whose own declared peak already exceeds the
  // system's aggregate capacity would otherwise produce a maxTotalWh
  // below its own raw integral; in practice this ceiling is generous
  // enough that clamping rarely changes anything, but it keeps the
  // same "headroom ratio is always >= 1" guarantee the spectrum-aware
  // levels below now have.
  const grid = resampleToGrid(curve.points, curve.step_minutes);
  const hours = energyHours(grid, grid.map((p) => p.powerWatts === 0), curve.step_minutes, curve.calc_method);
  const systemMaxPower = mainChannels.reduce((sum, ch) => (ch.enabled ? sum + (ch.maxPowerWatts ?? 0) : sum), 0);
  const clampedTotalWh = grid.reduce((sum, p, k) => sum + Math.min(p.powerWatts, systemMaxPower) * hours[k], 0);
  const clampedMaxWatts = Math.min(maxWatts, systemMaxPower);
  const maxTotalWh = systemMaxPower > 0 && clampedMaxWatts > 0 ? clampedTotalWh * (systemMaxPower / clampedMaxWatts) : null;
  return { maxWatts, plantWh: null, totalWh: null, maxTotalWh, plantMaxWatts: null, plantMaxTotalWh: null };
}

function computeLightProfileMpt(
  profile: { base_power_watts: number; channel_spectrum: number[] },
  mainChannels: MainChannel[],
): Mpt {
  const maxWatts = profile.base_power_watts;
  let totalSpectrum = 0;
  let totalWh = 0;
  let plantWh = 0;
  let plantMaxWatts = 0;
  // Constant profile - each enabled channel's own Watts is the same
  // at every minute of the day, so its own headroom ratio (this
  // function's own header comment) is a single number, not a scan
  // over time like computeDailyProfileMpt below. Each channel's own
  // native Watts is clamped to its own `maxPowerWatts` BEFORE being
  // folded into totalWh/plantWh (2026-09-19, "Total - кількість
  // світла за день... реально") - the ratio below is then always
  // `cap / clampedWatts >= 1` (equals exactly 1 for whichever channel
  // was actually clamped), never < 1.
  let scaleHeadroom = Infinity;
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled) return;
    const s = profile.channel_spectrum?.[i] ?? 0;
    totalSpectrum += s;
    const nativeWatts = maxWatts * (s / 100);
    const clampedWatts = ch.maxPowerWatts !== undefined ? Math.min(nativeWatts, ch.maxPowerWatts) : nativeWatts;
    totalWh += clampedWatts * 24;
    if (ch.isPlant) {
      plantWh += clampedWatts * 24;
      plantMaxWatts += clampedWatts;
    }
    if (ch.maxPowerWatts !== undefined && clampedWatts > 0) {
      scaleHeadroom = Math.min(scaleHeadroom, ch.maxPowerWatts / clampedWatts);
    }
  });
  if (totalSpectrum === 0) {
    return { maxWatts, plantWh: null, totalWh: null, maxTotalWh: null, plantMaxWatts: null, plantMaxTotalWh: null };
  }
  const maxTotalWh = isFinite(scaleHeadroom) ? totalWh * scaleHeadroom : null;
  const plantMaxTotalWh = isFinite(scaleHeadroom) ? plantWh * scaleHeadroom : null;
  return { maxWatts, plantWh, totalWh, maxTotalWh, plantMaxWatts, plantMaxTotalWh };
}

function computeDailyProfileMpt(
  program: { calc_method: CalcMethod; periods: { start: number; end: number; lightProfileId: number | null }[] },
  curve: { step_minutes: number; points: { minute: number; powerWatts: number }[] },
  mainChannels: MainChannel[],
  profilesById: Record<number, { channel_spectrum: number[] }>,
): Mpt {
  // `Max` matches the Day Profiles list's own convention (and the
  // UI's own computeMaxPlant) - the underlying curve's own declared
  // ceiling, not a per-cell channel-weighted sum.
  const maxWatts = Math.max(...curve.points.map((pt) => pt.powerWatts), 0);
  const grid = resampleToGrid(curve.points, curve.step_minutes);
  const nativeByCell = grid.map((point) => {
    const period = periodAtMinute(program.periods, point.minute);
    const profile = period?.lightProfileId != null ? profilesById[period.lightProfileId] : null;
    return mainChannels.map((ch, i) =>
      ch.enabled && profile ? ((profile.channel_spectrum?.[i] ?? 0) / 100) * point.powerWatts : 0,
    );
  });
  const hours = energyHours(
    grid,
    nativeByCell.map((watts) => watts.every((w) => w === 0)),
    curve.step_minutes,
    program.calc_method,
  );
  let plantWh = 0;
  let totalWh = 0;
  let plantMaxWatts = 0;
  // Minimum headroom ratio across every (channel, minute) combination
  // the whole day - the single tightest one is what bounds how far the
  // whole day can be scaled up before it clips (function's own header
  // comment). Each (channel, minute)'s own native Watts is clamped to
  // that channel's own `maxPowerWatts` BEFORE being folded into
  // totalWh/plantWh (2026-09-19, "Total - кількість світла за день...
  // реально") - the ratio below is then always `cap / clampedWatts >=
  // 1`, never < 1.
  let scaleHeadroom = Infinity;
  nativeByCell.forEach((nativeWattsByChannel, k) => {
    let plantWattsAtMinute = 0;
    mainChannels.forEach((ch, i) => {
      if (!ch.enabled) return;
      const nativeWatts = nativeWattsByChannel[i];
      const watts = ch.maxPowerWatts !== undefined ? Math.min(nativeWatts, ch.maxPowerWatts) : nativeWatts;
      totalWh += watts * hours[k];
      if (ch.isPlant) {
        plantWh += watts * hours[k];
        plantWattsAtMinute += watts;
      }
      if (ch.maxPowerWatts !== undefined && watts > 0) {
        scaleHeadroom = Math.min(scaleHeadroom, ch.maxPowerWatts / watts);
      }
    });
    plantMaxWatts = Math.max(plantMaxWatts, plantWattsAtMinute);
  });
  const maxTotalWh = isFinite(scaleHeadroom) ? totalWh * scaleHeadroom : null;
  const plantMaxTotalWh = isFinite(scaleHeadroom) ? plantWh * scaleHeadroom : null;
  return { maxWatts, plantWh, totalWh, maxTotalWh, plantMaxWatts, plantMaxTotalWh };
}

// Aggregation for the three "container" levels (weekly/monthly/
// yearly) - each child period contributes its own already-stored MPT.
// Max/plantMaxWatts are a plain MAX (peak across the whole container,
// not an average - the biggest instantaneous demand ANY single day
// could hit).
//
// totalWh/plantWh/maxTotalWh/plantMaxTotalWh are all a plain MINIMUM
// across children - NOT a day-weighted average for totalWh/plantWh
// like an earlier version of this function used (AGENTS_TO_DO.md
// 2026-09-19, third "Total <= Max Total" round - "Month Profiles
// April: DOUBLE FAIL"). WHDAY is one persistent dial, not reset per
// day, so a container is only ever as safe/as-much-light-guaranteed as
// its single tightest child, no matter how many days the rest of the
// container spans - the same reasoning `maxTotalWh` already used, now
// applied to `totalWh` too so the two aggregate the same way. This
// isn't just consistent, it's REQUIRED for `totalWh <= maxTotalWh` to
// keep holding at every container level for every possible mix of
// children - a day-weighted average of totalWh is NOT guaranteed to
// stay under a plain minimum of maxTotalWh (a Week mixing one
// low-total/tight-ceiling day with several high-total/loose-ceiling
// days can average well above its own tightest ceiling). Proof this
// MIN/MIN pairing always holds: every child i already satisfies
// total_i <= maxTotal_i (the leaf-level invariant, or this same
// container-level invariant one level down). Let j = argmin(maxTotal).
// Then min(total) <= total_j <= maxTotal_j = min(maxTotal) - QED,
// unconditionally, regardless of how many children or how they're
// weighted by day-span.
function aggregateMpt(entries: { mpt: Mpt | undefined; days: number }[]): Mpt {
  const totalDays = entries.reduce((sum, e) => sum + e.days, 0);
  if (totalDays === 0) return EMPTY_MPT;
  let maxWatts: number | null = null;
  let plantWh: number | null = null;
  let totalWh: number | null = null;
  let maxTotalWh: number | null = null;
  let plantMaxWatts: number | null = null;
  let plantMaxTotalWh: number | null = null;
  for (const { mpt, days } of entries) {
    if (!mpt || days === 0) continue;
    if (mpt.maxWatts !== null) maxWatts = maxWatts === null ? mpt.maxWatts : Math.max(maxWatts, mpt.maxWatts);
    if (mpt.plantWh !== null) plantWh = plantWh === null ? mpt.plantWh : Math.min(plantWh, mpt.plantWh);
    if (mpt.totalWh !== null) totalWh = totalWh === null ? mpt.totalWh : Math.min(totalWh, mpt.totalWh);
    if (mpt.maxTotalWh !== null) {
      maxTotalWh = maxTotalWh === null ? mpt.maxTotalWh : Math.min(maxTotalWh, mpt.maxTotalWh);
    }
    if (mpt.plantMaxWatts !== null) {
      plantMaxWatts = plantMaxWatts === null ? mpt.plantMaxWatts : Math.max(plantMaxWatts, mpt.plantMaxWatts);
    }
    if (mpt.plantMaxTotalWh !== null) {
      plantMaxTotalWh = plantMaxTotalWh === null ? mpt.plantMaxTotalWh : Math.min(plantMaxTotalWh, mpt.plantMaxTotalWh);
    }
  }
  return { maxWatts, plantWh, totalWh, maxTotalWh, plantMaxWatts, plantMaxTotalWh };
}

interface WeeklyPeriod {
  dailyProfileId: number | null;
}

function computeWeeklyProfileMpt(weekly: { periods: WeeklyPeriod[] }, dailyMptById: Record<number, Mpt>): Mpt {
  const entries = weekly.periods.map((p) => ({
    mpt: p.dailyProfileId != null ? dailyMptById[p.dailyProfileId] : undefined,
    days: 1,
  }));
  return aggregateMpt(entries);
}

interface ContainerPeriod {
  startDay?: number;
  startMonth?: number;
  type: "dailyProfile" | "weeklyProfile" | "monthlyProfile";
  templateId: number | null;
}

function mptForPeriod(
  period: ContainerPeriod,
  dailyMptById: Record<number, Mpt>,
  weeklyMptById: Record<number, Mpt>,
  monthlyMptById: Record<number, Mpt>,
): Mpt | undefined {
  if (period.templateId === null) return undefined;
  if (period.type === "dailyProfile") return dailyMptById[period.templateId];
  if (period.type === "weeklyProfile") return weeklyMptById[period.templateId];
  return monthlyMptById[period.templateId];
}

// Both monthlyProfile (day-of-month, 1-31) and yearlyProfile
// (day-of-year via `doy`) share the same "no explicit end, next
// period's own start implies it" shape (migrations/015-016's own
// header comments) - this computes each period's own day-span from a
// plain sorted list of start values plus the container's own total
// day count.
function periodDaySpans(starts: number[], totalDays: number): number[] {
  return starts.map((start, i) => {
    const next = i + 1 < starts.length ? starts[i + 1] : totalDays + 1;
    return next - start;
  });
}

function computeMonthlyProfileMpt(
  monthly: { periods: (ContainerPeriod & { startDay: number })[] },
  dailyMptById: Record<number, Mpt>,
  weeklyMptById: Record<number, Mpt>,
): Mpt {
  const spans = periodDaySpans(
    monthly.periods.map((p) => p.startDay),
    31,
  );
  const entries = monthly.periods.map((p, i) => ({
    mpt: mptForPeriod(p, dailyMptById, weeklyMptById, {}),
    days: spans[i],
  }));
  return aggregateMpt(entries);
}

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function dayOfYear(month: number, day: number): number {
  let total = 0;
  for (let m = 1; m < month; m++) total += MONTH_DAYS[m - 1];
  return total + day;
}

function computeYearlyProfileMpt(
  yearly: { periods: (ContainerPeriod & { startMonth: number; startDay: number })[] },
  dailyMptById: Record<number, Mpt>,
  weeklyMptById: Record<number, Mpt>,
  monthlyMptById: Record<number, Mpt>,
): Mpt {
  const spans = periodDaySpans(
    yearly.periods.map((p) => dayOfYear(p.startMonth, p.startDay)),
    366,
  );
  const entries = yearly.periods.map((p, i) => ({
    mpt: mptForPeriod(p, dailyMptById, weeklyMptById, monthlyMptById),
    days: spans[i],
  }));
  return aggregateMpt(entries);
}

async function loadMptById(pool: Pool, type: ProfileType, ids: number[]): Promise<Record<number, Mpt>> {
  if (ids.length === 0) return {};
  const table = TABLE_BY_TYPE[type];
  const result = await pool.query<{
    id: number;
    max_watts: number | null;
    plant_wh: number | null;
    total_wh: number | null;
    max_total_wh: number | null;
    plant_max_watts: number | null;
    plant_max_total_wh: number | null;
  }>(
    `SELECT id, max_watts, plant_wh, total_wh, max_total_wh, plant_max_watts, plant_max_total_wh FROM ${table} WHERE id = ANY($1)`,
    [ids],
  );
  return Object.fromEntries(
    result.rows.map((row) => [
      row.id,
      {
        maxWatts: row.max_watts,
        plantWh: row.plant_wh,
        totalWh: row.total_wh,
        maxTotalWh: row.max_total_wh,
        plantMaxWatts: row.plant_max_watts,
        plantMaxTotalWh: row.plant_max_total_wh,
      },
    ]),
  );
}

async function computeMpt(pool: Pool, mainChannels: MainChannel[], type: ProfileType, id: number): Promise<Mpt | null> {
  if (type === "dailyCurve") {
    const r = await pool.query("SELECT step_minutes, points, calc_method FROM power_curves WHERE id = $1", [id]);
    if (!r.rows[0]) return null;
    return computeDailyCurveMpt(r.rows[0], mainChannels);
  }
  if (type === "lightProfile") {
    const r = await pool.query("SELECT base_power_watts, channel_spectrum FROM light_templates WHERE id = $1", [id]);
    if (!r.rows[0]) return null;
    return computeLightProfileMpt(r.rows[0], mainChannels);
  }
  if (type === "dailyProfile") {
    const r = await pool.query("SELECT periods, power_curve_id, calc_method FROM light_programs WHERE id = $1", [id]);
    const program = r.rows[0];
    if (!program) return null;
    if (program.power_curve_id === null) return EMPTY_MPT;
    const curveR = await pool.query("SELECT step_minutes, points FROM power_curves WHERE id = $1", [
      program.power_curve_id,
    ]);
    if (!curveR.rows[0]) return EMPTY_MPT;
    const profilesR = await pool.query("SELECT id, channel_spectrum FROM light_templates");
    const profilesById = Object.fromEntries(profilesR.rows.map((p) => [p.id, p]));
    return computeDailyProfileMpt(program, curveR.rows[0], mainChannels, profilesById);
  }
  if (type === "weeklyProfile") {
    const r = await pool.query("SELECT periods FROM weekly_profiles WHERE id = $1", [id]);
    const weekly = r.rows[0];
    if (!weekly) return null;
    const dailyIds = [...new Set(weekly.periods.map((p: WeeklyPeriod) => p.dailyProfileId).filter((v: number | null) => v !== null))] as number[];
    const dailyMptById = await loadMptById(pool, "dailyProfile", dailyIds);
    return computeWeeklyProfileMpt(weekly, dailyMptById);
  }
  if (type === "monthlyProfile") {
    const r = await pool.query("SELECT periods FROM monthly_profiles WHERE id = $1", [id]);
    const monthly = r.rows[0];
    if (!monthly) return null;
    const dailyIds = uniqueTemplateIds(monthly.periods, "dailyProfile");
    const weeklyIds = uniqueTemplateIds(monthly.periods, "weeklyProfile");
    const dailyMptById = await loadMptById(pool, "dailyProfile", dailyIds);
    const weeklyMptById = await loadMptById(pool, "weeklyProfile", weeklyIds);
    return computeMonthlyProfileMpt(monthly, dailyMptById, weeklyMptById);
  }
  // yearlyProfile
  const r = await pool.query("SELECT periods FROM yearly_profiles WHERE id = $1", [id]);
  const yearly = r.rows[0];
  if (!yearly) return null;
  const dailyIds = uniqueTemplateIds(yearly.periods, "dailyProfile");
  const weeklyIds = uniqueTemplateIds(yearly.periods, "weeklyProfile");
  const monthlyIds = uniqueTemplateIds(yearly.periods, "monthlyProfile");
  const dailyMptById = await loadMptById(pool, "dailyProfile", dailyIds);
  const weeklyMptById = await loadMptById(pool, "weeklyProfile", weeklyIds);
  const monthlyMptById = await loadMptById(pool, "monthlyProfile", monthlyIds);
  return computeYearlyProfileMpt(yearly, dailyMptById, weeklyMptById, monthlyMptById);
}

function uniqueTemplateIds(periods: ContainerPeriod[], type: ContainerPeriod["type"]): number[] {
  return [
    ...new Set(
      periods
        .filter((p) => p.type === type)
        .map((p) => p.templateId)
        .filter((v): v is number => v !== null),
    ),
  ];
}

async function storeMpt(pool: Pool, type: ProfileType, id: number, mpt: Mpt): Promise<void> {
  const table = TABLE_BY_TYPE[type];
  await pool.query(
    `UPDATE ${table} SET max_watts = $1, plant_wh = $2, total_wh = $3, max_total_wh = $4, plant_max_watts = $5, plant_max_total_wh = $6 WHERE id = $7`,
    [mpt.maxWatts, mpt.plantWh, mpt.totalWh, mpt.maxTotalWh, mpt.plantMaxWatts, mpt.plantMaxTotalWh, id],
  );
}

// Proactive conflict detection (AGENTS_TO_DO.md 2026-09-20, migration
// 020) - a SEPARATE concept from `maxTotalWh` above, even though both
// stem from the same "spectrum% x curve power exceeds a channel's own
// cap" trap. `maxTotalWh` answers "how far can WHDAY scale before this
// clips" (a ceiling number, always well-defined); `hasConflict`
// answers "did the DESIGNER already tell this channel to draw more
// than its cap allows, at native scale, before any WHDAY scaling at
// all" - a boolean the user asked to catch and block Save on at edit
// time (`AquariumLightControlProgramsTab.jsx`'s own live
// `findClippingPeriods`, this is that same check ported server-side so
// it can be cascaded and persisted for the LIST tables/tab badges,
// which can't re-fetch every curve/profile on every render the way a
// single open editor can).
//
// Only `dailyProfile`/`weeklyProfile`/`monthlyProfile`/`yearlyProfile`
// get a `has_conflict` column (migration 020) - `dailyCurve`/
// `lightProfile` have no periods of their own to check, so are never
// conflict-computed directly, only ever a period's *reference*. A
// period referencing one of those two types directly (monthly/yearly
// periods can) never itself flags a conflict by that reference alone -
// same scope `mptForPeriod` above already has (it too only resolves
// dailyProfile/weeklyProfile/monthlyProfile references, not a bare
// curve/profile at container level - a pre-existing gap this doesn't
// widen).
export interface Conflict {
  hasConflict: boolean;
  conflictPeriods: number[];
}

const EMPTY_CONFLICT: Conflict = { hasConflict: false, conflictPeriods: [] };

export const CONFLICT_CAPABLE = new Set<ProfileType>(["dailyProfile", "weeklyProfile", "monthlyProfile", "yearlyProfile"]);

// Server-side twin of `AquariumLightControlProgramsTab.jsx`'s own
// `findClippingPeriods` - same criterion, same "only the curve's own
// points need checking" reasoning (period boundaries are always
// rounded to a multiple of the curve's own `step_minutes`, so they
// land exactly on a breakpoint, and linear/raw interpolation between
// two breakpoints never exceeds the greater of its two endpoints).
function computeDailyProfileConflict(
  program: { periods: { start: number; end: number; lightProfileId: number | null }[] },
  curve: { points: { minute: number; powerWatts: number }[] },
  mainChannels: MainChannel[],
  profilesById: Record<number, { channel_spectrum: number[] }>,
): Conflict {
  const conflictPeriods: number[] = [];
  program.periods.forEach((period, i) => {
    const profile = period.lightProfileId != null ? profilesById[period.lightProfileId] : null;
    if (!profile) return;
    const inRange = curve.points.filter((p) => p.minute >= period.start && p.minute < period.end);
    const clips = inRange.some((point) =>
      mainChannels.some((ch, idx) => {
        if (!ch.enabled || ch.maxPowerWatts === undefined) return false;
        const spectrum = profile.channel_spectrum?.[idx] ?? 0;
        return (spectrum / 100) * point.powerWatts > ch.maxPowerWatts;
      }),
    );
    if (clips) conflictPeriods.push(i);
  });
  return { hasConflict: conflictPeriods.length > 0, conflictPeriods };
}

// Container levels don't recompute anything of their own - a period
// simply INHERITS whichever conflict status its referenced child
// already has stored (bottom-up cascade order guarantees the child is
// already fresh by the time its parent is computed, same guarantee
// `computeMpt`'s own `loadMptById` already relies on).
function computeWeeklyProfileConflict(weekly: { periods: WeeklyPeriod[] }, dailyConflictById: Record<number, boolean>): Conflict {
  const conflictPeriods: number[] = [];
  weekly.periods.forEach((p, i) => {
    if (p.dailyProfileId != null && dailyConflictById[p.dailyProfileId]) conflictPeriods.push(i);
  });
  return { hasConflict: conflictPeriods.length > 0, conflictPeriods };
}

function computeContainerConflict(
  periods: ContainerPeriod[],
  conflictById: Partial<Record<ProfileType, Record<number, boolean>>>,
): Conflict {
  const conflictPeriods: number[] = [];
  periods.forEach((p, i) => {
    if (p.templateId == null || !CONFLICT_CAPABLE.has(p.type)) return;
    if (conflictById[p.type]?.[p.templateId]) conflictPeriods.push(i);
  });
  return { hasConflict: conflictPeriods.length > 0, conflictPeriods };
}

async function loadConflictById(pool: Pool, type: ProfileType, ids: number[]): Promise<Record<number, boolean>> {
  if (ids.length === 0) return {};
  const table = TABLE_BY_TYPE[type];
  const result = await pool.query<{ id: number; has_conflict: boolean }>(
    `SELECT id, has_conflict FROM ${table} WHERE id = ANY($1)`,
    [ids],
  );
  return Object.fromEntries(result.rows.map((row) => [row.id, row.has_conflict]));
}

async function computeConflict(pool: Pool, mainChannels: MainChannel[], type: ProfileType, id: number): Promise<Conflict | null> {
  if (!CONFLICT_CAPABLE.has(type)) return null;
  if (type === "dailyProfile") {
    const r = await pool.query("SELECT periods, power_curve_id FROM light_programs WHERE id = $1", [id]);
    const program = r.rows[0];
    if (!program) return null;
    if (program.power_curve_id === null) return EMPTY_CONFLICT;
    const curveR = await pool.query("SELECT points FROM power_curves WHERE id = $1", [program.power_curve_id]);
    if (!curveR.rows[0]) return EMPTY_CONFLICT;
    const profilesR = await pool.query("SELECT id, channel_spectrum FROM light_templates");
    const profilesById = Object.fromEntries(profilesR.rows.map((p) => [p.id, p]));
    return computeDailyProfileConflict(program, curveR.rows[0], mainChannels, profilesById);
  }
  if (type === "weeklyProfile") {
    const r = await pool.query("SELECT periods FROM weekly_profiles WHERE id = $1", [id]);
    const weekly = r.rows[0];
    if (!weekly) return null;
    const dailyIds = [
      ...new Set(weekly.periods.map((p: WeeklyPeriod) => p.dailyProfileId).filter((v: number | null) => v !== null)),
    ] as number[];
    const dailyConflictById = await loadConflictById(pool, "dailyProfile", dailyIds);
    return computeWeeklyProfileConflict(weekly, dailyConflictById);
  }
  if (type === "monthlyProfile") {
    const r = await pool.query("SELECT periods FROM monthly_profiles WHERE id = $1", [id]);
    const monthly = r.rows[0];
    if (!monthly) return null;
    const dailyIds = uniqueTemplateIds(monthly.periods, "dailyProfile");
    const weeklyIds = uniqueTemplateIds(monthly.periods, "weeklyProfile");
    const dailyConflictById = await loadConflictById(pool, "dailyProfile", dailyIds);
    const weeklyConflictById = await loadConflictById(pool, "weeklyProfile", weeklyIds);
    return computeContainerConflict(monthly.periods, { dailyProfile: dailyConflictById, weeklyProfile: weeklyConflictById });
  }
  // yearlyProfile
  const r = await pool.query("SELECT periods FROM yearly_profiles WHERE id = $1", [id]);
  const yearly = r.rows[0];
  if (!yearly) return null;
  const dailyIds = uniqueTemplateIds(yearly.periods, "dailyProfile");
  const weeklyIds = uniqueTemplateIds(yearly.periods, "weeklyProfile");
  const monthlyIds = uniqueTemplateIds(yearly.periods, "monthlyProfile");
  const dailyConflictById = await loadConflictById(pool, "dailyProfile", dailyIds);
  const weeklyConflictById = await loadConflictById(pool, "weeklyProfile", weeklyIds);
  const monthlyConflictById = await loadConflictById(pool, "monthlyProfile", monthlyIds);
  return computeContainerConflict(yearly.periods, {
    dailyProfile: dailyConflictById,
    weeklyProfile: weeklyConflictById,
    monthlyProfile: monthlyConflictById,
  });
}

async function storeConflict(pool: Pool, type: ProfileType, id: number, conflict: Conflict): Promise<void> {
  const table = TABLE_BY_TYPE[type];
  await pool.query(`UPDATE ${table} SET has_conflict = $1, conflict_periods = $2 WHERE id = $3`, [
    conflict.hasConflict,
    JSON.stringify(conflict.conflictPeriods),
    id,
  ]);
}

// Every level that can hold a period referencing `type`/`id` - walked
// upward one hop at a time, `recalcAndCascade` below recurses through
// however many hops actually exist. dailyCurve/lightProfile both feed
// into dailyProfile, but via different columns (`power_curve_id` vs a
// period's own `lightProfileId`), everything from dailyProfile upward
// shares the same generic period `{type, templateId}` shape.
async function findParents(pool: Pool, type: ProfileType, id: number): Promise<{ type: ProfileType; id: number }[]> {
  const parents: { type: ProfileType; id: number }[] = [];

  if (type === "dailyCurve") {
    const r = await pool.query<{ id: number }>("SELECT id FROM light_programs WHERE power_curve_id = $1", [id]);
    parents.push(...r.rows.map((row) => ({ type: "dailyProfile" as const, id: row.id })));
  }
  if (type === "lightProfile") {
    const r = await pool.query<{ id: number }>(
      `SELECT DISTINCT id FROM light_programs, jsonb_array_elements(periods) AS period
       WHERE (period->>'lightProfileId')::int = $1`,
      [id],
    );
    parents.push(...r.rows.map((row) => ({ type: "dailyProfile" as const, id: row.id })));
  }
  if (type === "dailyProfile") {
    const r = await pool.query<{ id: number }>(
      `SELECT DISTINCT id FROM weekly_profiles, jsonb_array_elements(periods) AS period
       WHERE (period->>'dailyProfileId')::int = $1`,
      [id],
    );
    parents.push(...r.rows.map((row) => ({ type: "weeklyProfile" as const, id: row.id })));
  }
  if (type === "dailyProfile" || type === "weeklyProfile") {
    const r = await pool.query<{ id: number }>(
      `SELECT DISTINCT id FROM monthly_profiles, jsonb_array_elements(periods) AS period
       WHERE period->>'type' = $1 AND (period->>'templateId')::int = $2`,
      [type, id],
    );
    parents.push(...r.rows.map((row) => ({ type: "monthlyProfile" as const, id: row.id })));
  }
  if (type === "dailyProfile" || type === "weeklyProfile" || type === "monthlyProfile") {
    const r = await pool.query<{ id: number }>(
      `SELECT DISTINCT id FROM yearly_profiles, jsonb_array_elements(periods) AS period
       WHERE period->>'type' = $1 AND (period->>'templateId')::int = $2`,
      [type, id],
    );
    parents.push(...r.rows.map((row) => ({ type: "yearlyProfile" as const, id: row.id })));
  }
  return parents;
}

// Fixed hierarchy depth, used to order phase 2 below strictly bottom-
// up. dailyCurve and lightProfile share level 0 - neither is ever a
// parent of the other, both only ever feed into dailyProfile.
const LEVEL_INDEX: Record<ProfileType, number> = {
  dailyCurve: 0,
  lightProfile: 0,
  dailyProfile: 1,
  weeklyProfile: 2,
  monthlyProfile: 3,
  yearlyProfile: 4,
};

// Entry point - call after every successful CREATE/UPDATE of any of
// the 6 profile tables.
//
// Two phases, not a single recursive walk: a naive "recompute a node,
// then immediately recurse into each parent" walk mis-computes a
// parent that has more than one affected child in the same cascade
// (e.g. two Day Profiles both referencing the one Light Profile just
// edited, both feeding the same Week Profile) - whichever child's
// branch reaches that parent first "claims" it and marks it visited,
// so the second child's own fresh value never gets folded in and the
// parent silently ends up reflecting only one of its two children.
// Caught live during this feature's own development (2026-09-13) -
// a Week Profile's stored Max came back as one Day Profile's own Max
// instead of the max across both.
//
// Phase 1 (`affected`) does a plain reachability walk - collect every
// transitively-affected node, compute nothing yet, order doesn't
// matter. Phase 2 recomputes+stores strictly bottom-up by level, so
// by the time any node is computed, every node below it in the
// hierarchy that this same cascade touches has already been written -
// regardless of how many separate branches led to it.
export async function recalcAndCascade(pool: Pool, type: ProfileType, id: number): Promise<void> {
  // a cascade stays within one light's library - its references are its own
  const processId = await processOfRow(pool, type, id);
  if (processId === null) return;
  const mainChannels = await getMainChannels(pool, processId);

  const affected = new Map<string, { type: ProfileType; id: number }>();
  const queue: { type: ProfileType; id: number }[] = [{ type, id }];
  while (queue.length > 0) {
    const node = queue.shift()!;
    const key = `${node.type}:${node.id}`;
    if (affected.has(key)) continue;
    affected.set(key, node);
    queue.push(...(await findParents(pool, node.type, node.id)));
  }

  const ordered = [...affected.values()].sort((a, b) => LEVEL_INDEX[a.type] - LEVEL_INDEX[b.type]);
  for (const node of ordered) {
    const mpt = await computeMpt(pool, mainChannels, node.type, node.id);
    if (mpt) await storeMpt(pool, node.type, node.id, mpt);
    const conflict = await computeConflict(pool, mainChannels, node.type, node.id);
    if (conflict) await storeConflict(pool, node.type, node.id, conflict);
  }
}

// Recomputes and stores MPT + conflicts for EVERY row of all 6 levels,
// bottom-up (same order guarantee as `recalcAndCascade`). Run once at
// API startup: stored MPT otherwise only refreshes when a row is saved,
// so a change to how MPT is computed (AGENTS_TO_DO.md 2026-10-05 -
// energy integrated from the real curve) or to the channel settings
// would leave every untouched row stale. A few dozen rows - cheap.
export async function recalcAll(pool: Pool): Promise<void> {
  const channelsOf = new Map<number, MainChannel[]>();
  const types = (Object.keys(LEVEL_INDEX) as ProfileType[]).sort((a, b) => LEVEL_INDEX[a] - LEVEL_INDEX[b]);
  for (const type of types) {
    const ids = await pool.query<{ id: number; process_id: number }>(`SELECT id, process_id FROM ${TABLE_BY_TYPE[type]} ORDER BY id`);
    for (const { id, process_id: processId } of ids.rows) {
      if (!channelsOf.has(processId)) channelsOf.set(processId, await getMainChannels(pool, processId));
      const mainChannels = channelsOf.get(processId)!;
      const mpt = await computeMpt(pool, mainChannels, type, id);
      if (mpt) await storeMpt(pool, type, id, mpt);
      const conflict = await computeConflict(pool, mainChannels, type, id);
      if (conflict) await storeConflict(pool, type, id, conflict);
    }
  }
}

// Convenience for route handlers: cascade, then re-fetch the just-
// saved row so the API response reflects its own freshly-computed MPT
// immediately, instead of the pre-cascade values `RETURNING *` from
// the original INSERT/UPDATE would otherwise still be holding.
export async function recalcAndReturn<T>(pool: Pool, type: ProfileType, table: string, id: number): Promise<T> {
  await recalcAndCascade(pool, type, id);
  const result = await pool.query<T>(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  return result.rows[0];
}
