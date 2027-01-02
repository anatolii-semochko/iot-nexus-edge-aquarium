/**
 * The aquarium's message kinds that are not a gauge value's zone
 * (AGENTS_TO_DO.md 2026-10-14: every WEM level in one place - Service ->
 * Settings -> Messages): the safety rules (safety.ts), the equipment's
 * faults, the supplies and the reminders. A value leaving its zone takes
 * its level from the gauge settings (the same table shows those).
 *
 * Each kind: the service it belongs to, which types it raises, the
 * process message codes it covers (a code ending in "_" is a prefix - a
 * channel / cartridge number follows). Its levels live in the control
 * config `signaling.levels[<kind>] = {warning, error}` (missing - the
 * default 1, null - no message); the processes read them in the logic
 * step (now every message is level 1).
 */

export type MessageType = "warning" | "error";

export interface MessageKind {
  id: string;
  name: string;
  service: string; // services.ts id, or "aquarium" - the aquarium as a whole
  types: MessageType[];
  codes: string[];
  rule?: string; // a safety rule's id (shown with it)
  // still raised during a maintenance period (fish safety, a flood)
  critical?: boolean;
  role?: string; // shown only with this device role
}

export const MESSAGE_KINDS: MessageKind[] = [
  // the safety rules (safety.ts)
  { id: "lowLevel", name: "Low water level", service: "aquarium", types: ["error", "warning"], codes: ["level_low", "stopped_low_level", "skipped_low_level", "dose_low_level", "low_level"], rule: "lowLevel" },
  { id: "overflow", name: "Overflow", service: "waterExchange", types: ["error"], codes: ["level_overflow", "dose_overflow"], rule: "overflow", critical: true },
  { id: "leak", name: "Water on the floor", service: "aquarium", types: ["error"], codes: ["leak_floor", "dose_leak"], rule: "leak", critical: true },
  { id: "noFlow", name: "No circulation flow", service: "filtration", types: ["error"], codes: ["no_flow", "dose_no_flow"], rule: "noFlow" },
  { id: "o2Emergency", name: "O2 critically low", service: "aeration", types: ["error"], codes: ["o2_emergency"], rule: "o2Emergency", critical: true },
  { id: "o2Low", name: "O2 low for CO2", service: "co2", types: ["error"], codes: ["o2_min"], rule: "o2Low", critical: true },
  { id: "phLow", name: "pH too low", service: "co2", types: ["error"], codes: ["ph_min"], rule: "phLow", critical: true },
  { id: "overheat", name: "Overheating", service: "heating", types: ["error"], codes: ["overheat"], rule: "overheat", critical: true },
  { id: "tempSensor", name: "Water temperature sensor failed", service: "heating", types: ["error"], codes: ["temp_sensor"], rule: "tempSensor" },
  // equipment
  { id: "flowSensor", name: "Flow meter failed", service: "filtration", types: ["error"], codes: ["flow_sensor"], role: "circulation-flow" },
  { id: "clogStep", name: "Clogging step (the water's path changed)", service: "filtration", types: ["warning"], codes: ["clog_step"], role: "circulation-flow" },
  { id: "flowControl", name: "Flow not reached / not calibrated", service: "filtration", types: ["warning"], codes: ["flow_unreachable", "flow_uncalibrated"], role: "circulation-flow" },
  { id: "heaterBlocked", name: "Heater held off", service: "heating", types: ["warning"], codes: ["heater_blocked", "heater_no_sensor"], role: "heater" },
  { id: "aerationFallback", name: "Aeration on its schedule (O2 unknown)", service: "aeration", types: ["warning"], codes: ["aeration_fallback"], role: "aeration" },
  { id: "waterValveLeak", name: "Fresh-water valve leaks", service: "waterExchange", types: ["error"], codes: ["valve_leak"], role: "fresh-water-valve" },
  { id: "waterDose", name: "Water change dose failed", service: "waterExchange", types: ["error", "warning"], codes: ["dose_no_meter", "dose_no_pressure", "dose_timeout", "dose_skipped"], role: "fresh-water-valve" },
  { id: "co2Sensors", name: "pH / cylinder pressure sensor failed", service: "co2", types: ["error"], codes: ["ph_sensor", "pressure_sensor"] },
  { id: "co2Valve", name: "CO2 valve leaks (bubbles while closed)", service: "co2", types: ["error"], codes: ["valve_leak"], role: "bubble-counter" },
  { id: "co2Limited", name: "CO2 dosing limited (no baseline, KH, light)", service: "co2", types: ["warning"], codes: ["no_baseline", "old_baseline", "kh_missing", "no_light", "ph_calibrating"] },
  { id: "co2Empty", name: "CO2 storage empty", service: "co2", types: ["error"], codes: ["storage_empty"] },
  { id: "dosingPump", name: "Fertilizer pump dry run / jammed", service: "nutrition", types: ["error"], codes: ["current_low_", "current_high_"] },
  { id: "dosingCheck", name: "Fertilizer daily check mismatch", service: "nutrition", types: ["warning", "error"], codes: ["check_warn_", "check_"] },
  { id: "dosingParent", name: "Fertilizer dosing waits / skipped (parent not running)", service: "nutrition", types: ["warning"], codes: ["waiting_parent", "skipped_parent", "stopped_parent"] },
  { id: "dosingSetup", name: "Fertilizer level / pump not calibrated", service: "nutrition", types: ["warning", "error"], codes: ["level_uncal_", "pump_uncal_", "uncalibrated_"] },
  { id: "conditionerMeter", name: "Conditioner by the liter: no fresh-water meter", service: "nutrition", types: ["warning"], codes: ["conditioner_no_meter_"], role: "fresh-water-counter" },
  { id: "uvLamp", name: "UV lamp near its end", service: "uv", types: ["warning"], codes: ["uv_lamp"], role: "uv" },
  // supplies
  { id: "bottleReserve", name: "Fertilizer bottle low", service: "nutrition", types: ["warning", "error"], codes: ["reserve_"] },
  { id: "cartridge", name: "Fresh-water cartridge used up", service: "waterExchange", types: ["warning", "error"], codes: ["cartridge_"], role: "fresh-water-valve" },
  // a sensor's reading older than its "stale after" (Settings -> Parameters)
  { id: "staleReading", name: "Sensor reading stale (treated as failed)", service: "aquarium", types: ["warning"], codes: ["stale_"] },
  // reminders and checks
  { id: "testsDue", name: "Manual water tests due", service: "aquarium", types: ["warning"], codes: ["tests_due"] },
  { id: "calibrationDue", name: "Probe calibration due", service: "aquarium", types: ["warning"], codes: ["calibration_due"] },
  { id: "probeMismatch", name: "Probe differs from a manual test", service: "aquarium", types: ["warning"], codes: ["probe_mismatch"] },
  { id: "roomSensor", name: "Room temperature sensor failed", service: "heating", types: ["warning"], codes: ["room_sensor"], role: "room-temperature" },
];

