import type { Pool } from "pg";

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
// - maxWatts: instantaneous peak Watts the profile can ever demand.
// - plantWh: Wh/day drawn by channels flagged `isPlant` in the
//   process's own `mainChannels` config.
// - totalWh: Wh/day drawn by every enabled channel (Plant or not) -
//   Plant is always <= Total.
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
}

interface MainChannel {
  enabled?: boolean;
  isPlant?: boolean;
}

export const TABLE_BY_TYPE: Record<ProfileType, string> = {
  dailyCurve: "power_curves",
  lightProfile: "light_templates",
  dailyProfile: "light_programs",
  weeklyProfile: "weekly_profiles",
  monthlyProfile: "monthly_profiles",
  yearlyProfile: "yearly_profiles",
};

const EMPTY_MPT: Mpt = { maxWatts: null, plantWh: null, totalWh: null };

// `processes` is nexus-edge core's own table, reachable here because
// core's apiPlugins.ts hands this plugin the same shared `pool` it
// uses itself (api.ts's own header comment) - a plain SELECT against
// it, no import of core's own route module needed. Assumes a single
// aquarium-light-control process instance (same assumption the rest
// of this plugin already makes - no `process_id` column on any
// profile table).
async function getMainChannels(pool: Pool): Promise<MainChannel[]> {
  const result = await pool.query<{ config: { mainChannels?: MainChannel[] } }>(
    "SELECT config FROM processes WHERE kind = 'aquarium-light-control' LIMIT 1",
  );
  return result.rows[0]?.config?.mainChannels ?? [];
}

function periodAtMinute<T extends { start: number; end: number }>(periods: T[], minute: number): T {
  return periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1];
}

function computeDailyCurveMpt(curve: { points: { powerWatts: number }[] }): Mpt {
  const maxWatts = Math.max(...curve.points.map((p) => p.powerWatts), 0);
  // Same as the UI's own (pre-existing) computeMaxPlant for dailyCurve
  // - a bare curve has no spectrum/channel breakdown attached, so
  // Plant/Total aren't computable at this level alone.
  return { maxWatts, plantWh: null, totalWh: null };
}

function computeLightProfileMpt(
  profile: { base_power_watts: number; channel_spectrum: number[] },
  mainChannels: MainChannel[],
): Mpt {
  const maxWatts = profile.base_power_watts;
  let plantSpectrum = 0;
  let totalSpectrum = 0;
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled) return;
    const s = profile.channel_spectrum?.[i] ?? 0;
    totalSpectrum += s;
    if (ch.isPlant) plantSpectrum += s;
  });
  if (totalSpectrum === 0) return { maxWatts, plantWh: null, totalWh: null };
  const totalWh = maxWatts * 24 * (totalSpectrum / 100);
  const plantWh = maxWatts * 24 * (plantSpectrum / 100);
  return { maxWatts, plantWh, totalWh };
}

function computeDailyProfileMpt(
  program: { periods: { start: number; end: number; lightProfileId: number | null }[] },
  curve: { step_minutes: number; points: { minute: number; powerWatts: number }[] },
  mainChannels: MainChannel[],
  profilesById: Record<number, { channel_spectrum: number[] }>,
): Mpt {
  // `Max` matches the Day Profiles list's own convention (and the
  // UI's own computeMaxPlant) - the underlying curve's own declared
  // ceiling, not a per-cell channel-weighted sum.
  const maxWatts = Math.max(...curve.points.map((pt) => pt.powerWatts), 0);
  const hours = curve.step_minutes / 60;
  let plantWh = 0;
  let totalWh = 0;
  curve.points.forEach((point) => {
    const period = periodAtMinute(program.periods, point.minute);
    const profile = period?.lightProfileId != null ? profilesById[period.lightProfileId] : null;
    mainChannels.forEach((ch, i) => {
      if (!ch.enabled || !profile) return;
      const spectrum = profile.channel_spectrum?.[i] ?? 0;
      const watts = (spectrum / 100) * point.powerWatts;
      totalWh += watts * hours;
      if (ch.isPlant) plantWh += watts * hours;
    });
  });
  return { maxWatts, plantWh, totalWh };
}

// Weighted-average aggregation for the three "container" levels
// (weekly/monthly/yearly) - each child period contributes its own
// already-stored MPT, weighted by how many days of the container it
// covers. Max is a plain max (peak across the whole container, not an
// average); Plant/Total are day-weighted averages (Wh/day, so a
// container's own Wh/day is the average of its days' own Wh/day, not
// a sum - summing would keep growing with container length instead of
// converging to "typical day").
function aggregateMpt(entries: { mpt: Mpt | undefined; days: number }[]): Mpt {
  const totalDays = entries.reduce((sum, e) => sum + e.days, 0);
  if (totalDays === 0) return EMPTY_MPT;
  let maxWatts: number | null = null;
  let plantSum = 0;
  let plantDays = 0;
  let totalSum = 0;
  let totalDaysWithValue = 0;
  for (const { mpt, days } of entries) {
    if (!mpt || days === 0) continue;
    if (mpt.maxWatts !== null) maxWatts = maxWatts === null ? mpt.maxWatts : Math.max(maxWatts, mpt.maxWatts);
    if (mpt.plantWh !== null) {
      plantSum += mpt.plantWh * days;
      plantDays += days;
    }
    if (mpt.totalWh !== null) {
      totalSum += mpt.totalWh * days;
      totalDaysWithValue += days;
    }
  }
  return {
    maxWatts,
    plantWh: plantDays > 0 ? plantSum / plantDays : null,
    totalWh: totalDaysWithValue > 0 ? totalSum / totalDaysWithValue : null,
  };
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
  const result = await pool.query<{ id: number; max_watts: number | null; plant_wh: number | null; total_wh: number | null }>(
    `SELECT id, max_watts, plant_wh, total_wh FROM ${table} WHERE id = ANY($1)`,
    [ids],
  );
  return Object.fromEntries(
    result.rows.map((row) => [row.id, { maxWatts: row.max_watts, plantWh: row.plant_wh, totalWh: row.total_wh }]),
  );
}

async function computeMpt(pool: Pool, mainChannels: MainChannel[], type: ProfileType, id: number): Promise<Mpt | null> {
  if (type === "dailyCurve") {
    const r = await pool.query("SELECT points FROM power_curves WHERE id = $1", [id]);
    if (!r.rows[0]) return null;
    return computeDailyCurveMpt(r.rows[0]);
  }
  if (type === "lightProfile") {
    const r = await pool.query("SELECT base_power_watts, channel_spectrum FROM light_templates WHERE id = $1", [id]);
    if (!r.rows[0]) return null;
    return computeLightProfileMpt(r.rows[0], mainChannels);
  }
  if (type === "dailyProfile") {
    const r = await pool.query("SELECT periods, power_curve_id FROM light_programs WHERE id = $1", [id]);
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
  await pool.query(`UPDATE ${table} SET max_watts = $1, plant_wh = $2, total_wh = $3 WHERE id = $4`, [
    mpt.maxWatts,
    mpt.plantWh,
    mpt.totalWh,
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
  const mainChannels = await getMainChannels(pool);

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
