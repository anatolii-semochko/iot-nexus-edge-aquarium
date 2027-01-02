import fs from "node:fs";
import { wem } from "../aquarium/wem.ts";
/**
 * "control-node" process kind - the software half of the Raspberry Control
 * Node (the watchdog board, AGENTS_TO_DO.md 2026-08-09;
 * Raspberry Control Board, 2026-11-28). Node / device *types* stay in
 * Rasbora core's Library (devices/nodes/control-node/); this file is the
 * project's recipe for the real instance.
 *
 * Two independent heartbeat directions (Rasbora watches the
 * node's heartbeat, the node watches Rasbora's):
 *  - Pulse (Rasbora -> node): written every tick; losing it drives the
 *    firmware's own autonomous LED / buzzer / reset escalation and its fan
 *    failsafe - none of that lives here, it must work with this process dead.
 *  - Heartbeat (node -> Rasbora): a counter the firmware increments every
 *    second; only a *change* proves freshness (EdgeX keeps the latest CAN
 *    frame with no expiry), then `POST /nodes/heartbeat`.
 *
 * Readings: enclosure temperature / humidity (AHT20), the Pi's 5 V supply
 * (INA226: voltage, current, power) - two-sided warning / error ranges, the
 * same WEM pattern as before. Every device is optional (a board without some
 * module): a missing device id, a NaN (the firmware sends NaN for a missing
 * module), or a reading older than `readingStaleS` counts as "no reading" -
 * no metric, no message, the panel shows the module as absent.
 *
 * Fan - double control: this process commands the speed from a curve
 * "temperature -> %" (the Pi's SoC, the enclosure or the hotter of the two),
 * with a hysteresis on the way down, every tick (the command is also the
 * keepalive: the firmware goes to 100 % by itself after 10 s without one, or
 * without the pulse). `fanMode`: auto (the curve), manual (`fanManualPercent`),
 * off (no commands - the node decides, i.e. 100 %).
 */

// the pulse's pace the firmware counts on (config.h PULSE_EXPECTED_INTERVAL_MS)
const PULSE_EVERY_MS = 1000;
const THERMAL_ZONES_DIR = "/sys/class/thermal";
// defaults of the settings a config may lack (an instance seeded before them)
const DEFAULTS = {
  readingStaleS: 10,
  fanMode: "auto",
  fanSource: "max",
  fanManualPercent: 50,
  fanHysteresisC: 3,
  fanCurve: [
    { t: 45, p: 0 },
    { t: 55, p: 40 },
    { t: 65, p: 70 },
    { t: 75, p: 100 },
  ],
  // seconds the node may report its failsafe while commands go out before it
  // is a warning (the node's own 10 s command timeout + a margin)
  fanFailsafeGraceS: 15,
};

// the series the panel's chart draws (process:<id>:<key>)
const SERIES = [
  { valueKey: "temperature", name: "Enclosure temperature", unit: "°C" },
  { valueKey: "humidity", name: "Enclosure humidity", unit: "%" },
  { valueKey: "socTemp", name: "Pi SoC temperature", unit: "°C" },
  { valueKey: "voltage", name: "Pi supply voltage", unit: "V" },
  { valueKey: "current", name: "Pi supply current", unit: "A" },
  { valueKey: "power", name: "Pi supply power", unit: "W" },
  { valueKey: "fanDuty", name: "Fan duty", unit: "%" },
  { valueKey: "fanCommand", name: "Fan command", unit: "%" },
];

type Entry = { code: string; level: number; text: string; i18n?: unknown };
type CurvePoint = { t: number; p: number };

// the hottest thermal zone of this host (the Pi's SoC), as Resource Monitor
function readSocTemp(): number | undefined {
  let zones: string[];
  try {
    zones = fs.readdirSync(THERMAL_ZONES_DIR).filter((n) => n.startsWith("thermal_zone"));
  } catch {
    return undefined;
  }
  let max: number | undefined;
  for (const zone of zones) {
    try {
      const c = Number.parseInt(fs.readFileSync(`${THERMAL_ZONES_DIR}/${zone}/temp`, "utf8"), 10) / 1000;
      if (Number.isFinite(c) && (max === undefined || c > max)) max = c;
    } catch {
      // one zone failing - keep the rest
    }
  }
  return max;
}

