import React from 'react'
import { CABINET } from './panelTheme'

// The aquarium's cabinet under the tank (AGENTS_TO_DO.md 2026-10-11,
// AQUARIUM V5.png): a top board as wide as the tank, square, outlined on
// all four sides; under it the body - four boards around an opening,
// rounded inside and out, outlined along both contours - standing on two
// black rubber feet. Both are one piece each with a slightly slanted
// grain (GRAIN_DEG). The opening holds `children` (the photo and the
// control panel). Sizes follow the mockup as shares of the cabinet's
// width (container units of the dashboard, `cqw`), so the drawing keeps
// its proportions at any width.

// Shares of the width (mockup px / 931 px).
const SIZE = {
  board: '2.5cqw', // top board thickness
  frame: '2.4cqw', // body boards
  outerRadius: '3.4cqw',
  innerRadius: '1.2cqw',
  footWidth: '3.2cqw',
  footHeight: '1.4cqw',
  footInset: '5cqw', // from the body's side
}
const OUTLINE = `1.5px solid ${CABINET.outline}`

// Wood: broad soft bands, long fine dark streaks, rarer darker fibers and
// lighter streaks - stretched fractal noise in the grain / shine colors
// (the noise sets only where they show) over the wood color. One seamless
// tile, its grain horizontal.
const TILE = [640, 160]
const woodTile = () => {
  const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3))
  // [along, across] the grain -> the noise's [x, y] frequencies
  const freq = (along, across) => `${along} ${across}`
  // noise -> one color whose alpha follows the noise (`slope`, `offset`)
  const layer = (id, color, f, octaves, seed, slope, offset) => {
    const [r, g, b] = rgb(color)
    return `
    <filter id='${id}' x='0' y='0' width='100%' height='100%'>
      <feTurbulence type='fractalNoise' baseFrequency='${f}' numOctaves='${octaves}' seed='${seed}' stitchTiles='stitch'/>
      <feColorMatrix values='0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  ${slope} 0 0 0 ${offset}'/>
    </filter>
    <rect width='100%' height='100%' filter='url(#${id})'/>`
  }
  const [w, h] = TILE
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>
    <rect width='100%' height='100%' fill='${CABINET.wood}'/>
    ${layer('bands', CABINET.grain, freq(0.0015, 0.03), 3, 11, 3.4, -1.1)}
    ${layer('streaks', CABINET.grain, freq(0.003, 0.3), 4, 4, 4, -1.7)}
    ${layer('fibers', CABINET.fiber, freq(0.004, 0.7), 1, 31, 14, -8.2)}
    ${layer('longFibers', CABINET.fiber, freq(0.0015, 0.35), 2, 7, 12, -7)}
    ${layer('shine', CABINET.shine, freq(0.003, 0.18), 3, 23, 2.2, -1.35)}
  </svg>`
  return {
    backgroundColor: CABINET.wood,
    backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' '))}")`,
    backgroundSize: `${w}px ${h}px`,
  }
}
const WOOD = woodTile()

// Grain angles (2026-10-11), degrees below the horizontal:
// positive slants from the top left down to the right, negative up to
// the right. Each piece is one board without joints; the (horizontal)
// tile is drawn on a layer much larger than the piece, turned and
// clipped by the piece (and its rounding).
const GRAIN_DEG = { board: 1, body: 3 }

const SlantedGrain = ({ deg }) => (
  <div style={{ ...WOOD, position: 'absolute', inset: '-100%', transform: `rotate(${deg}deg)` }} />
)

const AquariumCabinet = ({ children }) => (
  <div>
    <div style={{ position: 'relative', overflow: 'hidden', height: SIZE.board, border: OUTLINE }}>
      <SlantedGrain deg={GRAIN_DEG.board} />
    </div>
    <div style={{ ...WOOD, position: 'relative', overflow: 'hidden', border: OUTLINE, borderRadius: SIZE.outerRadius, padding: SIZE.frame }}>
      <SlantedGrain deg={GRAIN_DEG.body} />
      <div style={{ position: 'relative', border: OUTLINE, borderRadius: SIZE.innerRadius, overflow: 'hidden', background: 'var(--cui-body-bg)' }}>
        {children}
      </div>
    </div>
    {/* rubber feet: dark on a light page, a little lighter than a dark page */}
    <style>{`
      .aq-cabinet-foot { background: ${CABINET.feet}; }
      [data-coreui-theme='dark'] .aq-cabinet-foot { background: ${CABINET.feetOnDark}; }
    `}</style>
    <div className="d-flex justify-content-between" style={{ padding: `0 ${SIZE.footInset}` }}>
      {[0, 1].map((i) => (
        <div key={i} className="aq-cabinet-foot" style={{ width: SIZE.footWidth, height: SIZE.footHeight, border: `1px solid ${CABINET.feetOutline}`, borderTop: 'none', borderRadius: '0 0 3px 3px' }} />
      ))}
    </div>
  </div>
)

export default AquariumCabinet
