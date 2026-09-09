import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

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
  name: string;
  is_default: boolean;
  base_power_watts: number;
  channel_spectrum: number[];
  icon: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface PowerCurvePoint {
  minute: number;
  powerWatts: number;
}

interface PowerCurveRow {
  id: number;
  name: string;
  is_default: boolean;
  step_minutes: number;
  points: PowerCurvePoint[];
  description: string | null;
  created_at: string;
  updated_at: string;
}

interface LightProgramPeriod {
  start: number;
  end: number;
  lightProfileId: number | null;
}

interface LightProgramRow {
  id: number;
  name: string;
  power_curve_id: number | null;
  is_active: boolean;
  periods: LightProgramPeriod[];
  description: string | null;
  created_at: string;
  updated_at: string;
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
async function lightProfileIdsExist(pool: Pool, periods: LightProgramPeriod[]): Promise<boolean> {
  const ids = [...new Set(periods.map((p) => p.lightProfileId).filter((id): id is number => id !== null))];
  if (ids.length === 0) return true;
  const result = await pool.query<{ count: string }>("SELECT count(*) FROM light_templates WHERE id = ANY($1)", [
    ids,
  ]);
  return Number(result.rows[0].count) === ids.length;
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

export default async function (app: FastifyInstance, { pool }: { pool: Pool }): Promise<void> {
  app.get("/light-templates", async () => {
    const result = await pool.query<LightTemplateRow>(
      "SELECT * FROM light_templates ORDER BY is_default DESC, name",
    );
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
  }>("/light-templates", async (request, reply) => {
      const name = request.body.name?.trim();
      if (!name) return reply.code(400).send({ error: "name is required" });

      try {
        const result = await pool.query<LightTemplateRow>(
          `INSERT INTO light_templates (name, base_power_watts, channel_spectrum, icon, description)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [
            name,
            request.body.basePowerWatts ?? 0,
            JSON.stringify(request.body.channelSpectrum ?? [0, 0, 0, 0, 0, 0, 0, 0]),
            request.body.icon?.trim() || null,
            request.body.description?.trim() || null,
          ],
        );
        return reply.code(201).send(result.rows[0]);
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
      return result.rows[0];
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
    const target = await pool.query<LightTemplateRow>("SELECT id FROM light_templates WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "template not found" });

    await pool.query("UPDATE light_templates SET is_default = false WHERE is_default = true");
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

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM light_templates");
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
  app.get("/power-curves", async () => {
    const result = await pool.query<PowerCurveRow>("SELECT * FROM power_curves ORDER BY is_default DESC, name");
    return result.rows;
  });

  app.post<{
    Body: { name: string; stepMinutes?: number; points?: PowerCurvePoint[]; description?: string | null };
  }>("/power-curves", async (request, reply) => {
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const stepMinutes = request.body.stepMinutes ?? 30;
    const points = request.body.points ?? defaultPowerCurvePoints(stepMinutes);
    if (!isValidPowerCurveGrid(points, stepMinutes)) {
      return reply.code(400).send({ error: "points must have exactly 1440/stepMinutes evenly-spaced entries" });
    }

    try {
      const result = await pool.query<PowerCurveRow>(
        `INSERT INTO power_curves (name, step_minutes, points, description)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, stepMinutes, JSON.stringify(points), request.body.description?.trim() || null],
      );
      return reply.code(201).send(result.rows[0]);
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a power curve with this name already exists" });
      }
      throw err;
    }
  });

  app.patch<{
    Params: { id: string };
    Body: { name?: string; stepMinutes?: number; points?: PowerCurvePoint[]; description?: string | null };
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
    if (!isValidPowerCurveGrid(points, stepMinutes)) {
      return reply.code(400).send({ error: "points must have exactly 1440/stepMinutes evenly-spaced entries" });
    }

    try {
      const result = await pool.query<PowerCurveRow>(
        `UPDATE power_curves SET name = $1, step_minutes = $2, points = $3, description = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [name, stepMinutes, JSON.stringify(points), description, request.params.id],
      );
      return result.rows[0];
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
    const target = await pool.query<PowerCurveRow>("SELECT id FROM power_curves WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "power curve not found" });

    await pool.query("UPDATE power_curves SET is_default = false WHERE is_default = true");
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

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM power_curves");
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
  app.get("/light-programs", async () => {
    const result = await pool.query<LightProgramRow>("SELECT * FROM light_programs ORDER BY is_active DESC, name");
    return result.rows;
  });

  app.post<{
    Body: {
      name: string;
      powerCurveId?: number | null;
      periods?: LightProgramPeriod[];
      description?: string | null;
    };
  }>("/light-programs", async (request, reply) => {
    const name = request.body.name?.trim();
    if (!name) return reply.code(400).send({ error: "name is required" });

    const periods = request.body.periods ?? [{ start: 0, end: 1440, lightProfileId: null }];
    if (!isValidPeriods(periods)) {
      return reply.code(400).send({ error: "periods must be contiguous and cover the full day (0 to 1440)" });
    }
    if (!(await lightProfileIdsExist(pool, periods))) {
      return reply.code(400).send({ error: "a period references a Light Profile that doesn't exist" });
    }

    try {
      const result = await pool.query<LightProgramRow>(
        `INSERT INTO light_programs (name, power_curve_id, periods, description)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, request.body.powerCurveId ?? null, JSON.stringify(periods), request.body.description?.trim() || null],
      );
      return reply.code(201).send(result.rows[0]);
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
    };
  }>("/light-programs/:id", async (request, reply) => {
    const existing = await pool.query<LightProgramRow>("SELECT * FROM light_programs WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "program not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const powerCurveId = request.body.powerCurveId !== undefined ? request.body.powerCurveId : existing.rows[0].power_curve_id;
    const periods = request.body.periods ?? existing.rows[0].periods;
    const description =
      request.body.description !== undefined
        ? request.body.description?.trim() || null
        : existing.rows[0].description;
    if (!isValidPeriods(periods)) {
      return reply.code(400).send({ error: "periods must be contiguous and cover the full day (0 to 1440)" });
    }
    if (!(await lightProfileIdsExist(pool, periods))) {
      return reply.code(400).send({ error: "a period references a Light Profile that doesn't exist" });
    }

    try {
      const result = await pool.query<LightProgramRow>(
        `UPDATE light_programs SET name = $1, power_curve_id = $2, periods = $3, description = $4, updated_at = now()
         WHERE id = $5 RETURNING *`,
        [name, powerCurveId, JSON.stringify(periods), description, request.params.id],
      );
      return result.rows[0];
    } catch (err) {
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: "a program with this name already exists" });
      }
      throw err;
    }
  });

  app.post<{ Params: { id: string } }>("/light-programs/:id/set-active", async (request, reply) => {
    const target = await pool.query<LightProgramRow>("SELECT id FROM light_programs WHERE id = $1", [
      request.params.id,
    ]);
    if (!target.rows[0]) return reply.code(404).send({ error: "program not found" });

    await pool.query("UPDATE light_programs SET is_active = false WHERE is_active = true");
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

    const count = await pool.query<{ count: string }>("SELECT count(*) FROM light_programs");
    if (Number(count.rows[0].count) <= 1) {
      return reply.code(409).send({ error: "cannot delete the last remaining program" });
    }

    await pool.query("DELETE FROM light_programs WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });
}
