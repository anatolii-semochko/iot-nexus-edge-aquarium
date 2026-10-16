/* eslint-disable @typescript-eslint/no-explicit-any -- the processes' metrics / configs are loose JSON */
import { GAUGE_DEFS, gaugeSettings, roleMissing, valueInstalled, type AquariumSnapshot, type GaugeDef } from './gauges.ts'
import { withDosingDefaults } from './dosingConfig.ts'
import { bottleCapacityMl } from './model.ts'

// The info panel's elements from the aquarium's live state
// (AGENTS_TO_DO.md 2026-10-09) - the same shape as the dashboard's
// demoElements.js, so the scene, the tabs and the demo all draw the same
// way. Values come from the modules' process metrics through the shared
// gauge definitions (gauges.ts); a module that isn't attached to this
// aquarium leaves its elements "absent" - drawn as placeholders, nothing
// re-laid out (T1). Shared (2026-10-16): the dashboard draws them, the
// base process derives its maintenance list from them (maintenance.ts).

// Cap colors of the fertilizer channels (by position).
export const CHANNEL_COLORS = ['#2f7fe6', '#f39c12', '#8e44ad', '#a0522d', '#16a085']

const onState = (installed: boolean, on: unknown) => (!installed ? 'absent' : on ? 'active' : 'inactive')

/** One gauge element (scene or not) - its values with their settings. */
export const gaugeElement = (g: GaugeDef, snap: AquariumSnapshot, gaugeConfig: any): any => {
  const installed = (v: any) => valueInstalled(snap, v)
  const toValue = (v: any) => {
    const set = gaugeSettings(gaugeConfig, g, v, snap)
    const raw = installed(v) ? v.read(snap) : null
    return {
      key: v.key,
      title: v.title,
      unit: v.unit,
      decimals: v.decimals,
      value: typeof raw === 'number' && Number.isFinite(raw) ? raw : null,
      limits: v.onoff ? { min: 0, max: 1 } : set.limits,
      target: set.target,
      hysteresis: set.hysteresis,
      wem: set.wem,
      staleMin: set.staleMin,
      offTarget: set.offTarget,
      steps: v.steps,
      onoff: v.onoff,
      device: v.device,
      shownWhen: v.shownWhen,
      // the value's devices are there (Service -> Settings lists only these)
      installed: installed(v),
      // the scale comes from the equipment (Service -> Profile), not a setting
      scaleFixed: Boolean(v.scale),
      // who last changed these settings (user id) and when - Service -> Settings
      updatedBy: gaugeConfig?.[`${g.id}.${v.key}`]?.updatedBy ?? null,
      updatedAt: gaugeConfig?.[`${g.id}.${v.key}`]?.updatedAt ?? null,
    }
  }
  const [main, ...extra] = g.values
  const m = toValue(main)
  return {
    id: g.id,
    kind: 'gauge',
    name: g.name,
    label: g.label,
    title: g.title,
    unit: m.unit,
    decimals: m.decimals,
    state: installed(main) ? 'active' : 'absent',
    value: m.value,
    limits: m.limits,
    target: m.target,
    hysteresis: m.hysteresis,
    wem: m.wem,
    staleMin: m.staleMin,
    offTarget: m.offTarget,
    updatedBy: m.updatedBy,
    updatedAt: m.updatedAt,
    scaleFixed: m.scaleFixed,
    // on/off activities are filled from their device element (withDeviceValues)
    extra: extra.map(toValue).map((x) => (x.device ? { ...x, value: null } : x)),
    modes: g.modes,
    graphPeriod: g.graphPeriod,
    scene: g.scene,
  }
}

/**
 * `snap` - gauges.ts AquariumSnapshot; `gaugeConfig` - the base process's
 * config `gauges`; `light` / `dosing` - those processes (config) or null.
 */
