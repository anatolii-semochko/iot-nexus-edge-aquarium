// Demo state of the aquarium info panel (AGENTS_TO_DO.md 2026-09-29) -
// temporary: the panel is designed first, wiring to real devices and
// processes comes later. The table under the panel edits these values.
//
// kind: 'gauge' (round scale), 'device' (contour only), 'lamp' (value =
// power W, limits.max = full scale), 'weather' (+ thunder flag),
// 'bottle' (value = level %, plus fertilizer / volumeL / capColor - see the
// fertilizer channels below).

export const DEMO_ELEMENTS = [
  { id: 'temp', kind: 'gauge', name: 'Temperature', label: 'Temp', unit: '°C', decimals: 1, state: 'active', value: 26.4,
    limits: { min: 18, max: 34, errLow: 22, warnLow: 24, warnHigh: 28, errHigh: 30 } },
  { id: 'salt', kind: 'gauge', name: 'Salinity', label: 'Salinity', unit: 'ppt', decimals: 1, state: 'active', value: 3.4,
    limits: { min: 0, max: 8, errLow: null, warnLow: null, warnHigh: 4, errHigh: 5 } },
  { id: 'o2', kind: 'gauge', name: 'Oxygen', label: 'O2', unit: '%', decimals: 0, state: 'active', value: 84,
    limits: { min: 50, max: 130, errLow: 60, warnLow: 75, warnHigh: 105, errHigh: 115 } },
  { id: 'ph', kind: 'gauge', name: 'pH', label: 'pH', unit: '', decimals: 1, state: 'active', value: 7.3,
    limits: { min: 5, max: 9, errLow: 6, warnLow: 6.5, warnHigh: 7.8, errHigh: 8.2 } },
  { id: 'flow', kind: 'gauge', name: 'Flow', label: 'Flow', unit: 'l/h', decimals: 0, state: 'active', value: 823,
    limits: { min: 0, max: 1500, errLow: 300, warnLow: 600, warnHigh: null, errHigh: null } },
  { id: 'clogging', kind: 'gauge', name: 'Bio-filter clogging', label: 'Clogging', unit: '%', decimals: 0, state: 'active', value: 17,
    limits: { min: 0, max: 100, errLow: null, warnLow: null, warnHigh: 60, errHigh: 80 } },
  { id: 'co2Days', kind: 'gauge', name: 'CO2 left', label: 'CO2', unit: 'days', decimals: 0, state: 'active', value: 87,
    limits: { min: 0, max: 120, errLow: 10, warnLow: 25, warnHigh: null, errHigh: null } },
  { id: 'filterDays', kind: 'gauge', name: 'Filter service in', label: 'Filter', unit: 'days', decimals: 0, state: 'active', value: 134,
    limits: { min: 0, max: 180, errLow: 15, warnLow: 35, warnHigh: null, errHigh: null } },

  { id: 'weather', kind: 'weather', name: 'Weather (rain)', state: 'active', thunder: true },
  { id: 'lamp', kind: 'lamp', name: 'Light', unit: 'W', state: 'active', value: 34.7, whDay: 600, limits: { max: 55 } },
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
