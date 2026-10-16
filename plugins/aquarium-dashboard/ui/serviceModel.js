import { roleMissing } from '../../aquarium/gauges.ts'
import { withCo2Defaults } from '../../aquarium/co2Config.ts'
import { internalFiltersOf, withControlDefaults } from '../../aquarium/controlConfig.ts'
import { withDosingDefaults } from '../../aquarium/dosingConfig.ts'
import {
  INTERNAL_FILTER_IDS,
  internalFilterRole,
  LIGHT_PARENT,
  lockedBy,
  RUN_SPAN_MIN,
  runsMinutes,
  scheduleGaps,
  servicesInCycles,
  windowsMinutes,
  withServiceDefaults,
} from '../../aquarium/services.ts'

// Service -> Control's view of the aquarium's services (AGENTS_TO_DO.md
// 2026-10-12): for each service - is it there, its live value and
// activity, its warnings / errors, what locks or holds it, its schedule
// as minutes of the day and the gaps against its parents' schedules. Pure
// - computed from useAquariumLive's result.

// [id, name, device icon, device roles (any = installed; none - the
// module itself), optional module]. The light first - in every list
// (AGENTS_TO_DO.md 2026-10-15: the project's most worked-out feature).
export const SERVICES = [
  ['light', 'Light', 'light', [], 'light'],
  ['filtration', 'Filtration', 'pump', ['circulation-pump'], null],
  ['heating', 'Heating', 'heater', ['heater'], null],
  ['aeration', 'Aeration', 'airPump', ['aeration'], null],
  ['waterExchange', 'Water exchange', 'tap', ['fresh-water-valve'], null],
  ['co2', 'CO2', 'cylinder', ['co2-valve'], 'co2'],
  ['nutrition', 'Plant Nutrition', 'dosingPump', [1, 2, 3, 4, 5].map((n) => `pump-${n}`), 'dosing'],
  ['uv', 'UV Sterilizing', 'uv', ['uv'], null],
]
  .map(([id, name, icon, roles, module]) => ({ id, name, icon, roles, module }))
  // the internal filters - the k-th internal filter row (Profile) on its relay (step 6.12)
  .concat(
    INTERNAL_FILTER_IDS.map((id, k) => ({
      id,
      name: `Internal filter ${k + 1}`,
      icon: 'filter',
      roles: [internalFilterRole(id)],
      module: null,
      internal: k,
    })),
  )

export const SERVICE_NAMES = Object.fromEntries(SERVICES.map((s) => [s.id, s.name]))

// Which active message belongs to which service: [service, process kind, code pattern].
const MESSAGE_OWNERS = [
  ['filtration', 'aquarium-control', /^(no_flow|flow_|zone_flow_|zone_clogging_)/],
  ['heating', 'aquarium-control', /^(temp_sensor|heater_|overheat|zone_temp_)/],
  ['aeration', 'aquarium-control', /^(aeration_|o2_emergency|zone_o2_)/],
  ['aeration', 'aquarium-water-quality', /^o2_/],
  ['waterExchange', 'aquarium-control', /^(dose_|valve_leak|level_overflow|zone_supply_)/],
  ['co2', 'aquarium-control', /^(zone_ph_|zone_co2Days_)/],
  ['co2', 'aquarium-co2-control', /^(?!not_attached)/],
  ['nutrition', 'aquarium-nutrient-dosing', /^(?!not_attached)/],
  ['uv', 'aquarium-control', /^uv_/],
  ['light', 'aquarium-light-control', /^(?!not_attached)/],
]

const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const round = (v, decimals) => Number(Number(v).toFixed(decimals))

/** The configs Control edits, merged over their defaults. */
export const configsOf = (live) => ({
  services: withServiceDefaults(live.control?.config?.services, live.light?.config),
  control: withControlDefaults(live.control?.config ?? {}),
  co2: withCo2Defaults(live.co2?.config ?? {}),
  dosing: withDosingDefaults(live.dosing?.config ?? {}),
})

/**
 * A service's schedule: `minutes` (bool per minute of the day, null =
 * not known - follows the light) and `rows` - each form row's own
 * minutes, for highlighting the rows a parent doesn't cover.
 */
