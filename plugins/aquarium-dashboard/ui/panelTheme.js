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
export const ZONE_COLORS = { red: '#e55353', yellow: '#f9b115', green: '#2eb85c' }
export const INK = '#2b2f36' // gauge rim, needle, text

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
