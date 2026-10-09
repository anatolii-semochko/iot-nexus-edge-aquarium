import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

// Aquarium modules' private routes (AGENTS_TO_DO.md 2026-10-09). `pool`
// comes from core's apiPlugins.ts (see aquarium-light-control/api.ts's
// header for why a plugin can't import `pg` itself).
//
// Every route here addresses one process by id - a fleet has one
// simulation/control process per aquarium (nexus-edge AGENTS.md
// section 87).

export default async function (app: FastifyInstance, { pool }: { pool: Pool }): Promise<void> {
  // Persistent runtime state of an aquarium process (migrations/023) -
  // what must survive an orchestrator restart but isn't a setting: the
  // simulation's model state, a control process's counters (UV lamp
  // hours, cartridge baseline), calibration curves. Saved by the process
  // itself; `t` = ms epoch the state is valid for.
  app.get<{ Params: { processId: string } }>("/aquarium-processes/:processId/state", async (request, reply) => {
    const result = await pool.query<{ state: unknown; t: string }>(
      "SELECT state, t FROM aquarium_process_state WHERE process_id = $1",
      [request.params.processId],
    );
    const row = result.rows[0];
    if (!row) return reply.code(404).send({ error: "no saved state" });
    return { state: row.state, t: Number(row.t) };
  });

  app.put<{ Params: { processId: string }; Body: { state: unknown; t: number } }>(
    "/aquarium-processes/:processId/state",
    async (request, reply) => {
      const { state, t } = request.body ?? ({} as { state: unknown; t: number });
      if (!state || !Number.isFinite(t)) return reply.code(400).send({ error: "state and t are required" });
      await pool.query(
        `INSERT INTO aquarium_process_state (process_id, state, t, saved_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (process_id) DO UPDATE SET state = $2, t = $3, saved_at = now()`,
        [request.params.processId, JSON.stringify(state), t],
      );
      return { ok: true };
    },
  );
}
