/**
 * "aquarium-water-quality" process kind (AGENTS_TO_DO.md 2026-10-09) -
 * one per Water Quality node (`node_id`), attached to its aquarium by
 * `nodes.parent_id`. Reads the chemistry probes present on the node (each
 * is optional: DO %, DO mg/L, EC, NO3, NH4), publishes them (+ TDS) as
 * metrics, raises a failed probe, and drives the node's status LEDs from
 * the values' zones. The zone LIMITS are the aquarium's gauge settings
 * (gauges.ts, the base process's config) and the zone WEM is raised by
 * the base process - one place for a value's limits. Probe calibration
 * reminders and the probe-vs-test check are base-process services too.
 */

import { duringMaintenance, inMaintenance, withLevels } from "./messages.ts";
import { withControlDefaults } from "./controlConfig.ts";
import { cachedFleet, driveNodeSignaling, createTopologyCache, readValues, aquariumHoldMs, createMessageDebouncer } from "./context.ts";
import { GAUGE_DEFS, gaugeSettings, zoneOf } from "./gauges.ts";
import { withWqDefaults } from "./wqConfig.ts";
import { wem } from "./wem.ts";

// `subject` - the service it is about (services.ts id); absent - the aquarium as a whole
type Msg = { code: string; level: number; text: string; subject?: string };

// metrics key -> calibratable probe (aquarium_calibrations.probe)
const PROBE_OF: Record<string, string> = { o2: "do", o2mgl: "do", ec: "ec", no3: "no3", nh4: "nh4" };

// `key` = the gauge id in gauges.ts (zones) and the metrics field
const PROBES = [
  { role: "do-saturation", key: "o2", label: "Dissolved O2", unit: "%", min: 0, max: 250 },
  { role: "do-concentration", key: "o2mgl", label: "Dissolved O2", unit: "mg/L", min: 0, max: 30 },
  { role: "conductivity", key: "ec", label: "Conductivity", unit: "uS/cm", min: 0, max: 20000 },
  { role: "nitrate", key: "no3", label: "Nitrate", unit: "mg/L", min: 0, max: 500 },
  { role: "ammonium", key: "nh4", label: "Ammonium", unit: "mg/L", min: 0, max: 50 },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- orchestrator types aren't importable from a plugin
export function registerAquariumWaterQuality(register: any, ctx: any): void {
  const { apiClient } = ctx;
  const topologies = createTopologyCache(apiClient);
  const debounce = createMessageDebouncer();
  const leds = new Map<number, boolean>();

  register("aquarium-water-quality", async (process: any) => {
    if (process.node_id == null) return;
    const now = Date.now();
    const { nodes } = await cachedFleet(apiClient);
    const self = nodes.find((n: any) => n.id === process.node_id);
    if (!self?.parent_id) {
      await apiClient.setWarning(process.id, true);
      await apiClient.syncMessages(process.id, "warning", [
        { code: "not_attached", level: 1, ...wem("Water Quality is not attached to an aquarium (Node settings -> Attached to)") },
      ]);
      return;
    }
    const topology = await topologies.get(self.parent_id);
    const node = topology.nodes.find((n) => n.id === process.node_id);
    const cfg = withWqDefaults(process.config ?? {});
    const errors: Msg[] = [];
    const warnings: Msg[] = [];
    const values: Record<string, number | null> = {};
    const gaugeConfig = topology.controlProcess?.config?.gauges ?? {};
    // limits of these values don't depend on the snapshot - a stub is enough
    const snapshotStub: any = { equipment: { volumeL: 0, pumpMaxLph: 0 }, waterChangeDailyPercent: 0 };
    let ledState: "ok" | "warning" | "error" = "ok";

    // a calibration wizard has this probe in a solution: no reading, no checks
    const calibrating = process.config?.calibratingProbe?.until > Date.now() ? process.config.calibratingProbe.probe : null;
    // every probe in ONE batch read
    const readings = await readValues(apiClient, PROBES.map((p) => node?.devices.get(p.role)?.id));
    await Promise.all(
      PROBES.map(async (p) => {
        const device = node?.devices.get(p.role);
        if (!device) return; // probe not installed - optional
        if (calibrating && PROBE_OF[p.key] === calibrating) {
          values[p.key] = null;
          return;
        }
        const raw = readings.get(device.id);
        const n = Number(raw);
        const valid = raw !== undefined && raw !== null && Number.isFinite(n) && n >= p.min && n <= p.max;
        values[p.key] = valid ? n : null;
        if (!valid) {
          if (p.key !== "o2mgl") errors.push({ code: `${p.key}_sensor`, level: 1, ...wem("{{label}} probe failed", { label: p.label }), ...(p.key === "o2" ? { subject: "aeration" } : {}) });
          return;
        }
        // the node's LEDs follow the values' zones (no WEM here - see header)
        const g = GAUGE_DEFS.find((x) => x.id === p.key);
        const v = g?.values[0];
        if (!g || !v) return;
        const zone = zoneOf(n, gaugeSettings(gaugeConfig, g, v, snapshotStub).limits);
        if (zone === "error") ledState = "error";
        else if (zone === "warning" && ledState === "ok") ledState = "warning";
      }),
    );

    // what is raised (and shown on LEDs) - after its hold time (createMessageDebouncer)
    // levels from Service -> Settings -> Messages (null - not raised)
    const aquarium = withControlDefaults(topology.controlProcess?.config ?? {});
    const signaling = aquarium.signaling;
    // a maintenance period: only the critical messages
    const muted = inMaintenance(aquarium.maintenance, now);
    const shownErrors = debounce(process.id, "error", withLevels("aquarium-water-quality", "error", muted ? duringMaintenance("aquarium-water-quality", errors) : errors, signaling.levels), now, aquariumHoldMs);
    const shownWarnings = debounce(process.id, "warning", withLevels("aquarium-water-quality", "warning", muted ? duringMaintenance("aquarium-water-quality", warnings) : warnings, signaling.levels), now, aquariumHoldMs);
    const worst = shownErrors.length > 0 ? "error" : shownWarnings.length > 0 ? "warning" : ledState;
    await driveNodeSignaling(ctx, process.id, process.config, node, worst, leds, signaling.quietHours);
    await apiClient.setMetrics(process.id, {
      ...values,
      tds: values.ec != null ? Math.round(values.ec * cfg.tdsFactor) : null,
      installed: PROBES.filter((p) => node?.devices.has(p.role)).map((p) => p.key),
    } as any);
    await apiClient.setCritical(process.id, shownErrors.length > 0);
    await apiClient.setWarning(process.id, shownWarnings.length > 0);
    await apiClient.syncMessages(process.id, "error", shownErrors);
    await apiClient.syncMessages(process.id, "warning", shownWarnings);
  }, { intervalMs: 5000 }); // every 5 s - the probes report every few seconds (AGENTS_TO_DO.md 2026-10-16)
}
