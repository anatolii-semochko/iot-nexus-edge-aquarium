import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-demo')
// Demo scenario for the aquarium info panel (AGENTS_TO_DO.md 2026-10-04,
// 60 s since 2026-10-06) - a loop showing every element state, how the
// controls react and the gauges' display modes, for a short portfolio
// video. Pure data: `buildDemoFrames(base)` precomputes one elements array
// per FRAME_DT (deterministic, nothing is simulated while it plays);
// `AquariumDashboard` plays it on request.
//
// Stages:
//  1. 0-8 s: nothing connected (all "not added"); the devices appear one
//     after another in order of importance, inactive.
//  2. 8-50 s: simulation with control loops - temperature/heater, light
//     0..100 %, O2/compressor, CO2/CO2 supply, UV on/off, dosing pumps
//     emptying the bottles unevenly (two run out -> error), filter service
//     days down to 0, flow and clogging swinging between green and red.
//     Added beyond the user's list: salinity rising (evaporation) opens the
//     fresh-water tap in its yellow zone and the refill dilutes it back
//     (the water filter runs while the tap does); pH moves against the CO2
//     level; circulation pump and bio-filter run; rain with lightning
//     flashes every 2.5 s. Meanwhile the gauges switch views as if
//     clicked one after another (VIEW_STEPS): digital where offered at
//     20 s, graph at 28 s (the temperature graph's period chip clicked
//     through 1w / 1m / 1y), back to analog at 38 s. The view rides on the
//     frame (`view: { mode, period }`), so the saved per-gauge views are
//     not touched.
//  3. 50-60 s: every device goes to error, one after another.
// Then the loop repeats.

export const DEMO_DURATION = 60 // s
export const FRAME_DT = 0.05 // s
const APPEAR_END = 8
const ERROR_START = 50
// Run speed of the time-based swings (light, UV, flow, clogging, dosing)
// relative to the original 10-second simulation.
const SLOW = (ERROR_START - APPEAR_END) / 10

// Gauge view steps: from `at` seconds each gauge (in GAUGE_ORDER, STAGGER
// apart) switches to `mode` if it offers it; `periods` - period chip
// clicks on one gauge's graph.
const GAUGE_ORDER = ['temp', 'no3', 'nh4', 'ec', 'o2', 'ph', 'flow', 'clogging', 'co2Days', 'supply']
const STAGGER = 0.35
const VIEW_STEPS = [
  { at: 20, mode: 'digital' },
  { at: 28, mode: 'graph' },
  { at: 38, mode: 'analog' },
]
const PERIOD_CLICKS = { gauge: 'temp', clicks: [{ at: 31.5, period: '1w' }, { at: 33, period: '1m' }, { at: 34.5, period: '1y' }] }

const PUMPS = ['pump1', 'pump2', 'pump3', 'pump4', 'pump5']
const BOTTLES = ['bottle1', 'bottle2', 'bottle3', 'bottle4', 'bottle5']
const CARTRIDGES = ['cartridge1', 'cartridge2', 'cartridge3']

// Stage 1 order of appearance (groups appear together).
const APPEAR_ORDER = [
  ['lamp'],
  ['pump', 'flow'],
  ['strainer', 'clogging', 'internalFilter1', 'internalFilter2'],
  ['temp', 'heater'],
  ['airPump'],
  ['o2', 'ph'],
  ['co2', 'co2Days'],
  ['tap', 'filter', 'supply', ...CARTRIDGES],
  ['ec', 'no3', 'nh4'],
  [...PUMPS, ...BOTTLES],
  ['uv'],
  ['weather:cloud'],
  ['weather:rain'],
  ['weather:thunder'],
]

// The "CO2" gauge shows the dissolved CO2 level in the demo (the regular
// demo data has CO2 days-left there, which has no upper warning zone and
// does not grow while CO2 is supplied).
const CO2_LEVEL = {
  label: 'CO2',
  title: tr('Level'),
  unit: 'mg/l',
  decimals: 0,
  limits: { min: 0, max: 50, errLow: 10, warnLow: 15, warnHigh: 30, errHigh: 40 },
}