export const DEFAULT_LEVEL = 1;

/** A kind's levels from the control config's `signaling.levels` (missing - the default). */
export function kindLevels(levels: Record<string, any> | undefined, kind: MessageKind): Partial<Record<MessageType, number | null>> {
  const saved = levels?.[kind.id] ?? {};
  return Object.fromEntries(kind.types.map((t) => [t, saved[t] !== undefined ? saved[t] : DEFAULT_LEVEL]));
}

// --- levels of the processes' messages ------------------------------------

// Which services' kinds a process raises (its codes are matched only among
// them - two processes may use one code, e.g. "valve_leak").
const PROCESS_SERVICES: Record<string, string[]> = {
  "aquarium-control": ["aquarium", "filtration", "heating", "aeration", "waterExchange", "uv"],
  "aquarium-co2-control": ["aquarium", "co2"],
  "aquarium-nutrient-dosing": ["aquarium", "nutrition"],
  "aquarium-water-quality": ["aeration"],
};

/** The kind a process's message code belongs to (a code ending in "_" is a prefix). */
export function kindOfCode(processKind: string, code: string): MessageKind | null {
  const services = PROCESS_SERVICES[processKind] ?? [];
  return (
    MESSAGE_KINDS.find((k) => services.includes(k.service) && k.codes.some((c) => (c.endsWith("_") ? code.startsWith(c) : code === c))) ?? null
  );
}

