import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-demo')
// Demo state of the aquarium info panel (AGENTS_TO_DO.md 2026-09-29) -
// temporary: the panel is designed first, wiring to real devices and
// processes comes later. The table under the panel edits these values.
//
// kind: 'gauge' (round scale), 'device' (contour only), 'lamp' (value =
// power W, limits.max = full scale), 'weather' (+ thunder flag),
// 'bottle' (value = level %, plus fertilizer / volumeL / capColor - see the
// fertilizer channels below).
//
// Gauges (2026-10-06, gaugeModel.js): `title` = short row title in the
// digital view (defaults to `label`), `analogTitle` = its title in the
// analog rows instead ('' = none), `extra` = further values, `modes` =
// values per display mode (analog always offered), `graphPeriod` = the
// graph's default period.

// Namespace of the demo's browser-side settings (gauge views, the open
// tab) - a real aquarium's are `aquarium.<its node id>`.
export const DEMO_STORAGE_KEY = 'aquarium.demo'

// Analog + graph, for the single-value gauges.
const ANALOG_GRAPH = { analog: ['main'], graph: ['main'] }

// On/off activity of a device, as a gauge value (2026-10-06): `onoff`
// values show "On"/"Off" and draw as a thin filled step strip; the current
// value is the device element's own state (gaugeModel.js
// `withDeviceValues`), so it follows the device.
const activity = (key, title, device) => ({ key, title, device, onoff: true, unit: '', decimals: 0, value: null, limits: { min: 0, max: 1 } })

