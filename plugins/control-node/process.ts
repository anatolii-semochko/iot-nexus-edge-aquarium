import { wem } from "../aquarium/wem.ts";
/**
 * "control-node" process kind - the software-side half of the "НОДА
 * КОНТРОЛЮ" watchdog board (AGENTS_TO_DO.md, 2026-08-09). Device/node
 * *types* (led, active-buzzer, button, temperature, humidity, pulse,
 * heartbeat, the `control-node` node type) stay in nexus-edge's own
 * public Library (devices/) - this file is the project-specific
 * "recipe" (which real node, which real devices, which thresholds), the
 * same extension-point pattern `../temperature-control` already
 * established (nexus-edge-smart-house's own copy of this comment
 * explains the mechanism itself in full).
 *
 * Two entirely independent heartbeat directions, confirmed with the user
 * (AGENTS_TO_DO.md 2026-08-09: "Не плутаємо! NexusEdge контролює
 * серцебиття ноди. А нода контролює серцебиття NexusEdge. Незалежно один
 * від другого."):
 *  - Pulse (NexusEdge -> node): written `true` every tick. The node's
 *    own firmware watches for this arriving; losing it drives that
 *    board's 100% autonomous LED/buzzer/reset escalation - none of that
 *    logic lives here, on purpose, since the whole point is it must keep
 *    working even after this very process has stopped running.
 *  - Heartbeat (node -> NexusEdge): a free-running counter the node's
 *    firmware increments once/sec. Read every tick and compared against
 *    the last tick's value (in-memory, per process id) - only a *change*
 *    proves freshness, since EdgeX's CAN transport caches "latest frame"
 *    with no expiry (a value that never changes would misread as "still
 *    alive" forever). On a change, calls the new
 *    `POST /nodes/heartbeat` (nexus-edge's own heartbeatControl.ts) -
 *    this is what finally makes the platform's Heartbeating Control
 *    (nexus-edge AGENTS.md section 28) track node liveness at all; it
 *    was process-only until this device/process pair existed.
 *
 * Temperature/humidity: plain two-sided range monitoring (both a min and
 * a max matter for an enclosure - too cold is as much a signal as too
 * hot), same WEM error/warning pattern `resourceMonitor.ts` (nexus-edge
 * CORE) already uses for its own thresholds, just two-sided instead of
 * ceiling-only. `humidityDeviceId` is optional/nullable - an early
 * bring-up instance wired to a DS18B20 (temperature-only, 1-Wire) rather
 * than the target AHT10/AHT20 (I2C) has no humidity reading at all, and
 * this loop tolerates that (skips humidity checks entirely) rather than
 * treating a missing sensor as an error condition.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry/apiClient/logger types live in nexus-edge's own orchestrator package, not importable here (see file header) - keeping this file dependency-free is the point, not a shortcut.
export default function registerControlNode(register: any, { apiClient, logger }: any): void {
  // Last-seen Heartbeat counter value per process id - in-memory only,
  // resets cleanly on restart (a fresh `undefined` here just means "skip
  // the touch this one tick", same defensive stance as CORE's
  // resourceMonitor.ts first-tick CPU-sample gap - nothing here needs to
  // survive a restart).
  const lastHeartbeat = new Map<number, number>();

  register("control-node", async (process: any) => {
    const {
      nodeId,
      pulseDeviceId,
      heartbeatDeviceId,
      temperatureDeviceId,
      humidityDeviceId,
      envTempMin: tempMin,
      envTempMax: tempMax,
      envTempWarnMin: tempWarnMin,
      envTempWarnMax: tempWarnMax,
      envHumidityMin: humidityMin,
      envHumidityMax: humidityMax,
      envHumidityWarnMin: humidityWarnMin,
      envHumidityWarnMax: humidityWarnMax,
    } = process.config;

    if (nodeId === undefined || pulseDeviceId === undefined || heartbeatDeviceId === undefined || temperatureDeviceId === undefined) {
      logger.warn(
        { processId: process.id },
        "control-node process is missing nodeId/pulseDeviceId/heartbeatDeviceId/temperatureDeviceId",
      );
      return;
    }

    // Pulse: written unconditionally, every tick, regardless of anything
    // else below - the node's own watchdog escalation depends on this
    // arriving on schedule, not on whether e.g. a sensor read happens to
    // fail this same tick. `always` - the same `true` every tick: not
    // deduplicated like the other AUTO writes (apiClient.setDeviceAuto).
    await apiClient.setDeviceAuto(pulseDeviceId, true, { always: true });

    // Heartbeat: touch the node's own liveness only on an actual change,
    // not every tick - see file header for why a same-value read must
    // not count as "fresh".
    const heartbeatDevice = await apiClient.getDevice(heartbeatDeviceId);
    const heartbeat = Number(heartbeatDevice.value);
    if (Number.isFinite(heartbeat)) {
      const previous = lastHeartbeat.get(process.id);
      lastHeartbeat.set(process.id, heartbeat);
      if (previous !== undefined && previous !== heartbeat) {
        await apiClient.touchNodeHeartbeats([nodeId]);
      }
    }

    const temperatureDevice = await apiClient.getDevice(temperatureDeviceId);
    const temperature = Number(temperatureDevice.value);

    const humidity = humidityDeviceId
      ? Number((await apiClient.getDevice(humidityDeviceId)).value)
      : undefined;

    // Live readings for ControlNodePanel.jsx (CORE UI, KIND_PANELS) - same
    // setMetrics/live-feed mechanism resourceMonitor.ts uses, just a
    // differently-shaped payload (processRegistry.ts's ProcessMetrics is
    // now generic for exactly this reason). `humidity` omitted (not sent
    // as e.g. 0) when this instance has no humidity device at all.
    const metrics: Record<string, number> = {};
    if (Number.isFinite(temperature)) metrics.temperature = temperature;
    if (humidity !== undefined && Number.isFinite(humidity)) metrics.humidity = humidity;
    await apiClient.setMetrics(process.id, metrics);

    const belowMin = (value: number, min: number | undefined) => min !== undefined && value < min;
    const aboveMax = (value: number, max: number | undefined) => max !== undefined && value > max;

    const errorEntries: { code: string; level: number; text: string }[] = [];
    const warningEntries: { code: string; level: number; text: string }[] = [];

    if (Number.isFinite(temperature)) {
      const tempError = belowMin(temperature, tempMin) || aboveMax(temperature, tempMax);
      const tempWarning = !tempError && (belowMin(temperature, tempWarnMin) || aboveMax(temperature, tempWarnMax));
      if (tempError) {
        errorEntries.push({
          code: "temperature_error",
          level: 1,
          ...wem("Enclosure temperature {{temperature}}C is outside [{{v}}, {{v2}}]", { temperature: temperature.toFixed(1), v: tempMin ?? "-inf", v2: tempMax ?? "+inf" }),
        });
      } else if (tempWarning) {
        warningEntries.push({
          code: "temperature_warning",
          level: 1,
          ...wem("Enclosure temperature {{temperature}}C is outside [{{v}}, {{v2}}]", { temperature: temperature.toFixed(1), v: tempWarnMin ?? "-inf", v2: tempWarnMax ?? "+inf" }),
        });
      }
    } else {
      logger.warn({ processId: process.id }, "control-node: no valid Temperature reading");
    }

    if (humidity !== undefined) {
      if (Number.isFinite(humidity)) {
        const humidityError = belowMin(humidity, humidityMin) || aboveMax(humidity, humidityMax);
        const humidityWarning =
          !humidityError && (belowMin(humidity, humidityWarnMin) || aboveMax(humidity, humidityWarnMax));
        if (humidityError) {
          errorEntries.push({
            code: "humidity_error",
            level: 1,
            ...wem("Enclosure humidity {{humidity}}%RH is outside [{{v}}, {{v2}}]", { humidity: humidity.toFixed(1), v: humidityMin ?? "-inf", v2: humidityMax ?? "+inf" }),
          });
        } else if (humidityWarning) {
          warningEntries.push({
            code: "humidity_warning",
            level: 1,
            ...wem("Enclosure humidity {{humidity}}%RH is outside [{{v}}, {{v2}}]", { humidity: humidity.toFixed(1), v: humidityWarnMin ?? "-inf", v2: humidityWarnMax ?? "+inf" }),
          });
        }
      } else {
        logger.warn({ processId: process.id }, "control-node: no valid Humidity reading");
      }
    }

    await apiClient.setCritical(process.id, errorEntries.length > 0);
    await apiClient.setWarning(process.id, errorEntries.length === 0 && warningEntries.length > 0);
    await apiClient.syncMessages(process.id, "error", errorEntries);
    await apiClient.syncMessages(process.id, "warning", warningEntries);
  });
}