// Control-loop thresholds (by the gauges' limits: on in the red zone, off
// in the right-hand yellow zone).
const LOOPS = {
  temp: { start: 26.4, down: 1.8, up: 2.6, on: 21.8, off: 28.6 },
  o2: { start: 84, down: 14, up: 22, on: 59, off: 108 },
  co2: { start: 25, down: 8, up: 12, on: 9.5, off: 33 },
  // salinity: rises without refill, drops while fresh water flows in; the
  // tap opens in the yellow zone (> warnHigh 4) and closes back in green
  ec: { start: 420, down: 55, up: 30, on: 510, off: 400 },
}
// Fertilizer dosing: per channel, % per second while its pump runs and the
// pump's pulse phase; P and Fe run out before the error stage.
// Rates as tuned for the original 10-second run, spread over the longer
// one by SLOW.
const DOSING = [
  { rate: 14, phase: 0.0 },
  { rate: 36, phase: 0.4 },
  { rate: 18, phase: 0.8 },
  { rate: 42, phase: 1.2 },
  { rate: 12, phase: 1.6 },
].map((d) => ({ ...d, rate: d.rate / SLOW }))

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// The view of gauge `id` at time t (null before the first step and after
// returning to analog - the gauge's own saved view then applies).
const viewAt = (e, t) => {
  const order = GAUGE_ORDER.indexOf(e.id)
  if (order < 0) return null
  const offered = (mode) => mode === 'analog' || e.modes?.[mode]?.length
  let mode = null
  for (const step of VIEW_STEPS) {
    if (t >= step.at + order * STAGGER && offered(step.mode)) mode = step.mode
  }
  if (!mode) return null
  let period = e.graphPeriod ?? '2d'
  if (e.id === PERIOD_CLICKS.gauge) {
    for (const click of PERIOD_CLICKS.clicks) if (t >= click.at) period = click.period
  }
  return { mode, period }
}