export const DEMO_ELEMENTS = [
  { id: 'temp', kind: 'gauge', name: t('Temperature'), label: t('Temp'), unit: '°C', decimals: 1, state: 'active', value: 26.4,
    limits: { min: 18, max: 34, errLow: 22, warnLow: 24, warnHigh: 28, errHigh: 30 },
    extra: [activity('heating', t('Heater'), 'heater')],
    modes: { analog: ['main'], graph: ['main', 'heating'] }, graphPeriod: '2d' },
  // Conductivity (EC) - fresh water's "salinity" (AGENTS_TO_DO.md 2026-10-09)
  { id: 'ec', kind: 'gauge', name: t('Conductivity'), label: 'EC', unit: 'µS/cm', decimals: 0, state: 'active', value: 420,
    limits: { min: 0, max: 1000, errLow: null, warnLow: 150, warnHigh: 600, errHigh: 800 },
    modes: ANALOG_GRAPH, graphPeriod: '2d' },
  { id: 'o2', kind: 'gauge', name: t('Oxygen'), label: 'O2', unit: '%', decimals: 0, state: 'active', value: 84,
    limits: { min: 50, max: 130, errLow: 60, warnLow: 75, warnHigh: 105, errHigh: 115 },
    extra: [activity('aeration', t('Compressor'), 'airPump')],
    modes: { analog: ['main'], graph: ['main', 'aeration'] }, graphPeriod: '2d' },
  { id: 'ph', kind: 'gauge', name: 'pH', label: 'pH', unit: '', decimals: 1, state: 'active', value: 7.3,
    limits: { min: 5, max: 9, errLow: 6, warnLow: 6.5, warnHigh: 7.8, errHigh: 8.2 },
    extra: [activity('supply', 'CO2', 'co2')],
    modes: { analog: ['main'], graph: ['main', 'supply'] }, graphPeriod: '2d' },
  // Water quality row (2026-10-10) - same limits as plugins/aquarium/gauges.ts
  { id: 'no3', kind: 'gauge', name: t('Nitrate'), label: 'NO3', unit: 'mg/L', decimals: 1, state: 'active', value: 12.4,
    limits: { min: 0, max: 80, errLow: null, warnLow: 5, warnHigh: 40, errHigh: 60 },
    modes: ANALOG_GRAPH, graphPeriod: '1w' },
  { id: 'nh4', kind: 'gauge', name: t('Ammonium'), label: t('NH4'), unit: 'mg/L', decimals: 3, state: 'active', value: 0.02,
    limits: { min: 0, max: 1, errLow: null, warnLow: null, warnHigh: 0.1, errHigh: 0.5 },
    modes: ANALOG_GRAPH, graphPeriod: '1w' },
  // Circulation pump: flow and the stepless pump power % the flow loop holds
  // it with (AGENTS_TO_DO.md 2026-10-09 - no more 10 levels).
  { id: 'flow', kind: 'gauge', name: t('Flow'), label: t('Flow'), unit: 'l/h', decimals: 0, state: 'active', value: 823,
    limits: { min: 0, max: 1500, errLow: 300, warnLow: 600, warnHigh: null, errHigh: null },
    extra: [
      { key: 'power', title: t('Power'), unit: '%', decimals: 0, value: 62,
        limits: { min: 0, max: 100, errLow: null, warnLow: null, warnHigh: 90, errHigh: 99 } },
    ],
    modes: { analog: ['main', 'power'], digital: ['main', 'power'], graph: ['main', 'power'] },
    graphPeriod: '2d' },
  { id: 'clogging', kind: 'gauge', name: t('Bio-filter clogging'), label: t('Clogging'), unit: '%', decimals: 0, state: 'active', value: 17,
    limits: { min: 0, max: 100, errLow: null, warnLow: null, warnHigh: 60, errHigh: 80 },
    modes: ANALOG_GRAPH, graphPeriod: '1y' },
  // CO2: days left (analog), cylinder pressure + days (digital), cylinder
  // pressure + supply activity (graph).
  { id: 'co2Days', kind: 'gauge', name: t('CO2 left'), label: 'CO2', title: t('Left'), unit: 'days', decimals: 0, state: 'active', value: 87,
    limits: { min: 0, max: 120, errLow: 10, warnLow: 25, warnHigh: null, errHigh: null },
    extra: [
      { key: 'pressure', title: t('Cylinder'), unit: 'bar', decimals: 0, value: 56,
        limits: { min: 0, max: 70, errLow: 5, warnLow: 15, warnHigh: null, errHigh: null } },
      activity('supply', t('Supply'), 'co2'),
      { key: 'bubbles', title: t('Bubbles'), unit: '/min', decimals: 0, value: 56, shownWhen: 'supply',
        limits: { min: 0, max: 150, errLow: 20, warnLow: 40, warnHigh: 80, errHigh: 120 } },
    ],
    modes: { analog: ['pressure', 'bubbles'], digital: ['pressure', 'main', 'bubbles'], graph: ['pressure', 'supply', 'bubbles'] }, graphPeriod: '2d' },
  // Fresh-water supply pressure at the filter inlet (2026-10-10).
  { id: 'supply', kind: 'gauge', name: t('Supply pressure'), label: t('Supply'), unit: 'bar', decimals: 1, state: 'active', value: 3.2,
    limits: { min: 0, max: 6, errLow: 1, warnLow: 1.5, warnHigh: 4.5, errHigh: 5.5 },
    modes: ANALOG_GRAPH, graphPeriod: '2d' },
  // Fresh-water filter cartridges (2026-10-10): value = share left %, like
  // the bottles, plus liters and days left.
  ...[
    ['1', t('Mesh'), 74, 2220, 49],
    ['2', t('Pleated'), 31, 1240, 27],
    ['3', t('Carbon'), 9, 540, 12],
  ].map(([n, name, value, leftL, daysLeft]) => ({
    id: `cartridge${n}`, kind: 'cartridge', name, unit: '%', state: 'active', value, leftL, daysLeft,
    limits: { min: 0, max: 100, errLow: 5, warnLow: 15, warnHigh: null, errHigh: null },
  })),

  { id: 'weather', kind: 'weather', name: t('Weather (rain)'), state: 'active', thunder: true },
  { id: 'lamp', kind: 'lamp', name: t('Main Light'), unit: 'W', state: 'active', value: 34.7, whDay: 600, limits: { max: 55 } },
  { id: 'tap', kind: 'device', name: t('Fresh water refill'), state: 'active' },
  { id: 'filter', kind: 'device', name: t('Filter'), state: 'active' },
  { id: 'heater', kind: 'device', name: t('Heater'), state: 'active' },
  { id: 'pump', kind: 'device', name: t('Pump'), state: 'active' },
  { id: 'strainer', kind: 'device', name: t('Bio-filter'), state: 'active' },
  { id: 'airPump', kind: 'device', name: t('Air pump (O2)'), state: 'active' },
  { id: 'co2', kind: 'device', name: t('CO2 supply'), state: 'active' },
  { id: 'uv', kind: 'device', name: t('UV sterilizer'), state: 'active' },
  // internal filters: not drawn at all when absent (the scene's exception)
  { id: 'internalFilter1', kind: 'device', name: t('Internal filter 1'), state: 'active' },
  { id: 'internalFilter2', kind: 'device', name: t('Internal filter 2'), state: 'inactive' },
  { id: 'internalFilter3', kind: 'device', name: t('Internal filter 3'), state: 'absent' },
  { id: 'internalFilter4', kind: 'device', name: t('Internal filter 4'), state: 'absent' },

  // Fertilizer channels (2026-10-04): a dosing pump and a bottle each, two
  // separate elements with their own states. Bottle: value = level %,
  // `fertilizer` = short name on the label (N, P, K = potassium / kalium,
  // Fe, Micro = trace elements - the usual separate dosing channels),
  // `volumeL`, `capColor` = the channel's cap/spout color, `daysLeft` =
  // estimated days until empty (computed from real dosing later).
  ...[
    ['1', 'N', '#2f7fe6', 1.27, 72, 57, 'active', 'active'],
    ['2', 'P', '#f39c12', 1.27, 81, 96, 'inactive', 'error'],
    ['3', 'K', '#8e44ad', 0.75, 34, 21, 'active', 'active'],
    ['4', 'Fe', '#a0522d', 0.5, 12, 4, 'error', 'active'],
    ['5', t('Micro'), '#16a085', 0.5, 55, 30, 'absent', 'absent'],
  ].flatMap(([n, fertilizer, capColor, volumeL, value, daysLeft, pumpState, bottleState]) => [
    { id: `pump${n}`, kind: 'device', name: t('Dosing pump {{n}} ({{fertilizer}})', { n, fertilizer }), state: pumpState },
    {
      id: `bottle${n}`, kind: 'bottle', name: t('Fertilizer bottle {{n}}', { n }), unit: '%', state: bottleState, value,
      fertilizer, volumeL, capColor, daysLeft,
      limits: { min: 0, max: 100, errLow: 20, warnLow: 50, warnHigh: null, errHigh: null },
    },
  ]),
]