export function scheduleOf(id, cfg, live) {
  const windows = (list) => ({ minutes: windowsMinutes(list), rows: list.map((w) => windowsMinutes([w])) })
  switch (id) {
    case 'filtration':
    case 'heating':
      return windows(cfg.services[id].schedule ?? [])
    case 'aeration':
      return windows(cfg.control.aeration.windows)
    case 'waterExchange':
      return {
        minutes: runsMinutes(cfg.control.waterChange.times, RUN_SPAN_MIN),
        rows: cfg.control.waterChange.times.map((t) => runsMinutes([t], RUN_SPAN_MIN)),
      }
    case 'co2': {
      if (live.light) {
        // the window follows the light: known from the process's metrics
        const w = live.co2?.metrics?.window
        return { minutes: w?.fromLight ? windowsMinutes([{ on: w.on, off: w.off }]) : null, rows: [] }
      }
      return windows(cfg.co2.window.schedule)
    }
    case 'nutrition': {
      const auto = live.light && cfg.dosing.timing.mode === 'beforeLight'
      return auto ? { minutes: null, rows: [] } : { minutes: runsMinutes([cfg.dosing.timing.time], RUN_SPAN_MIN), rows: [] }
    }
    case 'uv':
      return windows(cfg.control.uv.windows)
    default:
      // an internal filter - its services schedule
      return id.startsWith('internalFilter') ? windows(cfg.services[id]?.schedule ?? []) : { minutes: null, rows: [] }
  }
}

/**
 * The gaps of a service's schedule against its parents': [{parent, on,
 * off}] - when it is scheduled but a parent isn't (the parent's planned
 * standstill). A parent on AUTO is checked by its fallback schedule; the
 * light's period isn't known here - not checked. `rowConflicts` - {row
 * index: reason} for the schedule form.
 */
/**
 * A service's device is on the aquarium (switched off counts - its settings
 * still apply): a parent that isn't holds nothing (AGENTS_TO_DO.md
 * 2026-10-16 - a tank without filtration has heating waiting for its flow).
 */
export function serviceInstalled(id, live) {
  if (id === LIGHT_PARENT) return Boolean(live.light)
  const s = SERVICES.find((x) => x.id === id)
  if (!s || (s.module && !live.snap?.[s.module])) return false
  if (s.internal !== undefined) return s.internal < internalFiltersOf(withControlDefaults(live.control?.config ?? {}).filters).length
  const disabled = new Set(live.snap?.disabledRoles ?? [])
  return s.roles.length === 0 || s.roles.some((r) => !roleMissing(live.snap, r) || disabled.has(r))
}

export function scheduleConflicts(id, schedule, cfg, live) {
  const gaps = []
  const rowConflicts = {}
  if (!schedule.minutes) return { gaps, rowConflicts }
  for (const parent of cfg.services[id].parents) {
    if (parent === LIGHT_PARENT || !cfg.services[parent]?.enabled || !serviceInstalled(parent, live)) continue
    const theirs = scheduleOf(parent, cfg, live).minutes
    if (!theirs) continue
    scheduleGaps(schedule.minutes, theirs).forEach((g) => gaps.push({ parent, ...g }))
    schedule.rows.forEach((row, i) => {
      const rowGaps = scheduleGaps(row, theirs)
      if (rowGaps.length > 0) {
        const text = `${SERVICE_NAMES[parent]} doesn't run ${rowGaps.map((g) => `${g.on}-${g.off}`).join(', ')}`
        rowConflicts[i] = rowConflicts[i] ? `${rowConflicts[i]}; ${text}` : text
      }
    })
  }
  return { gaps, rowConflicts }
}

// Whether a service's (or the light's) device works right now.
function working(id, live) {
  const c = live.control?.metrics ?? {}
  switch (id) {
    case 'filtration':
      // below the safety threshold the filtration stands (Service -> System)
      return (c.flowLph ?? 0) >= withControlDefaults(live.control?.config ?? {}).safety.noFlowLph
    case 'heating':
      return Boolean(c.heaterOn)
    case 'aeration':
      return Boolean(c.aerationOn)
    case 'waterExchange':
      return Boolean(c.dose)
    case 'co2':
      return Boolean(live.co2?.metrics?.valveOpen)
    case 'nutrition':
      return Boolean(live.dosing?.metrics?.running)
    case 'uv':
      return Boolean(c.uvOn)
    case LIGHT_PARENT:
      return Number(live.snap.light?.totalPowerW) > 0
    default:
      // an internal filter: its relay as the control process drove it
      return Boolean((live.control?.metrics?.internalFilters ?? []).find((f) => f.id === id)?.on)
  }
}

