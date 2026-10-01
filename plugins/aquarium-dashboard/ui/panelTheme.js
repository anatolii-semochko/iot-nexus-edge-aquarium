// Shared look of the aquarium info panel (AGENTS_TO_DO.md 2026-09-29) -
// every element is drawn with the same line style and recolored by its
// state, so the whole panel reads as one set.

// Element states, in the order the demo table offers them.
export const STATES = ['absent', 'inactive', 'active', 'error']
export const STATE_LABELS = {
  absent: 'Not added',
  inactive: 'Inactive',
  active: 'Active',
  error: 'Error',
}
export const STATE_COLORS = {
  absent: '#c3cad3', // light grey - no device / not in the configuration
  inactive: '#6b7280', // dark grey - present but off
  active: '#2eb85c', // green - on
  error: '#e55353', // red - fault or out of limits
}

// Line weights (screen pixels - strokes don't scale with the element,
// see `line()` below): one for every equipment contour, a thinner one
// for the lamp and the fertilizer bottles.
export const STROKE = 4.5
export const STROKE_THIN = 3

// Fixed-color extras.
export const LIGHTNING_COLOR = '#f9b115'
export const BUBBLE_COLOR = '#2563c9' // O2/CO2 bubbles while supplied
export const ZONE_COLORS = { red: '#e55353', yellow: '#f9b115', green: '#2eb85c' }
export const INK = '#2b2f36' // gauge rim, needle, text

// Elements whose own drawing is solid black (CO2 cylinder, 2026-10-01):
// black both active and inactive (the bubbles show it is running), light
// grey not added, red on error.
export const SOLID_BLACK = '#1f2328'
export const solidColor = (state, base = SOLID_BLACK) =>
  state === 'absent' ? STATE_COLORS.absent : state === 'error' ? STATE_COLORS.error : base

// O2 line - dark blue (the usual O2 color), as visible on the light-blue
// water as the black CO2 line.
export const O2_LINE_COLOR = '#1a3a8f'

// Props for a contour of the given color.
export const line = (color, extra = {}) => ({
  fill: 'none',
  stroke: color,
  strokeWidth: STROKE,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  vectorEffect: 'non-scaling-stroke',
  ...extra,
})