// linear between the curve's points, flat outside them
export function curvePercent(curve: CurvePoint[], t: number): number {
  const pts = [...curve].filter((c) => Number.isFinite(c?.t) && Number.isFinite(c?.p)).sort((a, b) => a.t - b.t);
  if (pts.length === 0) return 100;
  if (t <= pts[0].t) return pts[0].p;
  if (t >= pts[pts.length - 1].t) return pts[pts.length - 1].p;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i].t) {
      const a = pts[i - 1];
      const b = pts[i];
      return a.p + ((b.p - a.p) * (t - a.t)) / (b.t - a.t);
    }
  }
  return pts[pts.length - 1].p;
}

// up at once, down only once the temperature is `hysteresis` below the point
// that would give the lower value
export function fanPercent(curve: CurvePoint[], t: number, hysteresis: number, last: number | undefined): number {
  const rising = Math.round(curvePercent(curve, t));
  if (last === undefined || rising >= last) return Math.max(0, Math.min(100, rising));
  const falling = Math.round(curvePercent(curve, t + Math.max(0, hysteresis)));
  return Math.max(0, Math.min(100, Math.min(last, falling)));
}

export default function registerControlNode(register: any, { apiClient, logger, keepAlive }: any): void {
  const lastHeartbeat = new Map<number, number>();
  const heartbeatChangedAt = new Map<number, number>();
  const lastFan = new Map<number, number>();
  const failsafeSince = new Map<number, number>();
  const declared = new Set<number>();

  register("control-node", async (process: any) => {
    const cfg = { ...DEFAULTS, ...process.config };
    const { nodeId, pulseDeviceId, heartbeatDeviceId } = cfg;
    const staleMs = Number(cfg.readingStaleS) * 1000;

    // a device's number, or undefined (no device, no reading, NaN, stale)
    const read = async (deviceId: unknown): Promise<number | undefined> => {
      if (deviceId === undefined || deviceId === null) return undefined;
      try {
        const d = await apiClient.getDevice(Number(deviceId));
        if (d?.value === null || d?.value === undefined) return undefined;
        const v = typeof d.value === "boolean" ? (d.value ? 1 : 0) : Number(d.value);
        if (!Number.isFinite(v)) return undefined;
        if (typeof d.readingOrigin === "number" && Date.now() - d.readingOrigin > staleMs) return undefined;
        return v;
      } catch {
        return undefined;
      }
    };

    if (pulseDeviceId !== undefined && pulseDeviceId !== null) {
      try {
        // the firmware raises its alarm after 2 s without it - repeated between the turns of a longer tick
        await keepAlive(`control-node:${process.id}:pulse`, PULSE_EVERY_MS, () => apiClient.setDeviceAuto(pulseDeviceId, true, { always: true }));
      } catch (err) {
        // the readings and the messages go on (the node raises its own alarm)
        logger.warn({ processId: process.id, err }, "control-node: pulse write failed");
      }
    }

    if (heartbeatDeviceId !== undefined && heartbeatDeviceId !== null && nodeId !== undefined) {
      const heartbeat = await read(heartbeatDeviceId);
      if (heartbeat !== undefined) {
        const previous = lastHeartbeat.get(process.id);
        lastHeartbeat.set(process.id, heartbeat);
        // the node's liveness is the device-service's now (its heartbeat consumer - Rasbora, iot
        // PLAN_LIVENESS.md); here only the panel's "node alive" age
        if (previous !== undefined && previous !== heartbeat) {
          heartbeatChangedAt.set(process.id, Date.now());
        }
      }
    }

    const [temperature, humidity, voltage, current, power, fanDuty, fanFailsafe] = await Promise.all([
      read(cfg.temperatureDeviceId),
      read(cfg.humidityDeviceId),
      read(cfg.voltageDeviceId),
      read(cfg.currentDeviceId),
      read(cfg.powerDeviceId),
      read(cfg.fanDutyDeviceId),
      read(cfg.fanFailsafeDeviceId),
    ]);
    const socTemp = readSocTemp();

    // the fan command
    let fanCommand: number | undefined;
    if (cfg.fanDeviceId !== undefined && cfg.fanDeviceId !== null && cfg.fanMode !== "off") {
      if (cfg.fanMode === "manual") {
        fanCommand = Math.max(0, Math.min(100, Math.round(Number(cfg.fanManualPercent))));
      } else {
        const source =
          cfg.fanSource === "soc" ? socTemp
          : cfg.fanSource === "enclosure" ? temperature
          : [socTemp, temperature].filter((v): v is number => v !== undefined).reduce<number | undefined>((m, v) => (m === undefined || v > m ? v : m), undefined);
        // no temperature to go by - full speed, as the node itself would
        fanCommand = source === undefined ? 100 : fanPercent(cfg.fanCurve, source, Number(cfg.fanHysteresisC), lastFan.get(process.id));
      }
      lastFan.set(process.id, fanCommand);
      try {
        await apiClient.setDeviceAuto(cfg.fanDeviceId, fanCommand, { always: true });
      } catch (err) {
        logger.warn({ processId: process.id, err }, "control-node: fan command failed");
      }
    } else {
      lastFan.delete(process.id);
    }

    const metrics: Record<string, number> = {};
    const put = (k: string, v: number | undefined) => {
      if (v !== undefined && Number.isFinite(v)) metrics[k] = Math.round(v * 1000) / 1000;
    };
    put("temperature", temperature);
    put("humidity", humidity);
    put("socTemp", socTemp);
    put("voltage", voltage);
    put("current", current);
    put("power", power);
    put("fanDuty", fanDuty);
    put("fanFailsafe", fanFailsafe);
    put("fanCommand", fanCommand);
    // seconds since the node's heartbeat last moved (the panel's "node alive")
    const changedAt = heartbeatChangedAt.get(process.id);
    if (changedAt !== undefined) put("heartbeatAgeS", Math.round((Date.now() - changedAt) / 1000));
    await apiClient.setMetrics(process.id, metrics);

    if (!declared.has(process.id)) {
      try {
        await apiClient.declareSeries(process.id, SERIES);
        declared.add(process.id);
      } catch (err) {
        logger.warn({ processId: process.id, err }, "control-node: failed to declare the series");
      }
    }

    // messages: two-sided ranges
    const errors: Entry[] = [];
    const warnings: Entry[] = [];
    const range = (
      value: number | undefined,
      code: string,
      template: string,
      key: string,
      [min, max, warnMin, warnMax]: (number | undefined)[],
      decimals: number,
    ) => {
      if (value === undefined) return;
      const below = (lim: number | undefined) => lim !== undefined && lim !== null && value < lim;
      const above = (lim: number | undefined) => lim !== undefined && lim !== null && value > lim;
      const shown = value.toFixed(decimals);
      if (below(min) || above(max)) {
        errors.push({ code: `${code}_error`, level: 1, ...wem(template, { [key]: shown, v: min ?? "-inf", v2: max ?? "+inf" }) });
      } else if (below(warnMin) || above(warnMax)) {
        warnings.push({ code: `${code}_warning`, level: 1, ...wem(template, { [key]: shown, v: warnMin ?? "-inf", v2: warnMax ?? "+inf" }) });
      }
    };
    range(temperature, "temperature", "Enclosure temperature {{temperature}}C is outside [{{v}}, {{v2}}]", "temperature",
      [cfg.envTempMin, cfg.envTempMax, cfg.envTempWarnMin, cfg.envTempWarnMax], 1);
    range(humidity, "humidity", "Enclosure humidity {{humidity}}%RH is outside [{{v}}, {{v2}}]", "humidity",
      [cfg.envHumidityMin, cfg.envHumidityMax, cfg.envHumidityWarnMin, cfg.envHumidityWarnMax], 1);
    range(voltage, "supply_voltage", "The Pi's supply {{voltage}} V is outside [{{v}}, {{v2}}]", "voltage",
      [cfg.supplyVoltMin, cfg.supplyVoltMax, cfg.supplyVoltWarnMin, cfg.supplyVoltWarnMax], 2);

    // the node overrides our commands for long - they don't reach it
    if (fanCommand === undefined || fanFailsafe !== 1) failsafeSince.delete(process.id);
    else if (!failsafeSince.has(process.id)) failsafeSince.set(process.id, Date.now());
    const overriddenAt = failsafeSince.get(process.id);
    if (overriddenAt !== undefined && Date.now() - overriddenAt > Number(cfg.fanFailsafeGraceS) * 1000) {
      warnings.push({ code: "fan_failsafe", level: 1, ...wem("The fan runs at 100 % on the node's own failsafe - the speed commands don't reach it") });
    }

    await apiClient.setCritical(process.id, errors.length > 0);
    await apiClient.setWarning(process.id, errors.length === 0 && warnings.length > 0);
    await apiClient.syncMessages(process.id, "error", errors);
    await apiClient.syncMessages(process.id, "warning", warnings);
  });
}
