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
  created_at: string;
  updated_at: string;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Error && "code" in err && (err as { code: string }).code === "23505";
}

export default async function (app: FastifyInstance, { pool }: { pool: Pool }): Promise<void> {
  app.get("/light-templates", async () => {
    const result = await pool.query<LightTemplateRow>(
      "SELECT * FROM light_templates ORDER BY is_default DESC, name",
    );
    return result.rows;
  });

  app.post<{ Body: { name: string; basePowerWatts?: number; channelSpectrum?: number[] } }>(
    "/light-templates",
    async (request, reply) => {
      const name = request.body.name?.trim();
      if (!name) return reply.code(400).send({ error: "name is required" });

      try {
        const result = await pool.query<LightTemplateRow>(
          `INSERT INTO light_templates (name, base_power_watts, channel_spectrum)
           VALUES ($1, $2, $3) RETURNING *`,
          [
            name,
            request.body.basePowerWatts ?? 0,
            JSON.stringify(request.body.channelSpectrum ?? [0, 0, 0, 0, 0, 0, 0, 0]),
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
    Body: { name?: string; basePowerWatts?: number; channelSpectrum?: number[] };
  }>("/light-templates/:id", async (request, reply) => {
    const existing = await pool.query<LightTemplateRow>("SELECT * FROM light_templates WHERE id = $1", [
      request.params.id,
    ]);
    if (!existing.rows[0]) return reply.code(404).send({ error: "template not found" });

    const name = request.body.name?.trim() ?? existing.rows[0].name;
    const basePowerWatts = request.body.basePowerWatts ?? existing.rows[0].base_power_watts;
    const channelSpectrum = request.body.channelSpectrum ?? existing.rows[0].channel_spectrum;

    try {
      const result = await pool.query<LightTemplateRow>(
        `UPDATE light_templates SET name = $1, base_power_watts = $2, channel_spectrum = $3, updated_at = now()
         WHERE id = $4 RETURNING *`,
        [name, basePowerWatts, JSON.stringify(channelSpectrum), request.params.id],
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

    await pool.query("DELETE FROM light_templates WHERE id = $1", [request.params.id]);
    return reply.code(204).send();
  });
}