export const buildDemoFrames = (base) => {
  const ids = base.map((e) => e.id)
  const frames = []
  const sim = {
    temp: LOOPS.temp.start,
    heater: false,
    o2: LOOPS.o2.start,
    air: false,
    co2: LOOPS.co2.start,
    co2On: false,
    ec: LOOPS.ec.start,
    tap: false,
    levels: BOTTLES.map(() => 100),
  }
  // order in which devices fail during stage 3
  const failOrder = ids
  const count = Math.round(DEMO_DURATION / FRAME_DT)

  for (let f = 0; f < count; f++) {
    const t = f * FRAME_DT
    const tau = Math.max(0, t - APPEAR_END)
    const running = t >= APPEAR_END

    // --- control loops (only once the simulation runs) ---
    if (running) {
      const step = (key, loop, onKey) => {
        sim[key] += (sim[onKey] ? loop.up : -loop.down) * FRAME_DT
        if (!sim[onKey] && sim[key] <= loop.on) sim[onKey] = true
        if (sim[onKey] && sim[key] >= loop.off) sim[onKey] = false
      }
      step('temp', LOOPS.temp, 'heater')
      step('o2', LOOPS.o2, 'air')
      step('co2', LOOPS.co2, 'co2On')
      // salinity runs the other way round: the tap opens when it is HIGH
      sim.ec += (sim.tap ? -LOOPS.ec.down : LOOPS.ec.up) * FRAME_DT
      if (!sim.tap && sim.ec >= LOOPS.ec.on) sim.tap = true
      if (sim.tap && sim.ec <= LOOPS.ec.off) sim.tap = false
    }
    const pumpOn = DOSING.map((d, i) => running && sim.levels[i] > 0 && ((tau + d.phase) % 2) < 0.6)
    pumpOn.forEach((on, i) => {
      if (on) sim.levels[i] = Math.max(0, sim.levels[i] - DOSING[i].rate * FRAME_DT)
    })

    // --- element states ---
    const appeared = new Set()
    APPEAR_ORDER.forEach((group, gi) => {
      if (t >= (gi * APPEAR_END) / APPEAR_ORDER.length) group.forEach((id) => appeared.add(id))
    })
    const failed = (id) => {
      if (t < ERROR_START) return false
      const idx = failOrder.indexOf(id)
      return t >= ERROR_START + (idx * (DEMO_DURATION - ERROR_START - 0.5)) / failOrder.length
    }
    const stateOf = (id, activeNow) => {
      if (failed(id)) return 'error'
      if (!appeared.has(id)) return 'absent'
      if (!running) return 'inactive'
      return activeNow ? 'active' : 'inactive'
    }

    const frame = base.map((e) => {
      const id = e.id
      switch (id) {
        case 'temp':
          return { ...e, value: sim.temp, state: stateOf(id, true) }
        case 'heater':
          return { ...e, state: stateOf(id, sim.heater) }
        case 'o2':
          return { ...e, value: sim.o2, state: stateOf(id, true) }
        case 'airPump':
          return { ...e, state: stateOf(id, sim.air) }
        case 'co2Days':
          return { ...e, ...CO2_LEVEL, value: sim.co2, state: stateOf(id, true) }
        case 'co2':
          return { ...e, state: stateOf(id, sim.co2On) }
        case 'ph':
          // CO2 acidifies: pH moves against the CO2 level
          return { ...e, value: clamp(7.3 - (sim.co2 - 25) * 0.03, 5, 9), state: stateOf(id, true) }
        case 'lamp':
          return { ...e, value: running ? e.limits.max * (0.5 - 0.5 * Math.cos((2 * Math.PI * tau) / (4 * SLOW))) : 0, state: stateOf(id, true) }
        case 'uv':
          return { ...e, state: stateOf(id, Math.floor(tau / (2 * SLOW)) % 2 === 0) }
        case 'internalFilter1':
        case 'internalFilter2':
        case 'internalFilter3':
        case 'internalFilter4':
          // an internal filter the demo has not got stays out of the scene
          // (never even failing in); the second one runs half the time
          if (e.state === 'absent') return e
          return { ...e, state: stateOf(id, id === 'internalFilter1' || Math.floor(tau / (3 * SLOW)) % 2 === 0) }
        case 'flow':
          return { ...e, value: clamp(900 + 650 * Math.sin((2 * Math.PI * tau) / (3.3 * SLOW)), 0, 1500), state: stateOf(id, true) }
        case 'clogging':
          return { ...e, value: clamp(45 + 45 * Math.sin((2 * Math.PI * tau) / (2.7 * SLOW) + 1), 0, 100), state: stateOf(id, true) }
        case 'ec':
          return { ...e, value: sim.ec, state: stateOf(id, true) }
        case 'tap':
          return { ...e, state: stateOf(id, sim.tap) }
        case 'filter':
          return { ...e, state: stateOf(id, sim.tap) }
        case 'weather': {
          const cloud = appeared.has('weather:cloud')
          const rain = appeared.has('weather:rain')
          const state = failed(id) ? 'error' : !cloud ? 'absent' : rain ? 'active' : 'inactive'
          const thunder = appeared.has('weather:thunder') && !failed(id) && (!running || tau % 2.5 < 0.4)
          return { ...e, state, thunder }
        }
        default: {
          const pi = PUMPS.indexOf(id)
          if (pi >= 0) return { ...e, state: stateOf(id, pumpOn[pi]) }
          // cartridges wear down at their own pace while the demo runs
          const ci = CARTRIDGES.indexOf(id)
          if (ci >= 0) {
            const share = running ? Math.max(0, 1 - tau / ((ERROR_START - APPEAR_END) * (1 + ci * 0.6))) : 1
            return { ...e, value: e.value * share, leftL: Math.round(e.leftL * share), daysLeft: Math.round(e.daysLeft * share), state: stateOf(id, true) }
          }
          const bi = BOTTLES.indexOf(id)
          if (bi >= 0) {
            const level = running ? sim.levels[bi] : 100
            const empty = running && level <= 0
            return {
              ...e,
              value: level,
              daysLeft: Math.round(level * 0.8),
              state: empty && appeared.has(id) ? 'error' : stateOf(id, true),
            }
          }
          return { ...e, state: stateOf(id, true) }
        }
      }
    })
    frames.push(
      frame.map((e) => {
        const view = viewAt(e, t)
        return view ? { ...e, view } : e
      }),
    )
  }
  return frames
}
