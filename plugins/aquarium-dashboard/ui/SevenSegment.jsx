import React from 'react'

// Seven-segment digits, calculator style (AGENTS_TO_DO.md 2026-10-06 -
// the gauges' digital mode): drawn as SVG polygons rather than a font, so
// nothing has to be loaded and every glyph is exactly the same shape. Only
// lit segments are drawn; a slight forward slant like LCD calculators.
// Supports 0-9, '-', '.', ' '; '—' (no reading) shows as '-'.
//
// Geometry in a digit box of height 1 (y down, 0 = top, 1 = baseline).

const W = 0.52 // digit width
const T = 0.12 // segment thickness
const G = 0.018 // gap between segments
const ADVANCE = W + 0.16 // digit step
const DOT_ADVANCE = 0.2 // a decimal point's own width
const SLANT = 0.1 // forward slant, x shift per unit of height

const X0 = T / 2
const X1 = W - T / 2
const Y0 = T / 2
const YM = 0.5
const Y1 = 1 - T / 2

// Hexagonal bars with pointed ends.
const hBar = (xa, xb, y) =>
  [
    [xa, y],
    [xa + T / 2, y - T / 2],
    [xb - T / 2, y - T / 2],
    [xb, y],
    [xb - T / 2, y + T / 2],
    [xa + T / 2, y + T / 2],
  ]
const vBar = (x, ya, yb) =>
  [
    [x, ya],
    [x + T / 2, ya + T / 2],
    [x + T / 2, yb - T / 2],
    [x, yb],
    [x - T / 2, yb - T / 2],
    [x - T / 2, ya + T / 2],
  ]

const SEGMENTS = {
  a: hBar(X0 + G, X1 - G, Y0),
  b: vBar(X1, Y0 + G, YM - G),
  c: vBar(X1, YM + G, Y1 - G),
  d: hBar(X0 + G, X1 - G, Y1),
  e: vBar(X0, YM + G, Y1 - G),
  f: vBar(X0, Y0 + G, YM - G),
  g: hBar(X0 + G, X1 - G, YM),
}

const GLYPHS = {
  0: 'abcdef',
  1: 'bc',
  2: 'abdeg',
  3: 'abcdg',
  4: 'bcfg',
  5: 'acdfg',
  6: 'acdefg',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
  '-': 'g',
  ' ': '',
}

const normalize = (text) => String(text).replace(/—/g, '-')

// Width of `text` at digit height `height`.
export const sevenSegmentWidth = (text, height) => {
  let units = 0
  for (const ch of normalize(text)) units += ch === '.' ? DOT_ADVANCE : ADVANCE
  return Math.max(0, units - (ADVANCE - W)) * height
}

// `x`, `y` - left end of the baseline (or the right end with
// anchor="end"); `height` - digit height.
const SevenSegment = ({ text, x, y, height, color, anchor = 'start' }) => {
  const chars = normalize(text)
  const left = anchor === 'end' ? x - sevenSegmentWidth(chars, height) : x
  const polys = []
  let cursor = 0
  for (const ch of chars) {
    if (ch === '.') {
      // the point sits in the gap after the previous digit
      const cx = cursor - (ADVANCE - W) / 2 + DOT_ADVANCE / 2
      polys.push([
        [cx - T / 2, Y1 - T / 2],
        [cx + T / 2, Y1 - T / 2],
        [cx + T / 2, Y1 + T / 2],
        [cx - T / 2, Y1 + T / 2],
      ])
      cursor += DOT_ADVANCE
      continue
    }
    for (const seg of GLYPHS[ch] ?? '') polys.push(SEGMENTS[seg].map(([px, py]) => [px + cursor, py]))
    cursor += ADVANCE
  }
  // slant: shift each point right by how far it is above the baseline
  const toScreen = ([px, py]) => `${(left + (px + (1 - py) * SLANT) * height).toFixed(2)},${(y - (1 - py) * height).toFixed(2)}`
  return (
    <g fill={color}>
      {polys.map((poly, i) => (
        <polygon key={i} points={poly.map(toScreen).join(' ')} />
      ))}
    </g>
  )
}

export default SevenSegment
