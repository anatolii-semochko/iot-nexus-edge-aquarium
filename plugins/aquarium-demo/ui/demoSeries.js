import { periodDomain } from '../../aquarium-dashboard/ui/gaugeModel'

// Static demo history for the gauges' graph mode (AGENTS_TO_DO.md
// 2026-10-06) - temporary, like the rest of the demo data: real history
// comes from the data logger later. Deterministic: the same gauge, value
// and period always draw the same curve, and every curve ends exactly at
// the gauge's current value.
//
// Each value key picks a shape that looks like its real behaviour:
// daily waves (temperature, O2, pH), a slow climb with resets (salinity
// between refills, bio-filter clogging between cleanings), a slow fall
// with resets (filter liters between cartridge changes, CO2 days between
// cylinder swaps), plain noise otherwise (pump power too).

const HOUR = 3600 * 1000
const POINTS = 240

const hash = (text) => {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967295
}

// Smooth deterministic noise in [-1, 1].
const noise = (hours, seed) =>
  Math.sin(hours * 0.11 + seed * 40) * 0.5 + Math.sin(hours * 0.29 + seed * 17) * 0.3 + Math.sin(hours * 0.71 + seed * 7) * 0.2

const mod = (a, n) => ((a % n) + n) % n

// Shape of a value over time, relative: f(h, seed, span, cur, limits, t)
// where h = hours from now (<= 0) and t = the moment itself (ms).
// Returned values are later shifted so the curve ends at the current value.
const hourOfDay = (t) => {
  const d = new Date(t)
  return d.getHours() + d.getMinutes() / 60
}
const SHAPES = {
  // daily wave peaking in the afternoon, amplitude as a share of the span
  wave: (amp, phaseH = 15) => (h, seed, span, cur, limits, t) =>
    amp * span * Math.cos(((hourOfDay(t) - phaseH) / 24) * 2 * Math.PI) + 0.008 * span * noise(h, seed),
  // climb at `rate` (span per day), reset every `periodD` days
  climb: (periodD) => (h, seed, span, cur, limits) => {
    const base = limits.min
    const rate = (span * 0.8) / (periodD * 24)
    const ageNow = Math.max(0, (cur - base) / rate)
    const age = mod(ageNow + h, periodD * 24)
    return base + rate * age - cur + 0.01 * span * noise(h, seed)
  },
  // fall from `full` at a rate emptying it in `periodD` days, refilled then
  fall: (periodD, full) => (h, seed, span, cur) => {
    const top = full ?? cur
    const rate = top / (periodD * 24)
    const ageNow = Math.max(0, (top - cur) / rate)
    const age = mod(ageNow + h, periodD * 24)
    return top - rate * age - cur
  },
  steps: () => (h, seed) => Math.round(1.6 * noise(h / 6, seed)),
  noise: (amp) => (h, seed, span) => amp * span * noise(h, seed),
}

const SHAPE_BY_KEY = {
  'temp:main': SHAPES.wave(0.04),
  'o2:main': SHAPES.wave(0.08),
  'ph:main': SHAPES.wave(0.04, 3),
  'ec:main': SHAPES.climb(3),
  'no3:main': SHAPES.climb(4),
  'nh4:main': SHAPES.noise(0.02),
  'clogging:main': SHAPES.climb(60),
  'co2Days:main': SHAPES.fall(120, 120),
  'supply:main': SHAPES.noise(0.05),
  'co2Days:bubbles': SHAPES.noise(0.04),
  'cartridge1:main': SHAPES.fall(90, 100),
  'cartridge2:main': SHAPES.fall(120, 100),
  'cartridge3:main': SHAPES.fall(180, 100),
  'flow:main': SHAPES.noise(0.03),
  'flow:power': SHAPES.noise(0.03),
  'co2Days:pressure': SHAPES.noise(0.01),
  // fertilizer bottles: emptied by dosing, refilled when low
  'bottle1:main': SHAPES.fall(70, 100),
  'bottle2:main': SHAPES.fall(40, 100),
  'bottle3:main': SHAPES.fall(55, 100),
  'bottle4:main': SHAPES.fall(30, 100),
  'bottle5:main': SHAPES.fall(80, 100),
}

// On/off activity schedules (1 = on) by value key: the heater in short
// bursts, the air compressor at night (no photosynthesis then), CO2 during
// the light period.
const ACTIVITY = {
  heating: (t, seed) => (noise(t / 3600000 * 3, seed) > 0.25 ? 1 : 0),
  aeration: (t) => (hourOfDay(t) >= 21 || hourOfDay(t) < 8 ? 1 : 0),
  supply: (t) => (hourOfDay(t) >= 9 && hourOfDay(t) < 20 ? 1 : 0),
  // UV sterilizer: short runs twice a day
  uv: (t) => ((hourOfDay(t) >= 10 && hourOfDay(t) < 11.5) || (hourOfDay(t) >= 22 && hourOfDay(t) < 23.5) ? 1 : 0),
  // dosing pumps: a few minutes once a day, each channel at its own hour
  dosing: (t, seed) => {
    const at = 8 + Math.floor(seed * 10)
    return hourOfDay(t) >= at && hourOfDay(t) < at + 0.15 ? 1 : 0
  },
}

// [{ t, v }] across the period, ending at the current value. `period` -
// a period id (gaugeModel.js PERIODS) or an explicit { start, end } (ms);
// an activity's schedule is ACTIVITY[value.activity ?? value.key].
export const demoSeries = (gaugeId, value, period, now) => {
  const [start, end] = typeof period === 'object' ? [period.start, period.end] : periodDomain(period, now)
  if (value.value == null) return []
  if (value.onoff) {
    const schedule = ACTIVITY[value.activity ?? value.key] ?? (() => value.value)
    const seed = hash(`${gaugeId}:${value.key}`)
    return Array.from({ length: POINTS * 2 + 1 }, (_, i) => {
      const t = start + ((end - start) * i) / (POINTS * 2)
      return { t, v: i === POINTS * 2 ? value.value : schedule(t, seed) }
    })
  }
  const { limits } = value
  const span = (limits?.max ?? 1) - (limits?.min ?? 0)
  const shape = SHAPE_BY_KEY[`${gaugeId}:${value.key}`] ?? SHAPES.noise(0.04)
  const seed = hash(`${gaugeId}:${value.key}`)
  const cur = value.value
  const lim = limits ?? { min: 0 }
  const endShape = shape(0, seed, span, cur, lim, end)
  const at = (t) => {
    let v = cur + shape((t - end) / HOUR, seed, span, cur, lim, t) - endShape
    if (limits?.min != null) v = Math.max(limits.min, v)
    if (limits?.max != null) v = Math.min(limits.max, v)
    return value.steps ? Math.round(v) : v
  }
  return Array.from({ length: POINTS + 1 }, (_, i) => {
    const t = start + ((end - start) * i) / POINTS
    return { t, v: i === POINTS ? cur : at(t) }
  })
}
