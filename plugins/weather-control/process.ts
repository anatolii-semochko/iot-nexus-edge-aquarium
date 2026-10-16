/**
 * "weather-control" process kind - the software-side half of the
 * outdoor weather station (`Node Weather Control.txt`, AGENTS_TO_DO.md
 * 2026-08-23). Device/node *types* (temperature, humidity, pressure,
 * light, light-level, the `weather-node` node type) stay in nexus-edge's
 * own public Library (devices/) - this file is the project-specific
 * "recipe" (which real node, which real devices, which zone
 * boundaries), same extension-point pattern `../control-node/process.ts`
 * already established (that file's own header comment explains the
 * mechanism itself in full).
 *
 * Unlike control-node, this process has no Pulse/watchdog concept at
 * all - weather-node's own firmware never receives anything from
 * NexusEdge (see that node type's own docs/wiring.md). This loop just:
 *  - reads the raw light Device every tick and classifies it against
 *    this process's own `config.zones` (edited via the
 *    WeatherZonesSection.jsx Settings-popup section, nexus-edge core UI)
 *    into one of the 6 `light-level` enum values;
 *  - writes the result into the `light-level` Device via the new
 *    `apiClient.setDeviceReading()` (PUT /devices/:id/reading,
 *    nexus-edge AGENTS.md section 66) - the only write this process kind
 *    makes at all, and only when the classification actually changes,
 *    same "don't republish an unchanged value every tick" restraint
 *    `../control-node/process.ts` applies to its own heartbeat touch;
 *  - touches this node's own liveness (`apiClient.touchNodeHeartbeats`)
 *    on an actual Heartbeat Device change, identical mechanism/reasoning
 *    to `../control-node/process.ts`'s own copy of this - see that
 *    file's header for the full "why only on change" explanation.
 *
 * No warning/error thresholds of its own (unlike control-node's
 * temperature/humidity range checks) - the spec never asked for any on
 * this process; that kind of policy belongs to a future *consumer*
 * process (e.g. an outdoor-lighting controller reading this node's
 * `light-level` Device by id), not to this one, which only measures and
 * classifies.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry/apiClient/logger types live in nexus-edge's own orchestrator package, not importable here (see file header) - keeping this file dependency-free is the point, not a shortcut.
export default function registerWeatherControl(register: any, { apiClient, logger }: any): void {
  // Last-seen Heartbeat counter value and last-published light-level per
  // process id - in-memory only, resets cleanly on restart, same
  // reasoning as ../control-node/process.ts's own lastHeartbeat map.
  const lastHeartbeat = new Map<number, number>();
  const lastLightLevel = new Map<number, string>();

  // Which zone a raw value currently falls into - mirrors
  // apps/ui/src/views/processes/lightLevels.js's own classifyRawLight()
  // (nexus-edge core), kept in sync by hand (that file has its own
  // header comment on why - no shared types package exists yet between
  // the UI and a target project's own plugin).
  const classify = (zones: { key: string; min?: number }[], value: number): string | undefined => {
    let current: string | undefined = zones[0]?.key;
    for (const zone of zones) {
      if (zone.min === undefined || value >= zone.min) current = zone.key;
    }
    return current;
  };

  register("weather-control", async (process: any) => {
    const {
      nodeId,
      heartbeatDeviceId,
      temperatureDeviceId,
      humidityDeviceId,
      pressureDeviceId,
      lightDeviceId,
      lightLevelDeviceId,
      zones,
    } = process.config;

    if (
      nodeId === undefined ||
      heartbeatDeviceId === undefined ||
      lightDeviceId === undefined ||
      lightLevelDeviceId === undefined ||
      !Array.isArray(zones)
    ) {
      logger.warn(
        { processId: process.id },
        "weather-control process is missing nodeId/heartbeatDeviceId/lightDeviceId/lightLevelDeviceId/zones",
      );
      return;
    }

    // The tick's readings in ONE batch request (were five GET
    // /devices/:id; AGENTS_TO_DO.md 2026-10-16, the Raspberry budget); an
    // older core without the batch route - one request each.
    const ids = [heartbeatDeviceId, temperatureDeviceId, humidityDeviceId, pressureDeviceId, lightDeviceId].filter((id): id is number => typeof id === "number");
    const read = new Map<number, unknown>();
    if (typeof apiClient.getDeviceValues === "function") {
      const { values } = await apiClient.getDeviceValues([...new Set(ids)]);
      for (const id of ids) if (values?.[id] && values[id].source !== "error") read.set(id, values[id].value);
    } else {
      await Promise.all(ids.map(async (id) => read.set(id, (await apiClient.getDevice(id)).value)));
    }

    // Heartbeat: touch the node's own liveness only on an actual change -
    // see file header for why a same-value read must not count as
    // "fresh" (EdgeX's CAN transport caches "latest frame" with no
    // expiry).
    const heartbeat = Number(read.get(heartbeatDeviceId));
    if (Number.isFinite(heartbeat)) {
      const previous = lastHeartbeat.get(process.id);
      lastHeartbeat.set(process.id, heartbeat);
      if (previous !== undefined && previous !== heartbeat) {
        await apiClient.touchNodeHeartbeats([nodeId]);
      }
    }

    // Fan out the remaining raw readings just to surface a warning if
    // one comes back non-numeric - nothing here computes anything from
    // temperature/humidity/pressure, WeatherControlPanel.jsx reads those
    // Devices directly.
    if (temperatureDeviceId !== undefined && !Number.isFinite(Number(read.get(temperatureDeviceId)))) {
      logger.warn({ processId: process.id }, "weather-control: no valid Temperature reading");
    }
    if (humidityDeviceId !== undefined && !Number.isFinite(Number(read.get(humidityDeviceId)))) {
      logger.warn({ processId: process.id }, "weather-control: no valid Humidity reading");
    }
    if (pressureDeviceId !== undefined && !Number.isFinite(Number(read.get(pressureDeviceId)))) {
      logger.warn({ processId: process.id }, "weather-control: no valid Pressure reading");
    }

    const light = Number(read.get(lightDeviceId));
    if (!Number.isFinite(light)) {
      logger.warn({ processId: process.id }, "weather-control: no valid Light reading");
      return;
    }

    const level = classify(zones, light);
    if (level === undefined) return;

    if (lastLightLevel.get(process.id) !== level) {
      lastLightLevel.set(process.id, level);
      await apiClient.setDeviceReading(lightLevelDeviceId, level);
    }
  });
}
