import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { CONTROL_CONFIG_SCHEMA } from "./controlConfig.ts";
import { CO2_CONFIG_SCHEMA } from "./co2Config.ts";
import { DOSING_CONFIG_SCHEMA } from "./dosingConfig.ts";
import { WQ_CONFIG_SCHEMA } from "./wqConfig.ts";
import { aquariumLink } from "./link.ts";

// Aquarium modules' private routes (AGENTS_TO_DO.md 2026-10-09). `pool`
// comes from core's apiPlugins.ts (see aquarium-light-control/api.ts's
// header for why a plugin can't import `pg` itself).
//
// Every route here addresses one process by id - a fleet has one
// simulation/control process per aquarium (Rasbora AGENTS.md
// section 87).

// What this plugin uses of core's ApiPluginContext (apiPlugins.ts) - typed
// here, since a plugin can't import core's own modules.
interface FileEntry {
  id: string;
  parts: string[];
}
interface PluginContext {
  pool: Pool;
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  logCommand: (entry: { processId?: number; action: string; value?: unknown; source: string; actorUserId: number }) => Promise<void>;
  media: {
    store: {
      create(scope: string[], part: string, data: Buffer): Promise<FileEntry>;
      writePart(scope: string[], id: string, part: string, data: Buffer | string): Promise<void>;
      readPart(scope: string[], id: string, part: string): Promise<Buffer>;
      get(scope: string[], id: string): Promise<FileEntry | null>;
      remove(scope: string[], id: string): Promise<boolean>;
    };
    pluginScope: (plugin: string, ...key: string[]) => string[];
    extensionForMimeType: (mimeType: string) => string | undefined;
    originalPartOf: (entry: FileEntry) => string | undefined;
    contentTypeForPart: (part: string) => string;
    maxFileBytes: number;
  };
  resizeJpeg: (image: Buffer, maxSide: number) => Promise<Buffer>;
  previewMaxSide: number;
  // the core's time series (timeSeries.ts)
  series: {
    query(keys: string[], from: number, to: number, points?: number): Promise<Record<string, { t: number; v: number }[]>>;
    consumption(keys: string[], from: number, to: number): Promise<Record<string, number>>;
  };
  // a process kind's config schema (core configSchemas.ts) - edits checked on the server, served to UIs / the AI assistant
  registerConfigSchema: (kind: string, schema: object) => void;
  // the AI Assistant's tools (core ai/tools.ts): a reading one; a proposing one - a record of the package's own
  // (ai/dnpActions.ts), applied on a person's Accept or at once on Auto. Optional - a core without them.
  registerAiTool?: (tool: {
    name: string;
    description: string;
    input: Record<string, unknown>;
    processKind?: string;
    run(input: Record<string, unknown>, ctx: { instance: { processId: number | null } }): Promise<unknown>;
  }) => void;
  registerAiAction?: (action: AiAction) => void;
  // the park's panel and the link to another Rasbora (core link/) - optional, a core without them
  registerLinkKind?: (kind: ReturnType<typeof aquariumLink>) => void;
}

interface AiActionProcess {
  id: number;
  name: string;
  kind: string;
  nodeId: number | null;
}
interface AiAction {
  name: string;
  description: string;
  access: "config" | "control";
  properties: Record<string, unknown>;
  required?: string[];
  kinds: string[];
  prepare(input: Record<string, unknown>, process: AiActionProcess): Promise<{ summary: string; data: Record<string, unknown> }>;
  apply(data: Record<string, unknown>, process: AiActionProcess, userId: number): Promise<unknown>;
}

// The session's user id - on a route behind requireAuth.
const sessionUserId = (request: FastifyRequest) => (request as unknown as { user: { sub: number } }).user.sub;

// Author columns of a row joined with users as `u` (the photos, tests,
// calibrations and profile tables all show who made the record).
const AUTHOR_COLUMNS =
  "u.username AS author_username, u.display_name AS author_display_name, u.avatar_path AS author_avatar_path, u.roles AS author_roles";