// Why a parent's device isn't working - the card's "forced idle" line.
const IDLE_REASON = {
  filtration: 'Filtration has no flow',
  [LIGHT_PARENT]: 'The light is off',
}

// A service's live value for its status badge (null = shows OK / Warning / Error).
function valueOf(id, live) {
  const c = live.control?.metrics ?? {}
  switch (id) {
    case 'filtration':
      return typeof c.flowLph === 'number' ? `${Math.round(c.flowLph)} l/h` : null
    case 'heating':
      return typeof c.waterTemp === 'number' ? `${round(c.waterTemp, 1)} °C` : null
    case 'aeration':
      return typeof live.snap.waterQuality?.o2 === 'number' ? `O2 ${Math.round(live.snap.waterQuality.o2)} %` : null
    case 'waterExchange': {
      const t = c.waterChangeToday
      return t ? `${round(t.doneL, 1)} / ${round(t.planL, 1)} L` : null
    }
    case 'co2':
      return typeof live.co2?.metrics?.ph === 'number' ? `pH ${round(live.co2.metrics.ph, 2)}` : null
    case 'nutrition': {
      const m = live.dosing?.metrics
      if (!m?.channels) return null
      const due = m.channels.map((ch, i) => (ch.enabled && ch.dailyMl > 0 ? i : null)).filter((i) => i !== null)
      const today = (m.daily ?? []).find((d) => d.date === localDate())
      const done = due.filter((i) => (today?.ml?.[i] ?? 0) > 0).length
      return `${done}/${due.length} doses`
    }
    case LIGHT_PARENT:
      return typeof live.snap.light?.totalPowerW === 'number' ? `${Math.round(live.snap.light.totalPowerW)} W` : null
    default:
      return null
  }
}

/** Everything a Control card shows, per service present in this aquarium. */
export function servicesView(live) {
  const cfg = configsOf(live)
  const snap = live.snap
  const disabledRoles = new Set(snap.disabledRoles ?? [])
  const cycles = servicesInCycles(cfg.services)
  const byKind = Object.fromEntries((live.processes ?? []).map((p) => [p.kind, p]))
  // the internal filter rows (Profile) - a service only with its row
  const internal = internalFiltersOf(cfg.control.filters)
  return SERVICES.filter((s) => (!s.module || snap[s.module]) && (s.internal === undefined || s.internal < internal.length)).map((s) => {
    const svc = cfg.services[s.id]
    const roles = s.roles.filter((r) => !roleMissing(snap, r) || disabledRoles.has(r))
    const installed = s.roles.length === 0 || roles.length > 0
    const deviceOff = roles.length > 0 && roles.every((r) => disabledRoles.has(r))
    const messages = MESSAGE_OWNERS.filter(([owner]) => owner === s.id).flatMap(([, kind, pattern]) =>
      (byKind[kind]?.messages ?? []).filter((m) => (m.type === 'error' || m.type === 'warning') && pattern.test(m.code ?? '')),
    )
    const schedule = scheduleOf(s.id, cfg, live)
    const { gaps } = scheduleConflicts(s.id, schedule, cfg, live)
    const lock = lockedBy(cfg.services, s.id)
    const holding =
      svc.enabled && !lock
        ? svc.parents.filter((p) => (p === LIGHT_PARENT ? live.light : cfg.services[p]) && serviceInstalled(p, live) && !working(p, live))
        : []
    return {
      ...s,
      name: s.internal !== undefined ? internal[s.internal].name || s.name : s.name,
      config: svc,
      installed,
      deviceOff,
      running: installed && working(s.id, live),
      value: valueOf(s.id, live),
      errors: messages.filter((m) => m.type === 'error'),
      warnings: messages.filter((m) => m.type === 'warning'),
      inCycle: cycles.has(s.id),
      lockedBy: lock,
      idleBecause: holding.map((p) => IDLE_REASON[p] ?? `${SERVICE_NAMES[p]} is not running`),
      // what the control process decided (services.ts gateOf) - e.g. outside its schedule
      gate: live.control?.metrics?.gates?.[s.id] ?? null,
      gaps,
    }
  })
}
