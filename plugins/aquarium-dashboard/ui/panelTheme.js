import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')
// Shared look of the aquarium info panel (AGENTS_TO_DO.md 2026-09-29) -
// every element is drawn with the same line style and recolored by its
// state, so the whole panel reads as one set.

// Element states, in the order the demo table offers them.
export const STATES = ['absent', 'inactive', 'active', 'error']
export const STATE_LABELS = {
  absent: t('Not added'),
  inactive: t('Inactive'),
  active: t('Active'),
  error: t('Error'),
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
export const BUBBLE_COLOR = '#3f8fcf' // O2/CO2 bubbles - natural blue, a bit darker for contrast
export const ZONE_COLORS = { red: '#e55353', yellow: '#f9b115', green: '#2eb85c' }
// sunny yellow - the light's own color: the lamp's power fill, the daily-light sun (2026-10-16)
export const SUN_YELLOW = '#fbbf0f'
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

// Aquarium cabinet (AQUARIUM V5, 2026-10-11): one wood for the top board
// and the body (between the mockup's two colors), its grain, the thin
// darker outline of both, and the rubber feet.
export const CABINET = {
  wood: '#946428',
  grain: '#55330e',
  fiber: '#2e1806', // rare darker fibers
  shine: '#d6a45e',
  outline: '#5a3810',
  feet: '#1d1e20',
  feetOnDark: '#3b414d', // the feet on the dark page theme - a little lighter than its background
  feetOutline: '#8a8f96', // thin grey edge - keeps the feet visible on a dark page
  panel: '#e7e7e7', // the control panel's background, right of the photo
}
