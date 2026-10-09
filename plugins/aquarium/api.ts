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

  // --- manual tests (migrations/026) ---------------------------------
  const PARAMETERS = ["KH", "GH", "pH", "NO3", "NO2", "NH4", "PO4", "Fe"];
  const PROBES = ["ph", "ec", "no3", "nh4", "do"];

  app.get<{ Querystring: { aquariumNodeId: string; parameter?: string; limit?: string } }>(
    "/aquarium-manual-tests",
    async (request) => {
      const { aquariumNodeId, parameter } = request.query;
      const limit = Math.min(500, Number(request.query.limit) || 100);
      const result = await pool.query(
        `SELECT * FROM aquarium_manual_tests
         WHERE aquarium_node_id = $1 AND ($2::text IS NULL OR parameter = $2)
         ORDER BY tested_at DESC LIMIT $3`,
        [aquariumNodeId, parameter ?? null, limit],
      );
      return result.rows;
    },
  );

  // The latest result of every parameter (or one), for reminders and the KH-based CO2 mode.
  app.get<{ Querystring: { aquariumNodeId: string; parameter?: string } }>(
    "/aquarium-manual-tests/latest",
    async (request, reply) => {
      const { aquariumNodeId, parameter } = request.query;
      const result = await pool.query(
        `SELECT DISTINCT ON (parameter) * FROM aquarium_manual_tests
         WHERE aquarium_node_id = $1 AND ($2::text IS NULL OR parameter = $2)
         ORDER BY parameter, tested_at DESC`,
        [aquariumNodeId, parameter ?? null],
      );
      if (parameter) {
        if (!result.rows[0]) return reply.code(404).send({ error: "no test recorded" });
        return result.rows[0];
      }
      return result.rows;
    },
  );

  app.post<{ Body: { aquariumNodeId: number; parameter: string; value: number; testedAt?: string; note?: string } }>(
    "/aquarium-manual-tests",
    async (request, reply) => {
      const { aquariumNodeId, parameter, value, testedAt, note } = request.body ?? ({} as never);
      if (!PARAMETERS.includes(parameter)) return reply.code(400).send({ error: `parameter must be one of ${PARAMETERS.join(", ")}` });
      if (!Number.isFinite(Number(value)) || Number(value) < 0) return reply.code(400).send({ error: "value must be a non-negative number" });
      const result = await pool.query(
        `INSERT INTO aquarium_manual_tests (aquarium_node_id, parameter, value, tested_at, note)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()), $5) RETURNING *`,
        [aquariumNodeId, parameter, Number(value), testedAt ?? null, note ?? null],
      );
      return result.rows[0];
    },
  );

  app.delete<{ Params: { id: string } }>("/aquarium-manual-tests/:id", async (request) => {
    await pool.query("DELETE FROM aquarium_manual_tests WHERE id = $1", [request.params.id]);
    return { ok: true };
  });

  // --- probe calibrations (migrations/026) ------------------------------
  app.get<{ Querystring: { aquariumNodeId: string } }>("/aquarium-calibrations/latest", async (request) => {
    const result = await pool.query(
      `SELECT DISTINCT ON (probe) * FROM aquarium_calibrations
       WHERE aquarium_node_id = $1 ORDER BY probe, calibrated_at DESC`,
      [request.query.aquariumNodeId],
    );
    return result.rows;
  });

  app.post<{ Body: { aquariumNodeId: number; probe: string; deviceId?: number; data?: object } }>(
    "/aquarium-calibrations",
    async (request, reply) => {
      const { aquariumNodeId, probe, deviceId, data } = request.body ?? ({} as never);
      if (!PROBES.includes(probe)) return reply.code(400).send({ error: `probe must be one of ${PROBES.join(", ")}` });
      const result = await pool.query(
        `INSERT INTO aquarium_calibrations (aquarium_node_id, probe, device_id, data)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [aquariumNodeId, probe, deviceId ?? null, JSON.stringify(data ?? {})],
      );
      return result.rows[0];
    },
  );

  // --- history (migrations/029) -----------------------------------------
  const HISTORY_RETENTION = "2 years";

  // One row per aquarium per minute, from its base process.
  app.post<{ Body: { aquariumNodeId: number; t: number; v: Record<string, number> } }>(
    "/aquarium-history",
    async (request, reply) => {
      const { aquariumNodeId, t, v } = request.body ?? ({} as never);
      if (!Number.isFinite(t) || !v) return reply.code(400).send({ error: "t and v are required" });
      await pool.query(
        `INSERT INTO aquarium_history (aquarium_node_id, t, v) VALUES ($1, to_timestamp($2 / 1000.0), $3)
         ON CONFLICT (aquarium_node_id, t) DO UPDATE SET v = $3`,
        [aquariumNodeId, t, JSON.stringify(v)],
      );
      if (new Date(t).getMinutes() === 0) {
        await pool.query(`DELETE FROM aquarium_history WHERE aquarium_node_id = $1 AND t < now() - interval '${HISTORY_RETENTION}'`, [
          aquariumNodeId,
        ]);
      }
      return { ok: true };
    },
  );

  // Series of the given keys between from..to (ms), averaged into at most
  // `points` buckets - the gauges' graphs and the History tab.
  app.get<{ Querystring: { aquariumNodeId: string; from: string; to: string; keys: string; points?: string } }>(
    "/aquarium-history",
    async (request, reply) => {
      const from = Number(request.query.from);
      const to = Number(request.query.to);
      const keys = String(request.query.keys ?? "").split(",").filter(Boolean);
      if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || keys.length === 0) {
        return reply.code(400).send({ error: "from < to (ms) and keys are required" });
      }
      const points = Math.min(2000, Math.max(10, Number(request.query.points) || 240));
      const bucketS = Math.max(60, Math.ceil((to - from) / 1000 / points));
      const result = await pool.query<{ key: string; b: Date; v: number }>(
        `SELECT kv.key, date_bin(make_interval(secs => $5), h.t, to_timestamp($2 / 1000.0)) AS b, avg(kv.value::double precision) AS v
         FROM aquarium_history h, jsonb_each_text(h.v) kv
         WHERE h.aquarium_node_id = $1 AND h.t >= to_timestamp($2 / 1000.0) AND h.t <= to_timestamp($3 / 1000.0)
           AND kv.key = ANY($4::text[])
         GROUP BY kv.key, b ORDER BY b`,
        [request.query.aquariumNodeId, from, to, keys, bucketS],
      );
      const series: Record<string, { t: number; v: number }[]> = Object.fromEntries(keys.map((k) => [k, []]));
      for (const row of result.rows) series[row.key].push({ t: row.b.getTime() + (bucketS * 1000) / 2, v: Number(row.v) });
      return { bucketSeconds: bucketS, series };
    },
  );

  // Consumption between from..to (ms): fresh water, CO2 (storage pressure
  // drops - refills ignored), fertilizer per channel, electric energy per
  // device - the Statistic tab.
  app.get<{ Querystring: { aquariumNodeId: string; from: string; to: string } }>(
    "/aquarium-statistics",
    async (request, reply) => {
      const from = Number(request.query.from);
      const to = Number(request.query.to);
      if (!Number.isFinite(from) || !Number.isFinite(to)) return reply.code(400).send({ error: "from and to (ms) are required" });
      const range = [request.query.aquariumNodeId, from, to];
      const where = "aquarium_node_id = $1 AND t >= to_timestamp($2 / 1000.0) AND t <= to_timestamp($3 / 1000.0)";
      // counters grow; a reset (e.g. a meter replaced) counts from its new zero
      const counters = await pool.query<{ key: string; total: number }>(
        `SELECT key, sum(GREATEST(d, 0)) AS total FROM (
           SELECT kv.key, kv.value::double precision - lag(kv.value::double precision) OVER (PARTITION BY kv.key ORDER BY h.t) AS d
           FROM aquarium_history h, jsonb_each_text(h.v) kv
           WHERE ${where} AND (kv.key LIKE 'counter.%' OR kv.key = 'co2Days.pressure')
         ) x GROUP BY key`,
        range,
      );
      const drops = await pool.query<{ drop: number }>(
        `SELECT sum(GREATEST(-d, 0)) AS drop FROM (
           SELECT (h.v->>'co2Days.pressure')::double precision - lag((h.v->>'co2Days.pressure')::double precision) OVER (ORDER BY h.t) AS d
           FROM aquarium_history h WHERE ${where} AND h.v ? 'co2Days.pressure'
         ) x`,
        range,
      );
      const energy = await pool.query<{ key: string; wh: number }>(
        `SELECT kv.key, sum(kv.value::double precision) / 60 AS wh
         FROM aquarium_history h, jsonb_each_text(h.v) kv
         WHERE ${where} AND kv.key LIKE 'power.%' GROUP BY kv.key`,
        range,
      );
      return {
        counters: Object.fromEntries(counters.rows.filter((r) => r.key.startsWith("counter.")).map((r) => [r.key.slice(8), Number(r.total) || 0])),
        co2PressureDropBar: Number(drops.rows[0]?.drop) || 0,
        energyWh: Object.fromEntries(energy.rows.map((r) => [r.key.slice(6), Number(r.wh) || 0])),
      };
    },
  );
}
