import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { CONFLICT_CAPABLE, recalcAll, recalcAndReturn, TABLE_BY_TYPE, type ProfileType } from "./mpt.ts";
import { computeDmctw } from "./dmctw.ts";
import type { CalcMethod } from "./curveShape.ts";

// Light templates (Node Aquarium Light.txt, AGENTS_TO_DO.md 2026-08-23,
// item 3 "Templates") - see migrations/004_create_light_templates.sql's
// own header comment for the full schema reasoning. CRUD, same shape as
// nexus-edge core's own device-groups.ts/messageGroups.ts routes - no
// requireAuth here either, matching every sibling group-CRUD route
// there (README.md's own documented gap: per-endpoint API authorization
// isn't built yet, only UI login is).
//
// `pool` arrives as this plugin's own Fastify `opts`, not a `pg` import
// of its own - a bare `import { Pool } from "pg"` throws
// ERR_MODULE_NOT_FOUND at runtime (this file is dynamic-imported by
// core's apiPlugins.ts from an arbitrary on-disk location outside
// apps/api's own package, and `pg` is only hoisted under that package's
// own node_modules, confirmed live) - core's own apiPlugins.ts passes
// its already-open shared pool (`db.ts`) as the plugin's own opts
// instead, same "receive dependencies as arguments" reasoning
// process.ts's own `apiClient`/`logger` injection already uses.

interface LightTemplateRow {
  id: number;
  process_id: number;
  name: string;
  is_default: boolean;
  base_power_watts: number;
  channel_spectrum: number[];
  icon: string | null;
  description: string | null;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  created_at: string;
  updated_at: string;
}

interface PowerCurvePoint {
  minute: number;
  powerWatts: number;
}

interface PowerCurveRow {
  id: number;
  process_id: number;
  name: string;
  is_default: boolean;
  step_minutes: number;
  points: PowerCurvePoint[];
  description: string | null;
  calc_method: CalcMethod;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  created_at: string;
  updated_at: string;
}

interface LightProgramPeriod {
  start: number;
  end: number;
  lightProfileId: number | null;
}

// weeklyProfile ("Week Profiles" tab, AGENTS_TO_DO.md 2026-09-12
// Seasons/profile-hierarchy spec) - see
// migrations/014_create_weekly_profiles.sql's own header comment for
// the full schema reasoning. Always exactly 7 fixed slots in
// `WEEKDAYS` order - never added/removed/reordered, only which
// `dailyProfileId` sits in a slot ever changes.
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
type Weekday = (typeof WEEKDAYS)[number];

interface WeeklyProfilePeriod {
  weekday: Weekday;
  dailyProfileId: number | null;
}

interface WeeklyProfileRow {
  id: number;
  process_id: number;
  name: string;
  description: string | null;
  periods: WeeklyProfilePeriod[];
  calc_method: CalcMethod;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  has_conflict: boolean;
  conflict_periods: number[];
  created_at: string;
  updated_at: string;
}

function defaultWeeklyPeriods(): WeeklyProfilePeriod[] {
  return WEEKDAYS.map((weekday) => ({ weekday, dailyProfileId: null }));
}

// Exactly 7 slots, in the fixed Monday->Sunday order - a weeklyProfile
// is never a variable-length periods list (unlike monthly/yearly,
// below), so this checks array shape/order, not start/end coverage.
function isValidWeeklyPeriods(periods: WeeklyProfilePeriod[]): boolean {
  if (!Array.isArray(periods) || periods.length !== WEEKDAYS.length) return false;
  return periods.every((p, i) => p.weekday === WEEKDAYS[i] && (p.dailyProfileId === null || typeof p.dailyProfileId === "number"));
}

async function dailyProfileIdsExist(pool: Pool, processId: number, periods: WeeklyProfilePeriod[]): Promise<boolean> {
  const ids = [...new Set(periods.map((p) => p.dailyProfileId).filter((id): id is number => id !== null))];
  return idsExist(pool, "light_programs", processId, ids);
}

// The ids a row references - all of its own light's library (migration 045: every light its own).
async function idsExist(pool: Pool, table: string, processId: number, ids: number[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const result = await pool.query<{ count: string }>(`SELECT count(*) FROM ${table} WHERE id = ANY($1) AND process_id = $2`, [
    ids,
    processId,
  ]);
  return Number(result.rows[0].count) === ids.length;
}

// monthlyProfile ("Month Profiles" tab, AGENTS_TO_DO.md 2026-09-12
// Seasons/profile-hierarchy spec) - see
// migrations/015_create_monthly_profiles.sql's own header comment for
// the schema reasoning. Unlike weeklyProfile's fixed 7 slots, this is a
// VARIABLE-length periods list - the same start/next-start-is-end shape
// `light_programs.periods` already uses, just day-granularity (1-31,
// an ABSTRACT repeating slot number, not a real calendar day) instead
// of minute-granularity, and with a `type` field since a period can
// resolve to either a `dailyProfile` or a `weeklyProfile`.
type MonthlyPeriodType = "dailyProfile" | "weeklyProfile";

interface MonthlyProfilePeriod {
  startDay: number;
  type: MonthlyPeriodType;
  templateId: number | null;
}

interface MonthlyProfileRow {
  id: number;
  process_id: number;
  name: string;
  description: string | null;
  periods: MonthlyProfilePeriod[];
  calc_method: CalcMethod;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  has_conflict: boolean;
  conflict_periods: number[];
  created_at: string;
  updated_at: string;
}

function defaultMonthlyPeriods(dailyProfileId: number | null): MonthlyProfilePeriod[] {
  return [{ startDay: 1, type: "dailyProfile", templateId: dailyProfileId }];
}

// No explicit `end` per period (unlike light_programs' own periods) -
// the next period's own `startDay` (or day 31, for the last period) IS
// the implicit end, same "periods have no independent identity outside
// their own parent" reasoning migrations/009's own header comment gives
// for light_programs.periods. So this only has to check: at least one
// period, first starts at day 1, days strictly increasing (also
// guarantees no duplicates/no gaps-that-matter), everything within
// 1-31, and `type` is one of the two allowed values.
function isValidMonthlyPeriods(periods: MonthlyProfilePeriod[]): boolean {
  if (!Array.isArray(periods) || periods.length === 0) return false;
  if (periods[0].startDay !== 1) return false;
  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    if (p.startDay < 1 || p.startDay > 31) return false;
    if (p.type !== "dailyProfile" && p.type !== "weeklyProfile") return false;
    if (p.templateId !== null && typeof p.templateId !== "number") return false;
    if (i > 0 && p.startDay <= periods[i - 1].startDay) return false;
  }
  return true;
}