/**
 * The messages with their level from Service -> Settings -> Messages
 * (`signaling.levels` of the control config): a known kind's level, null -
 * dropped (no message); an unknown code (a gauge zone - its own level -
 * or a one-off event) keeps its level.
 */
export function withLevels<T extends { code: string; level: number }>(
  processKind: string,
  type: MessageType,
  messages: T[],
  levels: Record<string, any> | undefined,
): T[] {
  const out: T[] = [];
  for (const m of messages) {
    const kind = m.code.startsWith("zone_") ? null : kindOfCode(processKind, m.code);
    if (!kind) {
      out.push(m);
      continue;
    }
    const level = kindLevels(levels, kind)[type] ?? kindLevels(levels, kind)[kind.types[0]];
    if (level != null) out.push({ ...m, level });
  }
  return out;
}

// --- quiet hours ----------------------------------------------------------

export interface QuietHours {
  enabled: boolean;
  on: string;
  off: string;
  errorsFromLevel: number;
}

const minuteOf = (hhmm: string) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Is it quiet now (`minuteOfDay` inside on..off, across midnight too)? */
export function inQuietHours(quiet: QuietHours | undefined, minuteOfDay: number): boolean {
  if (!quiet?.enabled) return false;
  const a = minuteOf(quiet.on);
  const b = quiet.off === "24:00" ? 1440 : minuteOf(quiet.off);
  return a <= b ? minuteOfDay >= a && minuteOfDay < b : minuteOfDay >= a || minuteOfDay < b;
}

/**
 * What a buzzer sounds for: the active levels of the message groups it
 * signals (core /message-groups/active-state), less what the quiet hours
 * silence - every warning, the errors below `errorsFromLevel`.
 */
export function audibleLevels(
  groups: { id: number; hasActiveError: boolean; hasActiveWarning: boolean; errorLevels?: number[]; warningLevels?: number[] }[],
  groupIds: number[],
  quiet: QuietHours | undefined,
  minuteOfDay: number,
): { error: number[]; warning: number[] } {
  const error = new Set<number>();
  const warning = new Set<number>();
  for (const id of groupIds) {
    const g = groups.find((x) => x.id === id);
    if (!g) continue;
    if (g.hasActiveError) (g.errorLevels?.length ? g.errorLevels : [1]).forEach((l) => error.add(l));
    if (g.hasActiveWarning) (g.warningLevels?.length ? g.warningLevels : [1]).forEach((l) => warning.add(l));
  }
  if (inQuietHours(quiet, minuteOfDay)) {
    return { error: [...error].filter((l) => l >= (quiet!.errorsFromLevel ?? 1)), warning: [] };
  }
  return { error: [...error], warning: [...warning] };
}

// --- maintenance (Service -> Control's Maintenance card) -------------------

/** Is a maintenance period running (control config `maintenance`)? */
export function inMaintenance(maintenance: { startedAt?: string | null; endsAt?: string | null } | undefined, now: number): boolean {
  const start = Date.parse(maintenance?.startedAt ?? "");
  const end = Date.parse(maintenance?.endsAt ?? "");
  return Number.isFinite(start) && Number.isFinite(end) && now >= start && now < end;
}

/**
 * During a maintenance period the expected messages (no flow, a pump or
 * heater held off, a value off its zone ...) are not raised - only the
 * critical kinds (`critical`: fish safety, a flood).
 */
export function duringMaintenance<T extends { code: string }>(processKind: string, messages: T[]): T[] {
  return messages.filter((m) => !m.code.startsWith("zone_") && Boolean(kindOfCode(processKind, m.code)?.critical));
}
