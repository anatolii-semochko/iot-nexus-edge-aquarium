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

// Namespace of this aquarium's browser-side settings (gauge views are
// kept in the cookie `<AQUARIUM_ID>.dashboard.<gauge id>`). One aquarium
// for now - becomes the real aquarium's id once there can be several.
export const AQUARIUM_ID = 'aquarium'

// Analog + graph, for the single-value gauges.
const ANALOG_GRAPH = { analog: ['main'], graph: ['main'] }

// On/off activity of a device, as a gauge value (2026-10-06): `onoff`
// values show "On"/"Off" and draw as a thin filled step strip; the current
// value is the device element's own state (gaugeModel.js
// `withDeviceValues`), so it follows the device.
const activity = (key, title, device) => ({ key, title, device, onoff: true, unit: '', decimals: 0, value: null, limits: { min: 0, max: 1 } })

export const DEMO_ELEMENTS = [
  { id: 'temp', kind: 'gauge', name: 'Temperature', label: 'Temp', unit: '°C', decimals: 1, state: 'active', value: 26.4,
    limits: { min: 18, max: 34, errLow: 22, warnLow: 24, warnHigh: 28, errHigh: 30 },
    extra: [activity('heating', 'Heater', 'heater')],
    modes: { analog: ['main'], graph: ['main', 'heating'] }, graphPeriod: '2d' },
  { id: 'salt', kind: 'gauge', name: 'Salinity', label: 'Salinity', unit: 'ppt', decimals: 1, state: 'active', value: 3.4,
    limits: { min: 0, max: 8, errLow: null, warnLow: null, warnHigh: 4, errHigh: 5 },
    modes: ANALOG_GRAPH, graphPeriod: '2d' },
  { id: 'o2', kind: 'gauge', name: 'Oxygen', label: 'O2', unit: '%', decimals: 0, state: 'active', value: 84,
    limits: { min: 50, max: 130, errLow: 60, warnLow: 75, warnHigh: 105, errHigh: 115 },
    extra: [activity('aeration', 'Compressor', 'airPump')],
    modes: { analog: ['main'], graph: ['main', 'aeration'] }, graphPeriod: '2d' },
  { id: 'ph', kind: 'gauge', name: 'pH', label: 'pH', unit: '', decimals: 1, state: 'active', value: 7.3,
    limits: { min: 5, max: 9, errLow: 6, warnLow: 6.5, warnHigh: 7.8, errHigh: 8.2 },
    extra: [activity('supply', 'CO2', 'co2')],
    modes: { analog: ['main'], graph: ['main', 'supply'] }, graphPeriod: '2d' },
  // Circulation pump: flow and its speed level 1-10 (8-9 yellow, 10 red).
  { id: 'flow', kind: 'gauge', name: 'Flow', label: 'Flow', unit: 'l/h', decimals: 0, state: 'active', value: 823,
    limits: { min: 0, max: 1500, errLow: 300, warnLow: 600, warnHigh: null, errHigh: null },
    extra: [
      { key: 'level', title: 'Speed', unit: '', decimals: 0, value: 6, steps: true,
        // min/max half a level beyond 1 and 10, so every level gets an equal segment
        limits: { min: 0.5, max: 10.5, errLow: null, warnLow: null, warnHigh: 7.5, errHigh: 9.5 } },
    ],
    modes: { analog: ['main', 'level'], digital: ['main', 'level'], graph: ['main', 'level'] },
    graphPeriod: '2d' },
  { id: 'clogging', kind: 'gauge', name: 'Bio-filter clogging', label: 'Clogging', unit: '%', decimals: 0, state: 'active', value: 17,
    limits: { min: 0, max: 100, errLow: null, warnLow: null, warnHigh: 60, errHigh: 80 },
    modes: ANALOG_GRAPH, graphPeriod: '1y' },
  // CO2: days left (analog), cylinder pressure + days (digital), cylinder
  // pressure + supply activity (graph).
  { id: 'co2Days', kind: 'gauge', name: 'CO2 left', label: 'CO2', title: 'Left', unit: 'days', decimals: 0, state: 'active', value: 87,
    limits: { min: 0, max: 120, errLow: 10, warnLow: 25, warnHigh: null, errHigh: null },
    extra: [
      { key: 'pressure', title: 'Cylinder', unit: 'bar', decimals: 0, value: 56,
        limits: { min: 0, max: 70, errLow: 5, warnLow: 15, warnHigh: null, errHigh: null } },
      activity('supply', 'Supply', 'co2'),
    ],
    modes: { analog: ['main'], digital: ['pressure', 'main'], graph: ['pressure', 'supply'] }, graphPeriod: '2d' },
  // Water feed filter: days to service, plus liters left on the cartridge
  // and the supply pressure at the inlet.
  { id: 'filterDays', kind: 'gauge', name: 'Filter service in', label: 'Filter', title: 'Service', unit: 'days', decimals: 0, state: 'active', value: 134,
    limits: { min: 0, max: 180, errLow: 15, warnLow: 35, warnHigh: null, errHigh: null },
    extra: [
      { key: 'liters', title: 'Left', unit: 'L', decimals: 0, value: 4450,
        limits: { min: 0, max: 6000, errLow: 500, warnLow: 1200, warnHigh: null, errHigh: null } },
      { key: 'pressure', title: 'Supply', unit: 'bar', decimals: 1, value: 3.2,
        limits: { min: 0, max: 6, errLow: 1, warnLow: 1.5, warnHigh: 4.5, errHigh: 5.5 } },
    ],
    modes: { analog: ['main', 'pressure'], digital: ['liters', 'main', 'pressure'], graph: ['liters'] }, graphPeriod: '1y' },

  { id: 'weather', kind: 'weather', name: 'Weather (rain)', state: 'active', thunder: true },
  { id: 'lamp', kind: 'lamp', name: 'Main Light', unit: 'W', state: 'active', value: 34.7, whDay: 600, limits: { max: 55 } },
  { id: 'tap', kind: 'device', name: 'Fresh water refill', state: 'active' },
  { id: 'filter', kind: 'device', name: 'Filter', state: 'active' },
  { id: 'heater', kind: 'device', name: 'Heater', state: 'active' },
  { id: 'pump', kind: 'device', name: 'Pump', state: 'active' },
  { id: 'strainer', kind: 'device', name: 'Bio-filter', state: 'active' },
  { id: 'airPump', kind: 'device', name: 'Air pump (O2)', state: 'active' },
  { id: 'co2', kind: 'device', name: 'CO2 supply', state: 'active' },
  { id: 'uv', kind: 'device', name: 'UV sterilizer', state: 'active' },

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
    ['5', 'Micro', '#16a085', 0.5, 55, 30, 'absent', 'absent'],
  ].flatMap(([n, fertilizer, capColor, volumeL, value, daysLeft, pumpState, bottleState]) => [
    { id: `pump${n}`, kind: 'device', name: `Dosing pump ${n} (${fertilizer})`, state: pumpState },
    {
      id: `bottle${n}`, kind: 'bottle', name: `Fertilizer bottle ${n}`, unit: '%', state: bottleState, value,
      fertilizer, volumeL, capColor, daysLeft,
      limits: { min: 0, max: 100, errLow: 20, warnLow: 50, warnHigh: null, errHigh: null },
    },
  ]),
]