async function monthlyTemplateIdsExist(pool: Pool, processId: number, periods: MonthlyProfilePeriod[]): Promise<boolean> {
  const dailyIds = [
    ...new Set(periods.filter((p) => p.type === "dailyProfile").map((p) => p.templateId).filter((id): id is number => id !== null)),
  ];
  const weeklyIds = [
    ...new Set(periods.filter((p) => p.type === "weeklyProfile").map((p) => p.templateId).filter((id): id is number => id !== null)),
  ];
  return (await idsExist(pool, "light_programs", processId, dailyIds)) && idsExist(pool, "weekly_profiles", processId, weeklyIds);
}

// yearlyProfile ("Year Profiles" tab, AGENTS_TO_DO.md 2026-09-12
// Seasons/profile-hierarchy spec) - see
// migrations/016_create_yearly_profiles.sql's own header comment for
// the schema reasoning. Same variable-length periods shape as
// monthlyProfile, but `startMonth`/`startDay` are REAL calendar mm/dd
// values (this is the top of the hierarchy, the level that answers
// "what's active today"), and `type` extends to a third option -
// `monthlyProfile`.
type YearlyPeriodType = "dailyProfile" | "weeklyProfile" | "monthlyProfile";

interface YearlyProfilePeriod {
  startMonth: number;
  startDay: number;
  type: YearlyPeriodType;
  templateId: number | null;
}

interface YearlyProfileRow {
  id: number;
  process_id: number;
  name: string;
  description: string | null;
  periods: YearlyProfilePeriod[];
  calc_method: CalcMethod;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  has_conflict: boolean;
  conflict_periods: number[];
  created_at: string;
  updated_at: string;
}

// Jan->Dec day counts, Feb given as 29 (not 28) - deliberately
// permissive so a period can start on a leap day; real membership on
// any given real year is ordinary date-range comparison at DMCTW-
// compute time (2026-09-12 Q&A - "не окрема проблема формату даних"),
// this table only bounds what's a structurally valid mm/dd and orders
// periods against each other.
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function dayOfYear(month: number, day: number): number {
  let total = 0;
  for (let m = 1; m < month; m++) total += MONTH_DAYS[m - 1];
  return total + day;
}

function defaultYearlyPeriods(dailyProfileId: number | null): YearlyProfilePeriod[] {
  return [{ startMonth: 1, startDay: 1, type: "dailyProfile", templateId: dailyProfileId }];
}

// Same "no explicit end" reasoning as monthlyProfile's own
// `isValidMonthlyPeriods` - the next period's own mm/dd (or Dec 31 for
// the last one) is the implicit end. `dayOfYear` orders periods across
// month boundaries in one comparison instead of a nested (month, day)
// tuple compare.
function isValidYearlyPeriods(periods: YearlyProfilePeriod[]): boolean {
  if (!Array.isArray(periods) || periods.length === 0) return false;
  if (periods[0].startMonth !== 1 || periods[0].startDay !== 1) return false;
  let previousDoy = 0;
  for (const p of periods) {
    if (p.startMonth < 1 || p.startMonth > 12) return false;
    if (p.startDay < 1 || p.startDay > MONTH_DAYS[p.startMonth - 1]) return false;
    if (p.type !== "dailyProfile" && p.type !== "weeklyProfile" && p.type !== "monthlyProfile") return false;
    if (p.templateId !== null && typeof p.templateId !== "number") return false;
    const doy = dayOfYear(p.startMonth, p.startDay);
    if (doy <= previousDoy) return false;
    previousDoy = doy;
  }
  return true;
}

async function yearlyTemplateIdsExist(pool: Pool, processId: number, periods: YearlyProfilePeriod[]): Promise<boolean> {
  const dailyIds = [
    ...new Set(periods.filter((p) => p.type === "dailyProfile").map((p) => p.templateId).filter((id): id is number => id !== null)),
  ];
  const weeklyIds = [
    ...new Set(periods.filter((p) => p.type === "weeklyProfile").map((p) => p.templateId).filter((id): id is number => id !== null)),
  ];
  const monthlyIds = [
    ...new Set(periods.filter((p) => p.type === "monthlyProfile").map((p) => p.templateId).filter((id): id is number => id !== null)),
  ];
  return (
    (await idsExist(pool, "light_programs", processId, dailyIds)) &&
    (await idsExist(pool, "weekly_profiles", processId, weeklyIds)) &&
    idsExist(pool, "monthly_profiles", processId, monthlyIds)
  );
}

interface LightProgramRow {
  id: number;
  process_id: number;
  name: string;
  power_curve_id: number | null;
  is_active: boolean;
  periods: LightProgramPeriod[];
  description: string | null;
  calc_method: CalcMethod;
  max_watts: number | null;
  plant_wh: number | null;
  total_wh: number | null;
  max_total_wh: number | null;
  plant_max_watts: number | null;
  plant_max_total_wh: number | null;
  has_conflict: boolean;
  conflict_periods: number[];
  created_at: string;
  updated_at: string;
}

// Smooth/Raw DMCTW calculation method (AGENTS_TO_DO.md 2026-09-12 spec,
// migrations/017_add_calc_method.sql's own header comment) - every
// profile level except lightProfile (constant power, no curve to
// interpolate) has its own. Read by `dmctw.ts` at compute time from
// whichever row is the CURRENTLY ACTIVE one, not inherited from
// whatever it resolves down to. The type itself lives in curveShape.ts,
// next to what each method actually does.
function isValidCalcMethod(value: unknown): value is CalcMethod {
  return value === "smooth" || value === "raw";
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as { code: string }).code === "23505";
}

// A Power Curve is a fixed-size, evenly-spaced grid of segments - "24
// to 288 depending on step" (AGENTS_TO_DO.md 2026-09-01, the user's own
// words), NOT arbitrary freeform points - see
// migrations/008_create_power_curves.sql's own header comment. The UI
// enforces this by construction (resamples on every step change), this
// is the server-side backstop for anything that bypasses it.
function defaultPowerCurvePoints(stepMinutes: number): PowerCurvePoint[] {
  const count = 1440 / stepMinutes;
  return Array.from({ length: count }, (_, i) => ({ minute: i * stepMinutes, powerWatts: 0 }));
}

function isValidPowerCurveGrid(points: PowerCurvePoint[], stepMinutes: number): boolean {
  if (1440 % stepMinutes !== 0) return false;
  return points.length === 1440 / stepMinutes;
}

// "День повністю заповнений періодами" (AGENTS_TO_DO.md delete-
// protection Q&A) - periods must be contiguous and cover the whole day
// exactly: sorted by `start`, the first starts at 0, the last ends at
// 1440, and each period's `end` equals the next one's `start` (no gaps,
// no overlaps). The UI enforces this by construction (every boundary
// edit moves two neighbors together, migrations/009's own header
// comment) - this is the server-side backstop.
async function lightProfileIdsExist(pool: Pool, processId: number, periods: LightProgramPeriod[]): Promise<boolean> {
  const ids = [...new Set(periods.map((p) => p.lightProfileId).filter((id): id is number => id !== null))];
  return idsExist(pool, "light_templates", processId, ids);
}