export const liveElements = (snap: AquariumSnapshot, gaugeConfig: any, { light, dosing, weather }: { light?: any; dosing?: any; weather?: any }): any[] => {
  const c: any = snap.control
  const has = { control: Boolean(c), co2: Boolean(snap.co2), dosing: Boolean(snap.dosing), light: Boolean(snap.light) }
  const gauges = GAUGE_DEFS.map((g) => gaugeElement(g, snap, gaugeConfig))

  const lightChannels = light?.config?.mainChannels ?? []
  const lamp = {
    id: 'lamp',
    kind: 'lamp',
    name: 'Main Light',
    unit: 'W',
    state: has.light ? 'active' : 'absent',
    value: has.light ? Number((snap.light as any).totalPowerW) || 0 : null,
    whDay: light?.config?.whDay ?? null,
    limits: { max: lightChannels.reduce((sum: number, ch: any) => sum + (ch.enabled === false ? 0 : Number(ch.maxPowerWatts) || 0), 0) || 100 },
  }

  const clog = c?.clogPercent
  // the bio-filter is red past the Clogging gauge's red limit
  const clogLimit = gauges.find((g) => g.id === 'clogging')?.limits?.errHigh
  // a device switched off (Service -> Devices) or not on the aquarium's
  // nodes is drawn as not installed
  const off = (role: string) => roleMissing(snap, role)
  const devices = [
    { id: 'tap', name: 'Fresh water refill', state: onState(has.control && !off('fresh-water-valve'), Boolean(c?.dose)) },
    {
      id: 'filter',
      name: 'Water filter',
      state: has.control ? ((c.cartridges ?? []).some((x: any) => x.leftL !== null && x.leftL <= 0) ? 'error' : 'active') : 'absent',
    },
    { id: 'heater', name: 'Heater', state: onState(has.control && !off('heater'), c?.heaterOn) },
    {
      id: 'pump',
      name: 'Circulation pump',
      state: has.control && !off('circulation-pump') ? (c.flowLph === null ? 'error' : c.flowLph > 0 ? 'active' : 'inactive') : 'absent',
    },
    {
      id: 'strainer',
      name: 'Bio-filter',
      // only with an external filter on the loop (Service -> Profile -> Filters, a pump)
      state:
        has.control && snap.loopFilter !== false
          ? typeof clog === 'number' && clogLimit != null && clog >= clogLimit
            ? 'error'
            : 'active'
          : 'absent',
    },
    { id: 'airPump', name: 'Air pump (O2)', state: onState(has.control && !off('aeration'), c?.aerationOn) },
    { id: 'co2', name: 'CO2 supply', state: onState(has.co2 && !off('co2-valve'), (snap.co2 as any)?.valveOpen) },
    { id: 'uv', name: 'UV sterilizer', state: onState(has.control && !off('uv'), c?.uvOn) },
    // internal filters: those with a filter row and a relay (control.ts
    // `internalFilters`); the others absent - the scene leaves them out
    ...[1, 2, 3, 4].map((n) => {
      const f = (c?.internalFilters ?? []).find((x: any) => x.id === `internalFilter${n}`)
      return { id: `internalFilter${n}`, name: f?.name ?? `Internal filter ${n}`, state: onState(has.control && Boolean(f), f?.on) }
    }),
  ].map((d) => ({ ...d, kind: 'device' }))

  const channels: any[] = (snap.dosing as any)?.channels ?? []
  // the bottles' zones - the dosing process's own reserve thresholds
  const reserve = withDosingDefaults(dosing?.config ?? {}).reserve
  const fertilizer = [1, 2, 3, 4, 5].flatMap((n, i) => {
    const ch = channels[i]
    const enabled = has.dosing && ch?.enabled !== false
    const pumpOn = enabled && !off(`pump-${n}`)
    const bottleOn = enabled && !off(`bottle-${n}-level`)
    const name = ch?.name ?? dosing?.config?.channels?.[i]?.name ?? `Ch ${n}`
    return [
      {
        id: `pump${n}`,
        kind: 'device',
        name: `Dosing pump ${n} (${name})`,
        state: !pumpOn ? 'absent' : (snap.dosing as any).running?.channel === i ? 'active' : 'inactive',
      },
      {
        id: `bottle${n}`,
        kind: 'bottle',
        name: `Fertilizer bottle ${n}`,
        unit: '%',
        state: !bottleOn ? 'absent' : ch?.percent === null || ch?.percent === undefined ? 'inactive' : 'active',
        value: bottleOn ? (ch?.percent ?? null) : null,
        fertilizer: name,
        volumeL: bottleCapacityMl(snap.equipment, i) / 1000,
        capColor: CHANNEL_COLORS[i],
        daysLeft: bottleOn ? (ch?.daysLeft ?? null) : null,
        limits: { min: 0, max: 100, errLow: reserve.errorPercent, warnLow: reserve.warnPercent, warnHigh: null, errHigh: null },
      },
    ]
  })

  // Fresh-water filter cartridges (AQUARIUM V3.png, 2026-10-10) - like
  // the bottles: share left, zone, liters and days left.
  const cartridges = [1, 2, 3].map((n, i) => {
    const x = c?.cartridges?.[i]
    return {
      id: `cartridge${n}`,
      kind: 'cartridge',
      name: x?.name || `Cartridge ${n}`,
      unit: '%',
      state: !has.control || !x ? 'absent' : x.percent === null ? 'inactive' : x.zone === 'error' ? 'error' : 'active',
      value: x?.percent ?? null,
      leftL: x?.leftL ?? null,
      // never set up here (a new aquarium) - the Maintenance list says replace it
      setupNeeded: Boolean(x?.setupNeeded),
      daysLeft: x?.daysLeft ?? null,
      limits: { min: 0, max: 100, errLow: x?.errorPercent ?? null, warnLow: x?.warnPercent ?? null, warnHigh: null, errHigh: null },
    }
  })

  return [
    ...gauges,
    ...cartridges,
    // no rain sensing yet - a present weather station shows its cloud without rain
    { id: 'weather', kind: 'weather', name: 'Weather', state: weather ? 'inactive' : 'absent', thunder: false },
    lamp,
    ...devices,
    ...fertilizer,
    // level switches off: no overflow / low level to show
    {
      id: 'water',
      kind: 'water',
      name: 'Water level',
      state: has.control ? 'active' : 'absent',
      level: off('level-high') && off('level-low') ? 'normal' : (c?.level ?? 'normal'),
    },
  ]
}