export default async function (app: FastifyInstance, { pool, requireAuth, logCommand, media, resizeJpeg, previewMaxSide, series, registerConfigSchema, registerAiTool, registerAiAction, registerLinkKind }: PluginContext): Promise<void> {
  // The modules' config schemas (configSchema.ts - built from each config
  // module's defaults and field rules): the core checks config edits by them
  registerConfigSchema("aquarium-control", CONTROL_CONFIG_SCHEMA);
  registerConfigSchema("aquarium-co2-control", CO2_CONFIG_SCHEMA);
  registerConfigSchema("aquarium-nutrient-dosing", DOSING_CONFIG_SCHEMA);
  registerConfigSchema("aquarium-water-quality", WQ_CONFIG_SCHEMA);
  registerLinkKind?.(aquariumLink(series));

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

  // --- maintenance: back to the normal state (Service -> Control) -------------
  // The services' normal state saved on the Maintenance card
  // (control config `maintenance.normal`: ON/OFF per service, the aeration
  // and CO2 modes) written back, the period closed - one place for the
  // dashboard's Stop / Restore and for the control process when the
  // countdown ends. The light's ON/OFF is the light process's `lightOn`.
  async function restoreNormal(aquariumNodeId: number, actorUserId: number | null, source: string) {
    const processes = (
      await pool.query(
        `SELECT p.id, p.kind, p.config FROM processes p JOIN nodes n ON n.id = p.node_id
         WHERE (n.id = $1 OR n.parent_id = $1) AND p.kind IN ('aquarium-control', 'aquarium-co2-control', 'aquarium-light-control')`,
        [aquariumNodeId],
      )
    ).rows;
    const control = processes.find((p) => p.kind === "aquarium-control");
    const normal = control?.config?.maintenance?.normal;
    if (!control || !normal) return false;
    const services = { ...(control.config.services ?? {}) };
    for (const [id, enabled] of Object.entries(normal.services ?? {})) {
      if (id !== "light") services[id] = { ...(services[id] ?? {}), enabled };
    }
    const patches: [number, Record<string, unknown>][] = [
      [
        control.id,
        {
          services,
          aeration: { ...(control.config.aeration ?? {}), ...(normal.aerationMode ? { mode: normal.aerationMode } : {}) },
          // the devices switched off (Service -> Devices) as they were - a
          // normal state saved before 2026-10-16 has none: left as they are
          ...(Array.isArray(normal.disabledRoles) ? { disabledRoles: normal.disabledRoles } : {}),
          maintenance: { ...control.config.maintenance, startedAt: null, endsAt: null },
        },
      ],
    ];
    const co2 = processes.find((p) => p.kind === "aquarium-co2-control");
    if (co2 && normal.co2Mode) patches.push([co2.id, { mode: normal.co2Mode }]);
    const light = processes.find((p) => p.kind === "aquarium-light-control");
    if (light && normal.services?.light !== undefined) patches.push([light.id, { lightOn: normal.services.light }]);
    for (const [id, patch] of patches) {
      await pool.query("UPDATE processes SET config = config || $2::jsonb, updated_at = now() WHERE id = $1", [id, JSON.stringify(patch)]);
      await logCommand({ processId: id, action: "config", value: patch, source, actorUserId: actorUserId as number });
    }
    return true;
  }

  // the dashboard's Stop (in a period) / Restore (out of it)
  app.post<{ Params: { nodeId: string } }>("/aquarium-maintenance/:nodeId/restore", { preHandler: requireAuth }, async (request, reply) => {
    const ok = await restoreNormal(Number(request.params.nodeId), sessionUserId(request), "api");
    if (!ok) return reply.code(409).send({ error: "no saved normal state" });
    return { ok: true };
  });

  // the control process when the countdown has ended - acts only on a
  // period that really ended (so it needs no session)
  app.post<{ Params: { nodeId: string } }>("/aquarium-maintenance/:nodeId/ended", async (request, reply) => {
    const control = (
      await pool.query("SELECT config FROM processes WHERE node_id = $1 AND kind = 'aquarium-control'", [request.params.nodeId])
    ).rows[0];
    const endsAt = Date.parse(control?.config?.maintenance?.endsAt ?? "");
    if (!Number.isFinite(endsAt) || endsAt > Date.now()) return reply.code(409).send({ error: "no ended maintenance period" });
    await restoreNormal(Number(request.params.nodeId), null, "process");
    return { ok: true };
  });

  // --- manual tests (migrations/026) ---------------------------------
  const PARAMETERS = ["KH", "GH", "pH", "NO3", "NO2", "NH4", "PO4", "Fe"];
  const PROBES = ["ph", "ec", "no3", "nh4", "do"];
  const PROBE_LABELS: Record<string, string> = { ph: "pH", ec: "EC", no3: "NO3", nh4: "NH4", do: "DO" };

  app.get<{ Querystring: { aquariumNodeId: string; parameter?: string; limit?: string } }>(
    "/aquarium-manual-tests",
    async (request) => {
      const { aquariumNodeId, parameter } = request.query;
      const limit = Math.min(500, Number(request.query.limit) || 100);
      const result = await pool.query(
        `SELECT t.*, ${AUTHOR_COLUMNS} FROM aquarium_manual_tests t LEFT JOIN users u ON u.id = t.author_user_id
         WHERE t.aquarium_node_id = $1 AND ($2::text IS NULL OR t.parameter = $2)
         ORDER BY t.tested_at DESC LIMIT $3`,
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

  // Entered by a person - the session's user is its author.
  app.post<{ Body: { aquariumNodeId: number; parameter: string; value: number; testedAt?: string; note?: string } }>(
    "/aquarium-manual-tests",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { aquariumNodeId, parameter, value, testedAt, note } = request.body ?? ({} as never);
      if (!PARAMETERS.includes(parameter)) return reply.code(400).send({ error: `parameter must be one of ${PARAMETERS.join(", ")}` });
      if (!Number.isFinite(Number(value)) || Number(value) < 0) return reply.code(400).send({ error: "value must be a non-negative number" });
      const result = await pool.query(
        `INSERT INTO aquarium_manual_tests (aquarium_node_id, parameter, value, tested_at, note, author_user_id)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()), $5, $6) RETURNING *`,
        [aquariumNodeId, parameter, Number(value), testedAt ?? null, note ?? null, sessionUserId(request)],
      );
      return result.rows[0];
    },
  );

  app.delete<{ Params: { id: string } }>("/aquarium-manual-tests/:id", { preHandler: requireAuth }, async (request) => {
    await pool.query("DELETE FROM aquarium_manual_tests WHERE id = $1", [request.params.id]);
    return { ok: true };
  });

  // --- probe calibrations (migrations/026) ------------------------------
  // every calibration, newest first - History -> Calibration
  app.get<{ Querystring: { aquariumNodeId: string; limit?: string } }>("/aquarium-calibrations", async (request) => {
    const limit = Math.min(500, Math.max(1, Number(request.query.limit) || 100));
    const result = await pool.query(
      `SELECT c.*, ${AUTHOR_COLUMNS} FROM aquarium_calibrations c LEFT JOIN users u ON u.id = c.author_user_id
       WHERE c.aquarium_node_id = $1 ORDER BY c.calibrated_at DESC LIMIT $2`,
      [request.query.aquariumNodeId, limit],
    );
    return result.rows;
  });

  app.get<{ Querystring: { aquariumNodeId: string } }>("/aquarium-calibrations/latest", async (request) => {
    const result = await pool.query(
      `SELECT DISTINCT ON (c.probe) c.*, ${AUTHOR_COLUMNS} FROM aquarium_calibrations c LEFT JOIN users u ON u.id = c.author_user_id
       WHERE c.aquarium_node_id = $1 ORDER BY c.probe, c.calibrated_at DESC`,
      [request.query.aquariumNodeId],
    );
    return result.rows;
  });

  app.post<{ Body: { aquariumNodeId: number; probe: string; deviceId?: number; data?: object } }>(
    "/aquarium-calibrations",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { aquariumNodeId, probe, deviceId, data } = request.body ?? ({} as never);
      if (!PROBES.includes(probe)) return reply.code(400).send({ error: `probe must be one of ${PROBES.join(", ")}` });
      const result = await pool.query(
        `INSERT INTO aquarium_calibrations (aquarium_node_id, probe, device_id, data, author_user_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [aquariumNodeId, probe, deviceId ?? null, JSON.stringify(data ?? {}), sessionUserId(request)],
      );
      return result.rows[0];
    },
  );

  // --- the AI Assistant: tests and calibrations (read, record) -----------
  // An aquarium is its Aquarium Control process (the instance's own by default);
  // its records are keyed by that process's node.
  const DAY = 86_400_000;
  const ageDays = (at: Date | string) => Math.round(((Date.now() - new Date(at).getTime()) / DAY) * 10) / 10;
  const aquariumOf = async (processId: number | null) => {
    if (processId === null) throw new Error("processId is required - an aquarium-control process");
    const row = (
      await pool.query<{ id: number; name: string; kind: string; node_id: number | null }>("SELECT id, name, kind, node_id FROM processes WHERE id = $1", [processId])
    ).rows[0];
    if (!row || row.kind !== "aquarium-control" || row.node_id === null) throw new Error(`process ${processId} is not an aquarium (aquarium-control)`);
    return row;
  };
  // a time given by the model: ISO, not in the future (a few minutes' clock skew allowed)
  const pastTime = (value: unknown, field: string): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const t = Date.parse(String(value));
    if (!Number.isFinite(t)) throw new Error(`${field}: not a time (ISO, e.g. 2026-11-04T18:30:00+01:00)`);
    if (t > Date.now() + 5 * 60_000) throw new Error(`${field}: in the future`);
    return new Date(t).toISOString();
  };

  registerAiTool?.({
    processKind: "aquarium-control",
    name: "aquarium.records",
    description:
      "An aquarium's manual water tests (drop tests: KH, GH, pH, NO3, NO2, NH4, PO4, Fe) - the latest of each parameter with its age, and the recent ones - and its probe calibrations (pH, EC, NO3, NH4, DO) - the latest per probe with its age. What is due next is in process.metrics' maintenance.",
    input: {
      type: "object",
      properties: {
        processId: { type: "integer", description: "the aquarium's aquarium-control process; default - the instance's own" },
        parameter: { enum: PARAMETERS, description: "only this test parameter" },
        days: { type: "integer", minimum: 1, maximum: 730, default: 90, description: "the recent tests of this many days" },
      },
      additionalProperties: false,
    },
    async run(input, ctx) {
      const a = await aquariumOf(typeof input.processId === "number" ? input.processId : ctx.instance.processId);
      const parameter = (input.parameter as string | undefined) ?? null;
      const latest = await pool.query(
        `SELECT DISTINCT ON (parameter) parameter, value, tested_at, note FROM aquarium_manual_tests
         WHERE aquarium_node_id = $1 AND ($2::text IS NULL OR parameter = $2) ORDER BY parameter, tested_at DESC`,
        [a.node_id, parameter],
      );
      const recent = await pool.query(
        `SELECT t.id, t.parameter, t.value, t.tested_at, t.note, u.username AS by FROM aquarium_manual_tests t LEFT JOIN users u ON u.id = t.author_user_id
         WHERE t.aquarium_node_id = $1 AND ($2::text IS NULL OR t.parameter = $2) AND t.tested_at > now() - make_interval(days => $3)
         ORDER BY t.tested_at DESC LIMIT 100`,
        [a.node_id, parameter, Number(input.days ?? 90)],
      );
      const calibrations = await pool.query(
        `SELECT DISTINCT ON (c.probe) c.probe, c.device_id, c.calibrated_at, c.data, u.username AS by FROM aquarium_calibrations c
         LEFT JOIN users u ON u.id = c.author_user_id WHERE c.aquarium_node_id = $1 ORDER BY c.probe, c.calibrated_at DESC`,
        [a.node_id],
      );
      return {
        aquarium: { processId: a.id, name: a.name },
        latestTests: latest.rows.map((r) => ({ parameter: r.parameter, value: r.value, testedAt: r.tested_at, ageDays: ageDays(r.tested_at), note: r.note ?? undefined })),
        recentTests: recent.rows.map((r) => ({ id: r.id, parameter: r.parameter, value: r.value, testedAt: r.tested_at, by: r.by ?? undefined, note: r.note ?? undefined })),
        latestCalibrations: calibrations.rows.map((r) => ({
          probe: r.probe,
          deviceId: r.device_id ?? undefined,
          calibratedAt: r.calibrated_at,
          ageDays: ageDays(r.calibrated_at),
          by: r.by ?? undefined,
          data: Object.keys(r.data ?? {}).length ? r.data : undefined,
        })),
      };
    },
  });

  registerAiAction?.({
    name: "aquarium.test.propose",
    description:
      "Record the results of a manual water test (drop test) a person did - one or more parameters measured at once, e.g. KH 6 and NO3 15 (mg/L; KH / GH in dKH / dGH; pH without a unit). " +
      "Used for statistics, the CO2 mg/L mode (KH), the probe-vs-test check and the test reminders. Only values the person reported - never estimated ones.",
    access: "control",
    kinds: ["aquarium-control"],
    properties: {
      results: {
        type: "array",
        minItems: 1,
        maxItems: PARAMETERS.length,
        items: {
          type: "object",
          properties: { parameter: { enum: PARAMETERS }, value: { type: "number", minimum: 0 } },
          required: ["parameter", "value"],
          additionalProperties: false,
        },
      },
      testedAt: { type: "string", description: "when it was measured (ISO); default - now" },
      note: { type: "string", maxLength: 500, description: "e.g. the test kit, a doubt about the reading" },
    },
    required: ["results"],
    async prepare(input) {
      const results = input.results as { parameter: string; value: number }[];
      const names = results.map((r) => r.parameter);
      if (new Set(names).size !== names.length) throw new Error("each parameter once per test");
      const ph = results.find((r) => r.parameter === "pH");
      if (ph && ph.value > 14) throw new Error("pH: 0 - 14");
      const testedAt = pastTime(input.testedAt, "testedAt");
      return {
        summary: `record a water test - ${results.map((r) => `${r.parameter} ${r.value}`).join(", ")}`,
        data: { results, testedAt, note: (input.note as string | undefined) ?? null },
      };
    },
    async apply(data, process, userId) {
      const { results, testedAt, note } = data as { results: { parameter: string; value: number }[]; testedAt: string | null; note: string | null };
      const ids: number[] = [];
      for (const r of results) {
        const row = await pool.query<{ id: number }>(
          `INSERT INTO aquarium_manual_tests (aquarium_node_id, parameter, value, tested_at, note, author_user_id)
           VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()), $5, $6) RETURNING id`,
          [process.nodeId, r.parameter, r.value, testedAt, note, userId],
        );
        ids.push(row.rows[0].id);
      }
      return { testIds: ids };
    },
  });

  registerAiAction?.({
    name: "aquarium.calibration.propose",
    description:
      "Record a probe calibration a person has done (pH, EC, NO3, NH4, DO) - resets the probe's calibration reminder. The procedure's own data (the buffer solutions, the readings, the slope / offset) in data when the person gave them. " +
      "Only a calibration that was really done - the reminder is not a reason to record one.",
    access: "control",
    kinds: ["aquarium-control"],
    properties: {
      probe: { enum: PROBES },
      deviceId: { type: "integer", description: "the probe's device (of this aquarium), when known" },
      calibratedAt: { type: "string", description: "when (ISO); default - now" },
      data: { type: "object", description: "the procedure's data, e.g. {\"points\": [7, 4], \"slope\": 98.5}" },
    },
    required: ["probe"],
    async prepare(input, process) {
      const deviceId = typeof input.deviceId === "number" ? input.deviceId : null;
      if (deviceId !== null) {
        const ok = await pool.query(
          `SELECT 1 FROM devices d JOIN nodes n ON n.id = d.node_id WHERE d.id = $1 AND (n.id = $2 OR n.parent_id = $2)`,
          [deviceId, process.nodeId],
        );
        if (!ok.rows.length) throw new Error(`device ${deviceId} is not one of this aquarium's`);
      }
      const calibratedAt = pastTime(input.calibratedAt, "calibratedAt");
      return {
        summary: `record a ${PROBE_LABELS[input.probe as string] ?? input.probe} probe calibration${calibratedAt ? ` (${calibratedAt.slice(0, 10)})` : ""}`,
        data: { probe: input.probe, deviceId, calibratedAt, data: (input.data as object | undefined) ?? {} },
      };
    },
    async apply(data, process, userId) {
      const d = data as { probe: string; deviceId: number | null; calibratedAt: string | null; data: object };
      const row = await pool.query<{ id: number }>(
        `INSERT INTO aquarium_calibrations (aquarium_node_id, probe, device_id, calibrated_at, data, author_user_id)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()), $5, $6) RETURNING id`,
        [process.nodeId, d.probe, d.deviceId, d.calibratedAt, JSON.stringify(d.data ?? {}), userId],
      );
      return { calibrationId: row.rows[0].id };
    },
  });

  // --- history (the core's time series, AGENTS_TO_DO.md 2026-10-16) -----
  // The aquarium's values are series of its base process
  // ("process:<controlProcessId>:<key>", seriesDefaults.ts), logged by the
  // core Data Logger; these routes keep the dashboard's history API: the
  // keys as before, the series behind them. (migrations/029's
  // aquarium_history - the old per-minute rows, moved into the series by
  // migrations/039, the table dropped by 043.)
  const controlOf = async (aquariumNodeId: number): Promise<number | null> =>
    (await pool.query<{ id: number }>("SELECT id FROM processes WHERE kind = 'aquarium-control' AND node_id = $1", [aquariumNodeId])).rows[0]
      ?.id ?? null;

  // Series of the given keys between from..to (ms), at most `points` each
  // - the gauges' graphs and the History tab.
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
      const control = await controlOf(Number(request.query.aquariumNodeId));
      const out: Record<string, { t: number; v: number }[]> = Object.fromEntries(keys.map((k) => [k, []]));
      if (control === null) return { bucketSeconds: 60, series: out };
      const found = await series.query(keys.map((k) => `process:${control}:${k}`), from, to, points);
      for (const k of keys) out[k] = found[`process:${control}:${k}`] ?? [];
      return { bucketSeconds: Math.max(60, Math.ceil((to - from) / 1000 / points)), series: out };
    },
  );

  // Consumption between from..to (ms): fresh water, CO2 (the storage
  // pressure's drops - refills ignored), fertilizer per channel, electric
  // energy per device - the Statistic tab.
  app.get<{ Querystring: { aquariumNodeId: string; from: string; to: string } }>(
    "/aquarium-statistics",
    async (request, reply) => {
      const from = Number(request.query.from);
      const to = Number(request.query.to);
      if (!Number.isFinite(from) || !Number.isFinite(to)) return reply.code(400).send({ error: "from and to (ms) are required" });
      const control = await controlOf(Number(request.query.aquariumNodeId));
      if (control === null) return { counters: {}, co2PressureDropBar: 0, energyWh: {} };
      const keys = (
        await pool.query<{ value_key: string }>(
          "SELECT value_key FROM series WHERE process_id = $1 AND (value_key LIKE 'counter.%' OR value_key LIKE 'power.%')",
          [control],
        )
      ).rows.map((r) => r.value_key);
      const totals = keys.length > 0 ? await series.consumption(keys.map((k) => `process:${control}:${k}`), from, to) : {};
      const total = (k: string) => totals[`process:${control}:${k}`] ?? 0;
      const drop = await pool.query<{ drop: number }>(
        `SELECT COALESCE(sum(GREATEST(-d, 0)), 0) AS drop FROM (
           SELECT v - lag(v) OVER (ORDER BY t) AS d FROM samples
           WHERE series_id = (SELECT id FROM series WHERE key = $1) AND t >= to_timestamp($2 / 1000.0) AND t <= to_timestamp($3 / 1000.0)
         ) x`,
        [`process:${control}:co2Days.pressure`, from, to],
      );
      return {
        counters: Object.fromEntries(keys.filter((k) => k.startsWith("counter.")).map((k) => [k.slice(8), total(k)])),
        co2PressureDropBar: Number(drop.rows[0]?.drop) || 0,
        energyWh: Object.fromEntries(keys.filter((k) => k.startsWith("power.")).map((k) => [k.slice(6), total(k)])),
      };
    },
  );

  // --- gauge settings (the dashboard's gears and Service -> Settings) ---
  // One value's settings (`gauges["<gauge>.<value>"]` in the aquarium's
  // base process config, where the process takes them from): written
  // alone, atomically, stamped with who changed it and when - the Config
  // table shows the author. Logged like the core config route.
  app.put<{ Params: { processId: string }; Body: { key: string; entry: Record<string, unknown> } }>(
    "/aquarium-gauges/:processId",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { key, entry } = request.body ?? ({} as never);
      if (typeof key !== "string" || !/^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(key) || !entry || typeof entry !== "object") {
        return reply.code(400).send({ error: "key (<gauge>.<value>) and entry are required" });
      }
      const userId = sessionUserId(request);
      const stamped = { ...entry, updatedBy: userId, updatedAt: new Date().toISOString() };
      const result = await pool.query(
        `UPDATE processes SET config = jsonb_set(config, '{gauges}', COALESCE(config->'gauges', '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb)), updated_at = now()
         WHERE id = $1 AND kind = 'aquarium-control' RETURNING id`,
        [request.params.processId, key, JSON.stringify(stamped)],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: "aquarium control process not found" });
      await logCommand({ processId: Number(request.params.processId), action: "config", value: { gauges: { [key]: entry } }, source: "api", actorUserId: userId });
      return { key, entry: stamped };
    },
  );

  // --- profile (migrations/031) -------------------------------------------
  const PROFILE_FIELDS = ["description", "address", "latitude", "longitude", "contact_name", "contact_phone", "contact_email"] as const;

  // An aquarium with no saved profile yet gets an empty one.
  app.get<{ Params: { nodeId: string } }>("/aquarium-profiles/:nodeId", async (request) => {
    const result = await pool.query(
      `SELECT p.*, ${AUTHOR_COLUMNS} FROM aquarium_profiles p LEFT JOIN users u ON u.id = p.updated_by WHERE p.aquarium_node_id = $1`,
      [request.params.nodeId],
    );
    return result.rows[0] ?? { aquarium_node_id: Number(request.params.nodeId), description: "", address: "", latitude: null, longitude: null, contact_name: "", contact_phone: "", contact_email: "", updated_by: null };
  });

  app.put<{ Params: { nodeId: string }; Body: Record<string, unknown> }>(
    "/aquarium-profiles/:nodeId",
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = request.body ?? {};
      const node = await pool.query("SELECT id FROM nodes WHERE id = $1 AND type = 'aquarium-control'", [request.params.nodeId]);
      if (!node.rows[0]) return reply.code(404).send({ error: "aquarium not found" });
      const coordinate = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
      const values = [
        String(body.description ?? ""),
        String(body.address ?? ""),
        coordinate(body.latitude),
        coordinate(body.longitude),
        String(body.contact_name ?? ""),
        String(body.contact_phone ?? ""),
        String(body.contact_email ?? ""),
      ];
      if ((values[2] !== null && !(Math.abs(values[2] as number) <= 90)) || (values[3] !== null && !(Math.abs(values[3] as number) <= 180))) {
        return reply.code(400).send({ error: "latitude must be within -90..90 and longitude within -180..180" });
      }
      const email = values[6] as string;
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply.code(400).send({ error: "contact email is not valid" });
      await pool.query(
        `INSERT INTO aquarium_profiles (aquarium_node_id, ${PROFILE_FIELDS.join(", ")}, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
         ON CONFLICT (aquarium_node_id) DO UPDATE SET ${PROFILE_FIELDS.map((f, i) => `${f} = $${i + 2}`).join(", ")}, updated_by = $9, updated_at = now()`,
        [request.params.nodeId, ...values, sessionUserId(request)],
      );
      const saved = await pool.query(
        `SELECT p.*, ${AUTHOR_COLUMNS} FROM aquarium_profiles p LEFT JOIN users u ON u.id = p.updated_by WHERE p.aquarium_node_id = $1`,
        [request.params.nodeId],
      );
      return saved.rows[0];
    },
  );

  // --- photos (migrations/030, AQUARIUM V5) -----------------------------
  // The aquarium's photo gallery: a row per photo, its files in the Media
  // Store under this plugin's own scope - the original as uploaded plus a
  // small preview.jpg for tables. Reads are open like the other routes
  // here; changes need a session (the author is the session's user).
  const PHOTO_PREVIEW = "preview.jpg";
  const PHOTO_SOURCES = ["upload", "camera"];
  const MAX_PAGE = 100;
  const photoScope = (aquariumNodeId: number | string) => media.pluginScope("aquarium", "photos", `node-${aquariumNodeId}`);
  const PHOTO_SELECT = `SELECT p.*, ${AUTHOR_COLUMNS} FROM aquarium_photos p LEFT JOIN users u ON u.id = p.author_user_id`;
  const storeError = (reply: FastifyReply, err: unknown) => {
    const status = (err as { statusCode?: number }).statusCode;
    if (typeof status === "number") return reply.code(status).send({ error: (err as Error).message });
    throw err;
  };

  // Newest first, paged; `search` matches the title, `source` filters.
  app.get<{ Querystring: { aquariumNodeId: string; search?: string; source?: string; offset?: string; limit?: string } }>(
    "/aquarium-photos",
    async (request, reply) => {
      const { aquariumNodeId, search, source } = request.query;
      if (source && !PHOTO_SOURCES.includes(source)) return reply.code(400).send({ error: `source must be one of ${PHOTO_SOURCES.join(", ")}` });
      const offset = Math.max(0, Number(request.query.offset) || 0);
      const limit = Math.min(MAX_PAGE, Math.max(1, Number(request.query.limit) || 20));
      const where = `p.aquarium_node_id = $1 AND ($2::text IS NULL OR p.title ILIKE '%' || $2 || '%') AND ($3::text IS NULL OR p.source = $3)`;
      const params = [aquariumNodeId, search || null, source || null];
      const [rows, count] = await Promise.all([
        pool.query(`${PHOTO_SELECT} WHERE ${where} ORDER BY p.created_at DESC, p.id DESC OFFSET $4 LIMIT $5`, [...params, offset, limit]),
        pool.query<{ total: string }>(`SELECT count(*) AS total FROM aquarium_photos p WHERE ${where}`, params),
      ]);
      return { items: rows.rows, total: Number(count.rows[0].total) };
    },
  );

  // The newest photo - the dashboard's photo block.
  app.get<{ Querystring: { aquariumNodeId: string } }>("/aquarium-photos/latest", async (request, reply) => {
    const result = await pool.query(`${PHOTO_SELECT} WHERE p.aquarium_node_id = $1 ORDER BY p.created_at DESC, p.id DESC LIMIT 1`, [
      request.query.aquariumNodeId,
    ]);
    if (!result.rows[0]) return reply.code(404).send({ error: "no photo yet" });
    return result.rows[0];
  });

  // The photo's file: `original` (as uploaded) or `preview`. Never
  // changes once stored, so it is cached for good.
  app.get<{ Params: { id: string; part: string } }>("/aquarium-photos/:id/:part", async (request, reply) => {
    const { part } = request.params;
    if (part !== "original" && part !== "preview") return reply.code(404).send({ error: "part must be original or preview" });
    const row = (await pool.query("SELECT aquarium_node_id, media_id FROM aquarium_photos WHERE id = $1", [request.params.id])).rows[0];
    if (!row) return reply.code(404).send({ error: "photo not found" });
    const scope = photoScope(row.aquarium_node_id);
    try {
      const entry = await media.store.get(scope, row.media_id);
      const name = part === "preview" && entry?.parts.includes(PHOTO_PREVIEW) ? PHOTO_PREVIEW : entry && media.originalPartOf(entry);
      if (!name) return reply.code(404).send({ error: "photo file not found" });
      const data = await media.store.readPart(scope, row.media_id, name);
      return reply.header("content-type", media.contentTypeForPart(name)).header("cache-control", "public, max-age=31536000, immutable").send(data);
    } catch (err) {
      return storeError(reply, err);
    }
  });

  // Upload (multipart, one image file). The title defaults to the file's
  // name without its extension.
  app.post<{ Querystring: { aquariumNodeId: string; title?: string } }>(
    "/aquarium-photos",
    { preHandler: requireAuth },
    async (request, reply) => {
      const aquariumNodeId = Number(request.query.aquariumNodeId);
      if (!Number.isInteger(aquariumNodeId)) return reply.code(400).send({ error: "aquariumNodeId is required" });
      const node = await pool.query("SELECT id FROM nodes WHERE id = $1 AND type = 'aquarium-control'", [aquariumNodeId]);
      if (!node.rows[0]) return reply.code(404).send({ error: "aquarium not found" });
      // @fastify/multipart, registered by core for every route
      const file = await (request as unknown as { file: (o: object) => Promise<MultipartUpload | undefined> }).file({
        limits: { fileSize: media.maxFileBytes },
      });
      if (!file) return reply.code(400).send({ error: "an image file is required" });
      const ext = media.extensionForMimeType(file.mimetype);
      if (!ext || ext === "json") return reply.code(400).send({ error: `unsupported image type "${file.mimetype}"` });
      const buffer = await file.toBuffer();
      if (file.file.truncated) return reply.code(413).send({ error: "file exceeds the maximum allowed size" });
      const scope = photoScope(aquariumNodeId);
      let mediaId: string;
      try {
        mediaId = (await media.store.create(scope, `original.${ext}`, buffer)).id;
        await media.store.writePart(scope, mediaId, PHOTO_PREVIEW, await resizeJpeg(buffer, previewMaxSide));
      } catch (err) {
        return storeError(reply, err);
      }
      const title = request.query.title ?? file.filename.replace(/\.[^.]*$/, "");
      const userId = sessionUserId(request);
      // the uploaded file itself - the gallery's details (2026-10-16)
      const fileInfo = { name: file.filename, mimeType: file.mimetype, sizeBytes: buffer.length };
      const inserted = await pool.query(
        `INSERT INTO aquarium_photos (aquarium_node_id, media_id, title, source, author_user_id, data) VALUES ($1, $2, $3, 'upload', $4, $5::jsonb) RETURNING id`,
        [aquariumNodeId, mediaId, title, userId, JSON.stringify({ file: fileInfo })],
      );
      return (await pool.query(`${PHOTO_SELECT} WHERE p.id = $1`, [inserted.rows[0].id])).rows[0];
    },
  );

  // Rename, and/or merge keys into `data`.
  app.patch<{ Params: { id: string }; Body: { title?: string; data?: Record<string, unknown> } }>(
    "/aquarium-photos/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const { title, data } = request.body ?? {};
      if (title !== undefined && typeof title !== "string") return reply.code(400).send({ error: "title must be a string" });
      const result = await pool.query(
        `UPDATE aquarium_photos SET title = COALESCE($2, title), data = data || $3::jsonb WHERE id = $1 RETURNING id`,
        [request.params.id, title === undefined ? null : title.trim(), JSON.stringify(data ?? {})],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: "photo not found" });
      return (await pool.query(`${PHOTO_SELECT} WHERE p.id = $1`, [request.params.id])).rows[0];
    },
  );

  app.delete<{ Params: { id: string } }>("/aquarium-photos/:id", { preHandler: requireAuth }, async (request, reply) => {
    const row = (await pool.query("DELETE FROM aquarium_photos WHERE id = $1 RETURNING aquarium_node_id, media_id", [request.params.id])).rows[0];
    if (!row) return reply.code(404).send({ error: "photo not found" });
    await media.store.remove(photoScope(row.aquarium_node_id), row.media_id);
    return { ok: true };
  });

  // --- backups (Service -> Backup, migrations/033) -------------------------
  // A snapshot of one aquarium's configuration: the configs of its
  // processes (BACKUP_KINDS - the simulation is a development tool, left
  // out), its profile, the device roles it had (to warn when applied to an
  // aquarium without them). Calibrations and history are data, not
  // configuration - not in it. Applied by the dashboard through the core
  // config route (each process's config, logged and pushed as any edit).
  const BACKUP_FORMAT = "nexus-aquarium-backup";
  const BACKUP_VERSION = 1;
  const BACKUP_KINDS = ["aquarium-control", "aquarium-co2-control", "aquarium-nutrient-dosing", "aquarium-water-quality", "aquarium-light-control"];
  // One-shot commands and running states are not configuration: left out
  // of a backup (or they would run again when it is applied), and a
  // running maintenance period is not restored.
  const TRANSIENT_KEYS = ["actionRequest", "testRequest", "calibratingProbe"];
  const configOnly = (kind: string, config: Record<string, any>) => {
    const out = Object.fromEntries(Object.entries(config ?? {}).filter(([k]) => !TRANSIENT_KEYS.includes(k)));
    if (kind === "aquarium-control" && out.maintenance) out.maintenance = { ...out.maintenance, startedAt: null, endsAt: null };
    return out;
  };
  const cleanContent = (content: any) => ({
    ...content,
    processes: Object.fromEntries(Object.entries(content.processes ?? {}).map(([kind, config]) => [kind, configOnly(kind, config as Record<string, any>)])),
  });
  const BACKUP_LIST = `SELECT b.id, b.aquarium_node_id, b.name, b.created_at, b.created_by, octet_length(b.content::text) AS bytes,
      b.content->'aquarium'->>'name' AS aquarium_name, ${AUTHOR_COLUMNS}
    FROM aquarium_backups b LEFT JOIN users u ON u.id = b.created_by`;

  const backupProblem = (content: any): string | null => {
    if (!content || typeof content !== "object") return "not a backup";
    if (content.format !== BACKUP_FORMAT) return "not an aquarium backup";
    if (content.version !== BACKUP_VERSION) return `backup version ${content.version} - this system reads ${BACKUP_VERSION}`;
    if (!content.processes || typeof content.processes !== "object") return "the backup has no process configs";
    if (Object.keys(content.processes).some((k) => !BACKUP_KINDS.includes(k))) return "the backup has an unknown process kind";
    return null;
  };
  const aquariumExists = async (nodeId: unknown) =>
    Boolean((await pool.query("SELECT 1 FROM nodes WHERE id = $1 AND type = 'aquarium-control'", [nodeId])).rows[0]);
  const insertBackup = async (nodeId: unknown, name: string, content: unknown, userId: number) => {
    const { id } = (
      await pool.query("INSERT INTO aquarium_backups (aquarium_node_id, name, content, created_by) VALUES ($1, $2, $3, $4) RETURNING id", [
        nodeId,
        name,
        JSON.stringify(content),
        userId,
      ])
    ).rows[0];
    return (await pool.query(`${BACKUP_LIST} WHERE b.id = $1`, [id])).rows[0];
  };

  app.get<{ Querystring: { aquariumNodeId?: string } }>("/aquarium-backups", async (request, reply) => {
    if (!request.query.aquariumNodeId) return reply.code(400).send({ error: "aquariumNodeId is required" });
    return (await pool.query(`${BACKUP_LIST} WHERE b.aquarium_node_id = $1 ORDER BY b.created_at DESC`, [request.query.aquariumNodeId])).rows;
  });

  // a new backup of the aquarium as it is now
  app.post<{ Body: { aquariumNodeId?: number; name?: string } }>("/aquarium-backups", { preHandler: requireAuth }, async (request, reply) => {
    const nodeId = request.body?.aquariumNodeId;
    const name = String(request.body?.name ?? "").trim();
    if (!name) return reply.code(400).send({ error: "a name is required" });
    if (!(await aquariumExists(nodeId))) return reply.code(404).send({ error: "aquarium not found" });
    const nodes = (await pool.query("SELECT id, name FROM nodes WHERE id = $1 OR parent_id = $1", [nodeId])).rows;
    const ids = nodes.map((n) => n.id);
    const processes = (await pool.query("SELECT kind, config FROM processes WHERE node_id = ANY($1) AND kind = ANY($2) ORDER BY id", [ids, BACKUP_KINDS])).rows;
    const roles = (await pool.query("SELECT DISTINCT capabilities->>'role' AS role FROM devices WHERE node_id = ANY($1) AND capabilities ? 'role' ORDER BY 1", [ids])).rows;
    const profile = (
      await pool.query(
        "SELECT description, address, latitude, longitude, contact_name, contact_phone, contact_email FROM aquarium_profiles WHERE aquarium_node_id = $1",
        [nodeId],
      )
    ).rows[0];
    const content = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      aquarium: { name: nodes.find((n) => n.id === Number(nodeId))?.name ?? "" },
      // one process per kind in an aquarium
      processes: Object.fromEntries(processes.map((p) => [p.kind, configOnly(p.kind, p.config)])),
      profile: profile ?? null,
      roles: roles.map((r) => r.role),
    };
    return insertBackup(nodeId, name, content, sessionUserId(request));
  });

  // a backup file from elsewhere (downloaded before, another aquarium)
  app.post<{ Body: { aquariumNodeId?: number; name?: string; content?: unknown } }>(
    "/aquarium-backups/upload",
    { preHandler: requireAuth },
    async (request, reply) => {
      const nodeId = request.body?.aquariumNodeId;
      const name = String(request.body?.name ?? "").trim();
      if (!name) return reply.code(400).send({ error: "a name is required" });
      const problem = backupProblem(request.body?.content);
      if (problem) return reply.code(400).send({ error: problem });
      if (!(await aquariumExists(nodeId))) return reply.code(404).send({ error: "aquarium not found" });
      return insertBackup(nodeId, name, cleanContent(request.body?.content), sessionUserId(request));
    },
  );

  // one backup with its content (to download or apply)
  app.get<{ Params: { id: string } }>("/aquarium-backups/:id", async (request, reply) => {
    const row = (await pool.query("SELECT id, aquarium_node_id, name, created_at, content FROM aquarium_backups WHERE id = $1", [request.params.id])).rows[0];
    if (!row) return reply.code(404).send({ error: "backup not found" });
    return row;
  });

  app.delete<{ Params: { id: string } }>("/aquarium-backups/:id", { preHandler: requireAuth }, async (request, reply) => {
    const row = (await pool.query("DELETE FROM aquarium_backups WHERE id = $1 RETURNING id", [request.params.id])).rows[0];
    if (!row) return reply.code(404).send({ error: "backup not found" });
    return { ok: true };
  });
}

// The part of @fastify/multipart's file this plugin reads.
interface MultipartUpload {
  filename: string;
  mimetype: string;
  file: { truncated: boolean };
  toBuffer(): Promise<Buffer>;
}