function isValidPeriods(periods: LightProgramPeriod[]): boolean {
  if (periods.length === 0) return false;
  const sorted = [...periods].sort((a, b) => a.start - b.start);
  if (sorted[0].start !== 0) return false;
  if (sorted[sorted.length - 1].end !== 1440) return false;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].end <= sorted[i].start) return false;
    if (i > 0 && sorted[i].start !== sorted[i - 1].end) return false;
  }
  return true;
}

export default async function (
  app: FastifyInstance,
  {
    pool,
    triggerUrgentBroadcast,
    onProjectMigrationsApplied,
    registerAiTool,
  }: {
    pool: Pool;
    triggerUrgentBroadcast: (reason: string) => void;
    onProjectMigrationsApplied?: (fn: () => Promise<void>) => void;
    registerAiTool?: (tool: {
      name: string;
      description: string;
      input: Record<string, unknown>;
      processKind?: string;
      run(input: Record<string, unknown>, ctx: { instance: { processId: number | null } }): Promise<unknown>;
    }) => void;
  },
): Promise<void> {
  // Stored MPT (Total/Max Total Wh in every table) is otherwise refreshed
  // only when a row is saved - bring every row up to date with the
  // current calculation once per start, and again after project
  // migrations (they run once the api is up and may add profiles - e.g.
  // a project built on this one seeding its own). Not awaited at start:
  // routes don't depend on it, and a failure must not block the API.
  const recalc = () =>
    recalcAll(pool).catch((err) => {
      // a fresh database: this plugin's tables come with the migrations - the hook recalculates then
      // (or before its migration 045 - the library not per light yet: the hook again after it)
      if (["42P01", "42703"].includes((err as { code?: string }).code ?? "")) return;
      app.log.error({ err }, "aquarium-light-control: MPT recalculation failed");
    });
  void recalc();
  onProjectMigrationsApplied?.(recalc);

  // Every light its own library (migration 045): a list / a new row - of the light process asked
  // (`?processId=`); a row's own routes - its process (`process_id`), every guard and reference within it.
  const lightProcessOf = async (raw: unknown): Promise<{ id: number; channels: number } | null> => {
    const id = Number(raw);
    if (!Number.isInteger(id)) return null;
    const r = await pool.query<{ id: number; config: { mainChannels?: unknown[] } | null }>(
      "SELECT id, config FROM processes WHERE id = $1 AND kind = 'aquarium-light-control'",
      [id],
    );
    return r.rows[0] ? { id: r.rows[0].id, channels: r.rows[0].config?.mainChannels?.length ?? 0 } : null;
  };
  const NO_LIGHT = { error: "processId - an aquarium-light-control process - is required" };
  // "One is added by default, the last one isn't deleted" (Node Aquarium Light.txt): a light without a
  // library yet (a node added at run time - Library -> Add node) gets its default template (dark, one
  // share per its channel) and default power curve when its library is first read.
  const ensureDefaults = async (light: { id: number; channels: number }) => {
    await pool.query(
      `INSERT INTO light_templates (process_id, name, is_default, base_power_watts, channel_spectrum)
       SELECT $1, 'Default', true, 0, $2::jsonb WHERE NOT EXISTS (SELECT 1 FROM light_templates WHERE process_id = $1)`,
      [light.id, JSON.stringify(Array.from({ length: light.channels }, () => 0))],
    );
    await pool.query(
      `INSERT INTO power_curves (process_id, name, is_default, step_minutes, points)
       SELECT $1, 'Default', true, 30, $2::jsonb WHERE NOT EXISTS (SELECT 1 FROM power_curves WHERE process_id = $1)`,
      [light.id, JSON.stringify(defaultPowerCurvePoints(30))],
    );
  };

  app.get<{ Querystring: { processId?: string } }>("/light-templates", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    await ensureDefaults(light);
    const result = await pool.query<LightTemplateRow>("SELECT * FROM light_templates WHERE process_id = $1 ORDER BY is_default DESC, name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: {
      name: string;
      basePowerWatts?: number;
      channelSpectrum?: number[];
      icon?: string | null;
      description?: string | null;
    };
    Querystring: { processId?: string };
  }>("/light-templates", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
      const name = request.body.name?.trim();
      if (!name) return reply.code(400).send({ error: "name is required" });

      try {
        const result = await pool.query<LightTemplateRow>(
          `INSERT INTO light_templates (name, base_power_watts, channel_spectrum, icon, description, process_id)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [
            name,
            request.body.basePowerWatts ?? 0,
            // one share per channel of its light
            JSON.stringify(request.body.channelSpectrum ?? Array.from({ length: light.channels }, () => 0)),
            request.body.icon?.trim() || null,
            request.body.description?.trim() || null,
            light.id,
          ],
        );
        return reply.code(201).send(await recalcAndReturn(pool, "lightProfile", "light_templates", result.rows[0].id));
      } catch (err) {
        if (isUniqueViolation(err)) {
          return reply.code(409).send({ error: "a template with this name already exists" });
        }
        throw err;
      }
    },
  );

  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      basePowerWatts?: number;
      channelSpectrum?: number[];
      icon?: string | null;
      description?: string | null;
    };
  }>("/light-templates/:id", async (request, reply) => {
    const existing = await pool.query<LightTemplateRow>("SELECT * FROM light_templates WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "template not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const basePowerWatts = request.body.basePowerWatts ?? existing.rows[0].base_power_watts;
    const channelSpectrum = request.body.channelSpectrum ?? existing.rows[0].channel_spectrum;
    const icon = request.body.icon !== undefined ? request.body.icon?.trim() || null : existing.rows[0].icon;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;

    try {
      const result = await pool.query<LightTemplateRow>(
        `UPDATE light_templates SET name = $1, base_power_watts = $2, channel_spectrum = $3, icon = $4, description = $5, updated_at = now()
         WHERE id = $6 RETURNING *`,
        [name, basePowerWatts, JSON.stringify(channelSpectrum), icon, description, request.params.id],
      );
      return await recalcAndReturn(pool, "lightProfile", "light_templates", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a template with this name already exists" });
      }
      throw err;
    }
  });

  // Reassigns which single row is `is_default` - a plain UPDATE-then-
  // UPDATE, not needed atomically-together since the partial unique
  // index (migration) only guards "at most one true at a time", not
  // "at least one" mid-transaction.
  app.post<{ Params: { id: string } }>("/light-templates/:id/set-default", async (request, reply) => {
    const target = await pool.query<LightTemplateRow>("SELECT id, process_id FROM light_templates WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "template not found" });

    await pool.query("UPDATE light_templates SET is_default = false WHERE is_default = true AND process_id = $1", [target.rows[0].process_id]);
    const result = await pool.query<LightTemplateRow>(
      "UPDATE light_templates SET is_default = true, updated_at = now() WHERE id = $1 RETURNING *",
      [request.params.id],
    );
    return result.rows[0];
  });

  // "Один додаємо по замовчуванню автоматично, останній не видаляється"
  // (Node Aquarium Light.txt) - two guards: the default template can't
  // be deleted directly (set a different one as default first, so the
  // system is never left without one), and the last remaining template
  // can't be deleted at all (there must always be at least one to
  // choose from).
  app.delete<{ Params: { id: string } }>("/light-templates/:id", async (request, reply) => {
    const existing = await pool.query<LightTemplateRow>("SELECT * FROM light_templates WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "template not found" });

    if (existing.rows[0].is_default) {
      return reply.code(409).send({ error: "cannot delete the default template - set a different default first" });
    }

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM light_templates WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining template" });
    }

    // "задіяний в ієрархії вище - блокуємо" (AGENTS_TO_DO.md delete-
    // protection Q&A) - a Light Profile referenced by any Program's own
    // period (any program, not just the active one - an inactive
    // program can still be switched to later) can't be deleted.
    const inUse = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM light_programs, jsonb_array_elements(periods) AS period
         WHERE (period->>'lightProfileId')::int = $1
       )`,
      [request.params.id],
    );
    if (inUse.rows[0].exists) {
      return reply.code(409).send({ error: "cannot delete a template used by a Program's own period" });
    }

    await pool.query("DELETE FROM light_templates WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // Power Curves ("Часово-Рівневий темплейт", AGENTS_TO_DO.md 2026-09-01
  // Light Program Editor roadmap step 2) - see
  // migrations/008_create_power_curves.sql's own header comment for the
  // schema reasoning (points are `{minute, powerWatts}`). `is_default`
  // (migrations/012_add_power_curve_default.sql, 2026-09-06) reverses
  // that same file's own original note that "default" would live only
  // at the Program level - a direct, later user instruction extended
  // the same concept from light_templates here too. Same CRUD shape as
  // light_templates above, including set-default.
  app.get<{ Querystring: { processId?: string } }>("/power-curves", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    await ensureDefaults(light);
    const result = await pool.query<PowerCurveRow>("SELECT * FROM power_curves WHERE process_id = $1 ORDER BY is_default DESC, name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: {
      name: string;
      stepMinutes?: number;
      points?: PowerCurvePoint[];
      description?: string | null;
      calcMethod?: CalcMethod;
    };
    Querystring: { processId?: string };
  }>("/power-curves", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const stepMinutes = request.body.stepMinutes ?? 30;
    const points = request.body.points ?? defaultPowerCurvePoints(stepMinutes);
    if (!isValidPowerCurveGrid(points, stepMinutes)) {
      return reply.code(400).send({ error: "points must have exactly 1440/stepMinutes evenly-spaced entries" });
    }
    const calcMethod = request.body.calcMethod ?? "raw";
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<PowerCurveRow>(
        `INSERT INTO power_curves (name, step_minutes, points, description, calc_method, process_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [name, stepMinutes, JSON.stringify(points), request.body.description?.trim() || null, calcMethod, light.id],
      );
      return reply.code(201).send(await recalcAndReturn(pool, "dailyCurve", "power_curves", result.rows[0].id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a power curve with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      stepMinutes?: number;
      points?: PowerCurvePoint[];
      description?: string | null;
      calcMethod?: CalcMethod;
    };
  }>("/power-curves/:id", async (request, reply) => {
    const existing = await pool.query<PowerCurveRow>("SELECT * FROM power_curves WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "power curve not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const stepMinutes = request.body.stepMinutes ?? existing.rows[0].step_minutes;
    const points = request.body.points ?? existing.rows[0].points;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    const calcMethod = request.body.calcMethod ?? existing.rows[0].calc_method;
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }
    if (!isValidPowerCurveGrid(points, stepMinutes)) {
      return reply.code(400).send({ error: "points must have exactly 1440/stepMinutes evenly-spaced entries" });
    }

    try {
      const result = await pool.query<PowerCurveRow>(
        `UPDATE power_curves SET name = $1, step_minutes = $2, points = $3, description = $4, calc_method = $5, updated_at = now()
         WHERE id = $6 RETURNING *`,
        [name, stepMinutes, JSON.stringify(points), description, calcMethod, request.params.id],
      );
      return await recalcAndReturn(pool, "dailyCurve", "power_curves", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a power curve with this name already exists" });
      }
      throw err;
    }
  });

  // Reassigns which single row is `is_default` - same pattern as
  // light_templates' own set-default above.
  app.post<{ Params: { id: string } }>("/power-curves/:id/set-default", async (request, reply) => {
    const target = await pool.query<PowerCurveRow>("SELECT id, process_id FROM power_curves WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "power curve not found" });

    await pool.query("UPDATE power_curves SET is_default = false WHERE is_default = true AND process_id = $1", [target.rows[0].process_id]);
    const result = await pool.query<PowerCurveRow>(
      "UPDATE power_curves SET is_default = true, updated_at = now() WHERE id = $1 RETURNING *",
      [request.params.id],
    );
    return result.rows[0];
  });

  // "мінімум один лишається" (AGENTS_TO_DO.md, delete-protection Q&A) -
  // same "last remaining row can't be deleted" guard as light_templates
  // above, plus the "used by a Program -> blocked" half of that same
  // Q&A, now that light_programs exists (step 5) to check against, plus
  // the same "can't delete the default - set a different one first"
  // guard light_templates has always had.
  app.delete<{ Params: { id: string } }>("/power-curves/:id", async (request, reply) => {
    const existing = await pool.query<PowerCurveRow>("SELECT * FROM power_curves WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "power curve not found" });

    if (existing.rows[0].is_default) {
      return reply.code(409).send({ error: "cannot delete the default power curve - set a different default first" });
    }

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM power_curves WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining power curve" });
    }

    const inUse = await pool.query<{ count: string }>(
      "SELECT count(*) FROM light_programs WHERE power_curve_id = $1",
      [request.params.id],
    );
    if (Number(inUse.rows[0].count) > 0) {
      return reply.code(409).send({ error: "cannot delete a power curve used by a Program" });
    }

    await pool.query("DELETE FROM power_curves WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // Light Programs ("Редактор програм", AGENTS_TO_DO.md 2026-09-01
  // Light Program Editor roadmap step 5) - see
  // migrations/009_create_light_programs.sql's own header comment for
  // the schema reasoning. Same CRUD shape as light_templates, plus
  // set-active (same pattern as light_templates' own set-default).
  app.get<{ Querystring: { processId?: string } }>("/light-programs", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const result = await pool.query<LightProgramRow>("SELECT * FROM light_programs WHERE process_id = $1 ORDER BY is_active DESC, name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: {
      name: string;
      powerCurveId?: number | null;
      periods?: LightProgramPeriod[];
      description?: string | null;
      calcMethod?: CalcMethod;
    };
    Querystring: { processId?: string };
  }>("/light-programs", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const periods = request.body.periods ?? [{ start: 0, end: 1440, lightProfileId: null }];
    if (request.body.powerCurveId != null && !(await idsExist(pool, "power_curves", light.id, [request.body.powerCurveId]))) {
      return reply.code(400).send({ error: "the power curve doesn't exist for this light" });
    }
    if (!isValidPeriods(periods)) {
      return reply.code(400).send({ error: "periods must be contiguous and cover the full day (0 to 1440)" });
    }
    if (!(await lightProfileIdsExist(pool, light.id, periods))) {
      return reply.code(400).send({ error: "a period references a Light Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? "raw";
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<LightProgramRow>(
        `INSERT INTO light_programs (name, power_curve_id, periods, description, calc_method, process_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          name,
          request.body.powerCurveId ?? null,
          JSON.stringify(periods),
          request.body.description?.trim() || null,
          calcMethod,
          light.id,
        ],
      );
      return reply.code(201).send(await recalcAndReturn(pool, "dailyProfile", "light_programs", result.rows[0].id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a program with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: {
      name?: string;
      powerCurveId?: number | null;
      periods?: LightProgramPeriod[];
      description?: string | null;
      calcMethod?: CalcMethod;
    };
  }>("/light-programs/:id", async (request, reply) => {
    const existing = await pool.query<LightProgramRow>("SELECT * FROM light_programs WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "program not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const powerCurveId = request.body.powerCurveId !== undefined ? request.body.powerCurveId : existing.rows[0].power_curve_id;
    const periods = request.body.periods ?? existing.rows[0].periods;
    if (powerCurveId != null && !(await idsExist(pool, "power_curves", existing.rows[0].process_id, [powerCurveId]))) {
      return reply.code(400).send({ error: "the power curve doesn't exist for this light" });
    }
    const calcMethod = request.body.calcMethod ?? existing.rows[0].calc_method;
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    if (!isValidPeriods(periods)) {
      return reply.code(400).send({ error: "periods must be contiguous and cover the full day (0 to 1440)" });
    }
    if (!(await lightProfileIdsExist(pool, existing.rows[0].process_id, periods))) {
      return reply.code(400).send({ error: "a period references a Light Profile that doesn't exist" });
    }

    try {
      const result = await pool.query<LightProgramRow>(
        `UPDATE light_programs SET name = $1, power_curve_id = $2, periods = $3, description = $4, calc_method = $5, updated_at = now()
         WHERE id = $6 RETURNING *`,
        [name, powerCurveId, JSON.stringify(periods), description, calcMethod, request.params.id],
      );
      return await recalcAndReturn(pool, "dailyProfile", "light_programs", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a program with this name already exists" });
      }
      throw err;
    }
  });

  app.post<{ Params: { id: string } }>("/light-programs/:id/set-active", async (request, reply) => {
    const target = await pool.query<LightProgramRow>("SELECT id, process_id FROM light_programs WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "program not found" });

    await pool.query("UPDATE light_programs SET is_active = false WHERE is_active = true AND process_id = $1", [target.rows[0].process_id]);
    const result = await pool.query<LightProgramRow>(
      "UPDATE light_programs SET is_active = true, updated_at = now() WHERE id = $1 RETURNING *",
      [request.params.id],
    );
    return result.rows[0];
  });

  // Same two guards as light_templates' own DELETE: can't delete the
  // active program (switch active first), can't delete the last
  // remaining one.
  app.delete<{ Params: { id: string } }>("/light-programs/:id", async (request, reply) => {
    const existing = await pool.query<LightProgramRow>("SELECT * FROM light_programs WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "program not found" });

    if (existing.rows[0].is_active) {
      return reply.code(409).send({ error: "cannot delete the active program - set a different one active first" });
    }

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM light_programs WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining program" });
    }

    await pool.query("DELETE FROM light_programs WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // weeklyProfile - see migrations/014_create_weekly_profiles.sql's own
  // header comment for the schema reasoning. No `is_default`/
  // `is_active` here (unlike the three tables above) - "which single
  // profile, of any of the six levels, is currently driving the
  // system" is a discriminated (type, id) reference that will live on
  // the process's own config once the Control tab's own type/template
  // selector exists (2026-09-12 spec, not built yet), not a per-table
  // boolean flag.
  app.get<{ Querystring: { processId?: string } }>("/weekly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const result = await pool.query<WeeklyProfileRow>("SELECT * FROM weekly_profiles WHERE process_id = $1 ORDER BY name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: { name: string; description?: string | null; periods?: WeeklyProfilePeriod[]; calcMethod?: CalcMethod };
    Querystring: { processId?: string };
  }>("/weekly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const periods = request.body.periods ?? defaultWeeklyPeriods();
    if (!isValidWeeklyPeriods(periods)) {
      return reply.code(400).send({ error: "periods must have exactly 7 entries, one per weekday in order" });
    }
    if (!(await dailyProfileIdsExist(pool, light.id, periods))) {
      return reply.code(400).send({ error: "a day references a Day Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? "raw";
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<WeeklyProfileRow>(
        `INSERT INTO weekly_profiles (name, description, periods, calc_method, process_id) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [name, request.body.description?.trim() || null, JSON.stringify(periods), calcMethod, light.id],
      );
      return reply.code(201).send(await recalcAndReturn(pool, "weeklyProfile", "weekly_profiles", result.rows[0].id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a week profile with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: { name?: string; description?: string | null; periods?: WeeklyProfilePeriod[]; calcMethod?: CalcMethod };
  }>("/weekly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<WeeklyProfileRow>("SELECT * FROM weekly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "week profile not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    const periods = request.body.periods ?? existing.rows[0].periods;
    if (!isValidWeeklyPeriods(periods)) {
      return reply.code(400).send({ error: "periods must have exactly 7 entries, one per weekday in order" });
    }
    if (!(await dailyProfileIdsExist(pool, existing.rows[0].process_id, periods))) {
      return reply.code(400).send({ error: "a day references a Day Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? existing.rows[0].calc_method;
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<WeeklyProfileRow>(
        `UPDATE weekly_profiles SET name = $1, description = $2, periods = $3, calc_method = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [name, description, JSON.stringify(periods), calcMethod, request.params.id],
      );
      return await recalcAndReturn(pool, "weeklyProfile", "weekly_profiles", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a week profile with this name already exists" });
      }
      throw err;
    }
  });

  // Same "last remaining can't be deleted" guard as every other profile
  // table, plus "in use by a higher level" - monthly/yearly profiles
  // can already reference a weeklyProfile by id in their own `periods`
  // (migrations/015-016), even though this project doesn't have any UI
  // to create those references yet.
  app.delete<{ Params: { id: string } }>("/weekly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<WeeklyProfileRow>("SELECT * FROM weekly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "week profile not found" });

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM weekly_profiles WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining week profile" });
    }

    const inUse = await pool.query<{ exists: boolean }>(
      `SELECT
         EXISTS (
           SELECT 1 FROM monthly_profiles, jsonb_array_elements(periods) AS period
           WHERE period->>'type' = 'weeklyProfile' AND (period->>'templateId')::int = $1
         )
         OR EXISTS (
           SELECT 1 FROM yearly_profiles, jsonb_array_elements(periods) AS period
           WHERE period->>'type' = 'weeklyProfile' AND (period->>'templateId')::int = $1
         ) AS exists`,
      [request.params.id],
    );
    if (inUse.rows[0].exists) {
      return reply.code(409).send({ error: "cannot delete a week profile used by a Month/Year Profile's own period" });
    }

    await pool.query("DELETE FROM weekly_profiles WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // monthlyProfile - see migrations/015_create_monthly_profiles.sql's
  // own header comment for the schema reasoning. Same "no is_default/
  // is_active" reasoning as weekly_profiles above.
  app.get<{ Querystring: { processId?: string } }>("/monthly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const result = await pool.query<MonthlyProfileRow>("SELECT * FROM monthly_profiles WHERE process_id = $1 ORDER BY name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: { name: string; description?: string | null; periods?: MonthlyProfilePeriod[]; calcMethod?: CalcMethod };
    Querystring: { processId?: string };
  }>("/monthly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const periods = request.body.periods ?? defaultMonthlyPeriods(null);
    if (!isValidMonthlyPeriods(periods)) {
      return reply
        .code(400)
        .send({ error: "periods must start at day 1, stay within 1-31, and have strictly increasing days" });
    }
    if (!(await monthlyTemplateIdsExist(pool, light.id, periods))) {
      return reply.code(400).send({ error: "a period references a Day/Week Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? "raw";
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<MonthlyProfileRow>(
        `INSERT INTO monthly_profiles (name, description, periods, calc_method, process_id) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [name, request.body.description?.trim() || null, JSON.stringify(periods), calcMethod, light.id],
      );
      return reply.code(201).send(await recalcAndReturn(pool, "monthlyProfile", "monthly_profiles", result.rows[0].id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a month profile with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: { name?: string; description?: string | null; periods?: MonthlyProfilePeriod[]; calcMethod?: CalcMethod };
  }>("/monthly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<MonthlyProfileRow>("SELECT * FROM monthly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "month profile not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    const periods = request.body.periods ?? existing.rows[0].periods;
    if (!isValidMonthlyPeriods(periods)) {
      return reply
        .code(400)
        .send({ error: "periods must start at day 1, stay within 1-31, and have strictly increasing days" });
    }
    if (!(await monthlyTemplateIdsExist(pool, existing.rows[0].process_id, periods))) {
      return reply.code(400).send({ error: "a period references a Day/Week Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? existing.rows[0].calc_method;
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<MonthlyProfileRow>(
        `UPDATE monthly_profiles SET name = $1, description = $2, periods = $3, calc_method = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [name, description, JSON.stringify(periods), calcMethod, request.params.id],
      );
      return await recalcAndReturn(pool, "monthlyProfile", "monthly_profiles", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a month profile with this name already exists" });
      }
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>("/monthly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<MonthlyProfileRow>("SELECT * FROM monthly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "month profile not found" });

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM monthly_profiles WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining month profile" });
    }

    const inUse = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM yearly_profiles, jsonb_array_elements(periods) AS period
         WHERE period->>'type' = 'monthlyProfile' AND (period->>'templateId')::int = $1
       ) AS exists`,
      [request.params.id],
    );
    if (inUse.rows[0].exists) {
      return reply.code(409).send({ error: "cannot delete a month profile used by a Year Profile's own period" });
    }

    await pool.query("DELETE FROM monthly_profiles WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // yearlyProfile - see migrations/016_create_yearly_profiles.sql's own
  // header comment for the schema reasoning. No "used by a higher
  // level" DELETE guard - this is the top of the hierarchy
  // (quarterlyProfile was dropped, 2026-09-12 decision), nothing
  // references a yearlyProfile from above.
  app.get<{ Querystring: { processId?: string } }>("/yearly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const result = await pool.query<YearlyProfileRow>("SELECT * FROM yearly_profiles WHERE process_id = $1 ORDER BY name", [light.id]);
    return result.rows;
  });

  app.post<{
    Body: { name: string; description?: string | null; periods?: YearlyProfilePeriod[]; calcMethod?: CalcMethod };
    Querystring: { processId?: string };
  }>("/yearly-profiles", async (request, reply) => {
    const light = await lightProcessOf(request.query.processId);
    if (!light) return reply.code(400).send(NO_LIGHT);
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const periods = request.body.periods ?? defaultYearlyPeriods(null);
    if (!isValidYearlyPeriods(periods)) {
      return reply
        .code(400)
        .send({ error: "periods must start at 01/01, use valid mm/dd values, and be in strictly increasing calendar order" });
    }
    if (!(await yearlyTemplateIdsExist(pool, light.id, periods))) {
      return reply.code(400).send({ error: "a period references a Day/Week/Month Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? "raw";
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<YearlyProfileRow>(
        `INSERT INTO yearly_profiles (name, description, periods, calc_method, process_id) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [name, request.body.description?.trim() || null, JSON.stringify(periods), calcMethod, light.id],
      );
      return reply.code(201).send(await recalcAndReturn(pool, "yearlyProfile", "yearly_profiles", result.rows[0].id));
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a year profile with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: { name?: string; description?: string | null; periods?: YearlyProfilePeriod[]; calcMethod?: CalcMethod };
  }>("/yearly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<YearlyProfileRow>("SELECT * FROM yearly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "year profile not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    const periods = request.body.periods ?? existing.rows[0].periods;
    if (!isValidYearlyPeriods(periods)) {
      return reply
        .code(400)
        .send({ error: "periods must start at 01/01, use valid mm/dd values, and be in strictly increasing calendar order" });
    }
    if (!(await yearlyTemplateIdsExist(pool, existing.rows[0].process_id, periods))) {
      return reply.code(400).send({ error: "a period references a Day/Week/Month Profile that doesn't exist" });
    }
    const calcMethod = request.body.calcMethod ?? existing.rows[0].calc_method;
    if (!isValidCalcMethod(calcMethod)) {
      return reply.code(400).send({ error: "calcMethod must be 'smooth' or 'raw'" });
    }

    try {
      const result = await pool.query<YearlyProfileRow>(
        `UPDATE yearly_profiles SET name = $1, description = $2, periods = $3, calc_method = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [name, description, JSON.stringify(periods), calcMethod, request.params.id],
      );
      return await recalcAndReturn(pool, "yearlyProfile", "yearly_profiles", result.rows[0].id);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a year profile with this name already exists" });
      }
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>("/yearly-profiles/:id", async (request, reply) => {
    const existing = await pool.query<YearlyProfileRow>("SELECT * FROM yearly_profiles WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "year profile not found" });

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM yearly_profiles WHERE process_id = $1", [
      existing.rows[0].process_id,
    ]);
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining year profile" });
    }

    await pool.query("DELETE FROM yearly_profiles WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });

  // The per-minute plan of a light process (DMCTW - dmctw.ts) with the
  // active profile's budget / conflict flags: GET /dmctw and the AI tool
  // `light.plan` below. `query` - an optional other (type, id) / WHDAY /
  // spectrum override, as the route's own query.
  const dmctwFor = async (
    processId: number,
    query: { profileType?: ProfileType; profileId?: string; whDay?: string; spectrumOverrideId?: string } = {},
  ) => {
    // Addressed by process id, never "the one aquarium-light-control
    // process" - several light nodes (one per aquarium of a fleet) each
    // have their own process with their own channels and active profile.
    const processResult = await pool.query<{
      config: {
        mainChannels?: { enabled?: boolean; isPlant?: boolean; maxPowerWatts?: number }[];
        activeProfileType?: ProfileType;
        activeProfileId?: number;
        whDay?: number;
      };
    }>("SELECT config FROM processes WHERE id = $1 AND kind = 'aquarium-light-control'", [processId]);
    const config = processResult.rows[0]?.config;
    if (!config) return { status: 404 as const, error: "aquarium-light-control process not found" };

    const activeProfileType = query.profileType ?? config.activeProfileType;
    const activeProfileId =
      query.profileId !== undefined ? Number(query.profileId) : config.activeProfileId;
    if (activeProfileType === undefined || activeProfileId === undefined) {
      return { status: 409 as const, error: "aquarium-light-control process has no active profile configured yet" };
    }
    const mainChannels = config.mainChannels ?? [];
    const whDay = query.whDay !== undefined ? Number(query.whDay) : (config.whDay ?? 0);

    // lightProfile has no `calc_method` column (constant power, no
    // curve to interpolate) - the value is never read for that type,
    // 'raw' here is just a type-safe placeholder.
    let calcMethod: CalcMethod = "raw";
    // Item 3 (AGENTS_TO_DO.md 2026-09-20, "Warning тільки при активному
    // темплейті") - the ACTIVE (type, id)'s own `max_total_wh`/
    // `has_conflict`, NOT whichever leaf resolves for today
    // (`computeDmctw`'s own `referenceCeiling` is that different,
    // per-day concept, item 4) - "чи такий темплейт застосовує", i.e.
    // whichever row the user actually selected, container or leaf
    // alike. `dailyCurve`/`lightProfile` never have `has_conflict`
    // (`CONFLICT_CAPABLE`) - selecting one directly can never itself be
    // "a conflicting template" in this sense.
    let activeMaxTotalWh: number | null = null;
    let activeHasConflict = false;
    if (activeProfileType !== "lightProfile") {
      const table = TABLE_BY_TYPE[activeProfileType];
      const hasConflictColumn = CONFLICT_CAPABLE.has(activeProfileType);
      const r = await pool.query<{ calc_method: CalcMethod; max_total_wh: number | null; has_conflict?: boolean }>(
        `SELECT calc_method, max_total_wh${hasConflictColumn ? ", has_conflict" : ""} FROM ${table} WHERE id = $1 AND process_id = $2`,
        [activeProfileId, processId],
      );
      if (r.rows[0]) {
        calcMethod = r.rows[0].calc_method;
        activeMaxTotalWh = r.rows[0].max_total_wh;
        activeHasConflict = r.rows[0].has_conflict ?? false;
      }
    } else {
      const r = await pool.query<{ max_total_wh: number | null }>(
        "SELECT max_total_wh FROM light_templates WHERE id = $1 AND process_id = $2",
        [activeProfileId, processId],
      );
      activeMaxTotalWh = r.rows[0]?.max_total_wh ?? null;
    }
    const overBudget = activeMaxTotalWh !== null && whDay > activeMaxTotalWh;
    const warning = overBudget || activeHasConflict;

    const spectrumOverrideId =
      query.spectrumOverrideId !== undefined ? Number(query.spectrumOverrideId) : undefined;
    const result = await computeDmctw(pool, mainChannels, calcMethod, {
      activeProfileType,
      activeProfileId,
      today: new Date(),
      whDay,
      spectrumOverrideId,
    });
    return {
      status: 200 as const,
      ...result,
      activeProfileType,
      activeProfileId,
      whDay,
      calcMethod,
      activeMaxTotalWh,
      activeHasConflict,
      overBudget,
      warning,
  };
  };

  // DMCTW ("Daily Minute-Channel Table of Watts", dmctw.ts's own header
  // comment) - the orchestrator's own AUTO-mode tick (process.ts) calls
  // this via `apiClient.request()` every tick (same escape-hatch
  // pattern it already uses for `/light-templates`, since process.ts
  // runs in a different container/process entirely and can't import
  // this plugin's own TS modules directly). Reads the currently active
  // (type, id) + WHDAY straight off the process's own config - no
  // request body/params needed, "today" is always the server's own
  // current date.
  // `profileType`/`profileId`/`whDay` query params (Test/Stop epic,
  // AGENTS_TO_DO.md 2026-09-21) - OPTIONAL override of whichever
  // (type, id) the process's own config says is currently active,
  // falling back to that when absent (unchanged behavior for the
  // Control tab's own live diagram, the only caller before this).
  // process.ts's own accelerated Test playback uses this to fetch an
  // ARBITRARY profile's per-minute table (e.g. a Day Curve/Day Profile
  // row a user is previewing) WITHOUT touching the process's persisted
  // `activeProfileType`/`activeProfileId` - `computeDmctw` itself was
  // already parameterized on these, only this route hardcoded reading
  // them from config.
  app.get<{
    Querystring: {
      processId?: string;
      profileType?: ProfileType;
      profileId?: string;
      whDay?: string;
      spectrumOverrideId?: string;
    };
  }>(
    "/dmctw",
    async (request, reply) => {
    if (request.query.processId === undefined) {
      return reply.code(400).send({ error: "processId is required" });
    }
    const { status, ...result } = await dmctwFor(Number(request.query.processId), request.query);
    return status === 200 ? result : reply.code(status).send(result);
  });

  // The AI Assistant's view of today's light (nexus-edge ai/tools.ts, a
  // DNP's own read tool): the plan the light actually runs - hour by hour,
  // its peak, its energy, the Day Profile's periods with their spectrum
  // templates - not the raw per-minute table.
  registerAiTool?.({
    processKind: "aquarium-light-control",
    name: "light.plan",
    description:
      "Today's plan of an aquarium light (an aquarium-light-control process): the active profile, Total/Day (Wh), the peak (time, W), the power hour by hour (total / plant W) and the day's periods with their spectrum templates; flags - over budget, conflicting template.",
    input: {
      type: "object",
      properties: { processId: { type: "integer", description: "the light's process; default - the instance's own" } },
      additionalProperties: false,
    },
    async run(input, ctx) {
      const processId = typeof input.processId === "number" ? input.processId : ctx.instance.processId;
      if (processId === null) throw new Error("processId is required - an aquarium-light-control process");
      const { status, ...plan } = await dmctwFor(processId);
      if (status !== 200) throw new Error((plan as { error: string }).error);
      const p = plan as Exclude<Awaited<ReturnType<typeof dmctwFor>>, { error: string }>;
      const name = (
        await pool.query<{ name: string }>(`SELECT name FROM ${TABLE_BY_TYPE[p.activeProfileType]} WHERE id = $1`, [p.activeProfileId])
      ).rows[0]?.name;
      const sum = (ws: number[]) => ws.reduce((a, b) => a + b, 0);
      const totals = p.rows.map((r) => sum(r.channelWatts));
      const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const peakMinute = totals.indexOf(Math.max(...totals));
      const hourly = Array.from({ length: 24 }, (_, h) => {
        const slice = totals.slice(h * 60, h * 60 + 60);
        return { hour: hhmm(h * 60), avgW: Math.round((sum(slice) / 60) * 10) / 10 };
      });
      // a Day Profile's periods with their spectrum templates (other types - the bare periods)
      let periods: { from: string; to: string; spectrum?: string | null }[] = p.periods.map((x) => ({ from: hhmm(x.start), to: hhmm(x.end) }));
      if (p.activeProfileType === "dailyProfile") {
        const r = await pool.query<{ periods: { start: number; end: number; lightProfileId: number | null }[] }>(
          "SELECT periods FROM light_programs WHERE id = $1",
          [p.activeProfileId],
        );
        const names = new Map(
          (
            await pool.query<{ id: number; name: string }>("SELECT id, name FROM light_templates WHERE process_id = $1", [processId])
          ).rows.map((t) => [t.id, t.name]),
        );
        periods = (r.rows[0]?.periods ?? []).map((x) => ({
          from: hhmm(x.start),
          to: hhmm(x.end),
          spectrum: x.lightProfileId != null ? (names.get(x.lightProfileId) ?? null) : null,
        }));
      }
      return {
        processId,
        profile: { type: p.activeProfileType, id: p.activeProfileId, name: name ?? null },
        totalDayWh: p.whDay,
        maxTotalDayWh: p.activeMaxTotalWh,
        peak: { at: hhmm(peakMinute), watts: Math.round(totals[peakMinute] * 10) / 10 },
        energyTodayWh: Math.round(sum(totals) / 60),
        periods,
        hourly,
        overBudget: p.overBudget,
        conflictingTemplate: p.activeHasConflict,
      };
    },
  });

  // Test/Stop playback (AGENTS_TO_DO.md 2026-09-21) - process.ts (the
  // orchestrator's own process) and this route (the API's own process)
  // are DIFFERENT containers, no shared memory - `process.config` is
  // the only channel between them, same established pattern core's own
  // Annunciator `testLevel`/`testSlotIndex` already uses for a
  // momentary test-button override (apps/api's own routes/
  // processes.ts). `testRequest.id` is a monotonic timestamp so
  // process.ts's own 1Hz tick can tell "a new command arrived" from
  // "already handled this one, config just hasn't changed since" -
  // config itself never clears the field back to undefined (a jsonb
  // merge PATCH can only ADD/overwrite keys, not remove them), so
  // "same id as last time" is the only reliable signal.
  //
  // `triggerUrgentBroadcast` fired ~1.2s after the write (not
  // immediately - the orchestrator's own next 1Hz tick needs to
  // actually pick up `testRequest` and push its own `setMetrics` call
  // first, or an immediate broadcast would just re-send the STALE
  // pre-test state) - live-metrics otherwise only refresh on the
  // periodic ~5s broadcast timer (`useLiveProcess.js`'s own cadence
  // note), which would make a short Test run's own Stop-button state
  // nearly invisible in the UI.
  app.post<{
    Body: {
      processId: number;
      kind: "template" | "liveSpectrum" | "profile";
      templateId?: number;
      channelSpectrum?: number[];
      basePowerWatts?: number;
      profileType?: ProfileType;
      profileId?: number;
      spectrumOverrideId?: number;
      durationMs: number;
    };
  }>("/aquarium-light-control/test/start", async (request, reply) => {
    const { processId, ...payload } = request.body;
    const testRequest = { id: Date.now(), action: "start" as const, ...payload };
    if (!(await writeTestRequest(pool, processId, testRequest))) {
      return reply.code(404).send({ error: "aquarium-light-control process not found" });
    }
    setTimeout(() => triggerUrgentBroadcast("aquarium-test-start"), 1200);
    return reply.code(204).send();
  });

  app.post<{ Body: { processId: number } }>("/aquarium-light-control/test/stop", async (request, reply) => {
    const testRequest = { id: Date.now(), action: "stop" as const };
    if (!(await writeTestRequest(pool, request.body?.processId, testRequest))) {
      return reply.code(404).send({ error: "aquarium-light-control process not found" });
    }
    setTimeout(() => triggerUrgentBroadcast("aquarium-test-stop"), 1200);
    return reply.code(204).send();
  });
}

// Test/Stop target one light process by id (a fleet has one per light
// node) - false when no aquarium-light-control process has that id.
async function writeTestRequest(pool: Pool, processId: number | undefined, testRequest: object): Promise<boolean> {
  if (processId === undefined) return false;
  const result = await pool.query(
    "UPDATE processes SET config = config || $1::jsonb WHERE id = $2 AND kind = 'aquarium-light-control'",
    [JSON.stringify({ testRequest }), processId],
  );
  return (result.rowCount ?? 0) > 0;
}
