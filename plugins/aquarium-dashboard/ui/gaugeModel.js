import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Display modes of the info panel's round gauges (AGENTS_TO_DO.md
// 2026-10-06): analog (as before, now up to three values on nested
// bands), digital (rows of short title / value / unit) and graph (up to
// three stacked curves over light zone bands). A click on a gauge with
// more than one mode cycles them; the choice and the graph period are
// kept per gauge in a cookie.
//
// A gauge element carries its main value in `value` / `limits` / `unit` /
// `decimals` (so the demo scenario and the table edit it as before) and
// any further values in `extra: [{ key, title, unit, decimals, value,
// limits, steps }]`. `modes: { analog: [keys], digital: [keys], graph:
// [keys] }` lists which values each mode shows (`main` = the main value;
// a missing mode is not offered); `graphPeriod` is the graph's default
// period. Configuration (Service -> Settings): `target` - the wanted value,
// `wem: { warning, error }` - WEM message level raised when the value
// leaves the green / the yellow zone (null = no message); on the element
// itself for the main value, on the extra value for the others.

export const MODE_ORDER = ['analog', 'digital', 'graph']

// Needle / curve color per value position: black, blue, brown - equally
// contrasting on the white face.
export const SERIES_COLORS = ['#2b2f36', '#1f5fbf', '#8a4b1c']

// Graph periods, in the order the period chip cycles them.
export const PERIODS = [
  { id: '1d', label: '1d', title: t('Today') },
  { id: '2d', label: '2d', title: t('Yesterday and today') },
  { id: '1w', label: '1w', title: t('Week') },
  { id: '1m', label: '1m', title: t('Month') },
  { id: '3m', label: '3m', title: t('Three months') },
  { id: '1y', label: '1y', title: t('Year') },
]
const HOUR = 3600 * 1000
const DAY = 24 * HOUR

// [start, end] of a period's time axis, ms. "Today" and "yesterday and
// today" start at a midnight, so the axis grows through the day (the
// two-day view starts with yesterday on the full width and ends with it
// on the left half); the others are rolling windows ending now.
export const periodDomain = (periodId, now) => {
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  const m = midnight.getTime()
  switch (periodId) {
    case '1d':
      return [m, Math.max(now, m + HOUR)]
    case '2d':
      return [m - DAY, now]
    case '1w':
      return [now - 7 * DAY, now]
    case '1m':
      return [now - 30 * DAY, now]
    case '3m':
      return [now - 91 * DAY, now]
    default:
      return [now - 365 * DAY, now]
  }
}

export const nextPeriod = (periodId) => {
  const i = PERIODS.findIndex((p) => p.id === periodId)
  return PERIODS[(i + 1) % PERIODS.length].id
}

// Every value of a gauge element, main first.
export const gaugeValues = (e) => [
  {
    key: 'main',
    title: e.title ?? e.label,
    unit: e.unit,
    decimals: e.decimals,
    value: e.value,
    limits: e.limits,
    steps: e.steps,
    target: e.target,
    hysteresis: e.hysteresis,
    wem: e.wem,
    staleMin: e.staleMin,
    offTarget: e.offTarget,
    updatedBy: e.updatedBy,
    updatedAt: e.updatedAt,
    scaleFixed: e.scaleFixed,
  },
  ...(e.extra ?? []),
]

// Modes this gauge offers, in cycling order (analog always).
export const gaugeModes = (e) => MODE_ORDER.filter((m) => m === 'analog' || e.modes?.[m]?.length)

// Values shown in `mode` (analog defaults to the main value alone). A
// value with `shownWhen: '<key>'` appears on the live faces (analog,
// digital) only while that on/off value is on - e.g. CO2 bubbles only
// while CO2 is supplied (2026-10-10); the graph always keeps it.
export const valuesForMode = (e, mode) => {
  const all = gaugeValues(e)
  const keys = e.modes?.[mode] ?? ['main']
  const shown = (v) => mode === 'graph' || !v.shownWhen || all.find((x) => x.key === v.shownWhen)?.value === 1
  return keys.map((k) => all.find((v) => v.key === k)).filter((v) => v && shown(v))
}

export const hasReading = (v) => v.value != null && !Number.isNaN(v.value)

// Fills each `device` value (an on/off activity) from that device
// element's state: on while active, off otherwise, no reading when the
// device is not added. `byId` - all panel elements by id.
export const withDeviceValues = (e, byId) =>
  e.extra?.some((x) => x.device)
    ? {
        ...e,
        extra: e.extra.map((x) => {
          if (!x.device) return x
          const state = byId[x.device]?.state ?? 'absent'
          return { ...x, value: state === 'absent' ? null : state === 'active' ? 1 : 0 }
        }),
      }
    : e

// Worst zone among the given values (red > yellow > green); on/off
// activities have no zones.
export const worstZone = (values) => {
  const zones = values.filter((v) => hasReading(v) && !v.onoff).map((v) => zoneAt(v.value, v.limits))
  return zones.includes('red') ? 'red' : zones.includes('yellow') ? 'yellow' : 'green'
}

export const formatValue = (v) => {
  if (!hasReading(v)) return '—'
  if (v.onoff) return v.value ? t('On') : t('Off')
  return v.value.toFixed(v.decimals ?? 1)
}
