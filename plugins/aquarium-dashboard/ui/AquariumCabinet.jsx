import React from 'react'
import { CABINET } from './panelTheme'

// The aquarium's cabinet under the tank (AQUARIUM V5.png 2026-10-11,
// V20.png 2026-10-19): a top board as wide as the tank, square, outlined
// on all four sides - it carries the tank and is the body's top too; under
// it the body - its sides and bottom around the opening, square on top,
// rounded outside at the bottom, outlined along both contours - standing
// on two black rubber feet. Six radii in all: the body's two bottom
// corners and the opening's four. Each piece is one board with a slightly
// slanted grain (GRAIN_DEG). The opening is split by thin vertical posts
// into one part per child (the photo, the control panel), side by side by
// their `columns` shares: a post is square at both ends, outlined, its
// grain along it; the parts share the width left by the posts by their
// shares, so each keeps its width / height ratio. Sizes follow the mockup
// as shares of the cabinet's width (container units of the dashboard,
// `cqw`), so the drawing keeps its proportions at any width.

// Shares of the width (mockup px / mockup cabinet width px).
const SIZE = {
  board: '2.5cqw', // top board thickness
  frame: '2.4cqw', // body boards
  post: '1cqw', // the opening's dividing posts
  outerRadius: '3.4cqw',
  innerRadius: '1.2cqw',
  footWidth: '3.2cqw',
  footHeight: '1.4cqw',
  footInset: '5cqw', // from the body's side
}
const OUTLINE = `1.5px solid ${CABINET.outline}`
// narrower than this (the dashboard's own width, before any fit-height scaling) - the openings one under
// another, each the cabinet's width: a phone, a tablet upright; a tablet lying and a desktop - side by side
export const STACK_BELOW_PX = 800

// Wood: broad soft bands, long fine dark streaks, rarer darker fibers and
// lighter streaks - stretched fractal noise in the grain / shine colors
// (the noise sets only where they show) over the wood color. One seamless
// tile, its grain horizontal - or vertical, for an upright board (the
// layer turned by ~90 degrees would have to be far larger than the board).
const TILE = [640, 160]
const woodTile = (vertical = false) => {
  const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3))
  // [along, across] the grain -> the noise's [x, y] frequencies
  const freq = (along, across) => (vertical ? `${across} ${along}` : `${along} ${across}`)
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
  const [w, h] = vertical ? [TILE[1], TILE[0]] : TILE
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
const WOOD_UPRIGHT = woodTile(true)

// Grain angles (2026-10-11), degrees below the horizontal:
// positive slants from the top left down to the right, negative up to
// the right; the post's - off its vertical, positive clockwise. Each piece
// is one board without joints; the tile is drawn on a layer much larger
// than the piece, turned and clipped by the piece (and its rounding).
const GRAIN_DEG = { board: 1, body: 3, post: 2 }

const SlantedGrain = ({ deg, wood = WOOD }) => (
  <div style={{ ...wood, position: 'absolute', inset: '-100%', transform: `rotate(${deg}deg)` }} />
)

// `columns` - each child's share of the openings' width (default: equal).
const AquariumCabinet = ({ children, columns }) => {
  const openings = React.Children.toArray(children)
  const template = openings.map((_, i) => `minmax(0, ${columns?.[i] ?? 1}fr)`).join(` ${SIZE.post} `)
  const last = openings.length - 1
  // the opening's own corners are rounded, never the ones at a post; stacked (narrow) - the first part's
  // top corners, the last part's bottom ones
  const r = SIZE.innerRadius
  const radius = (i) => `${i === 0 ? r : 0} ${i === last ? r : 0} ${i === last ? r : 0} ${i === 0 ? r : 0}`
  const stackedRadius = (i) => `${i === 0 ? r : 0} ${i === 0 ? r : 0} ${i === last ? r : 0} ${i === last ? r : 0}`
  return (
    <div>
      <div style={{ position: 'relative', overflow: 'hidden', height: SIZE.board, border: OUTLINE }}>
        <SlantedGrain deg={GRAIN_DEG.board} />
      </div>
      {/* the body: no top of its own - the board above covers it, their
          joint is the board's bottom outline, the opening's top too */}
      <div style={{ ...WOOD, position: 'relative', overflow: 'hidden', border: OUTLINE, borderTop: 'none', borderRadius: `0 0 ${SIZE.outerRadius} ${SIZE.outerRadius}`, padding: `0 ${SIZE.frame} ${SIZE.frame}` }}>
        <SlantedGrain deg={GRAIN_DEG.body} />
        <div className="aq-cabinet-openings" style={{ '--aq-columns': template, '--aq-post': SIZE.post }}>
          {openings.map((child, i) => (
            <React.Fragment key={i}>
              {/* a post: its sides are the parts' outlines, its top the board's,
                  its bottom joint with the body outlined */}
              {i > 0 && (
                <div className="aq-cabinet-post" style={{ position: 'relative', overflow: 'hidden', borderTop: OUTLINE, borderBottom: OUTLINE }}>
                  <SlantedGrain deg={GRAIN_DEG.post} wood={WOOD_UPRIGHT} />
                </div>
              )}
              {/* a part - a positioning context: a child may fill it absolutely
                  (the control panel fills the height the photo sets) */}
              <div
                className="aq-cabinet-part"
                style={{ '--aq-radius': radius(i), '--aq-radius-stacked': stackedRadius(i), border: OUTLINE, background: 'var(--cui-body-bg)' }}
              >
                {child}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
      {/* rubber feet: dark on a light page, a little lighter than a dark page; the openings side by side,
          stacked on a narrow dashboard (the user, 2026-11-11 - the control panel showed only a sliver) */}
      <style>{`
        .aq-cabinet-openings { position: relative; display: grid; grid-template-columns: var(--aq-columns); margin-top: -1.5px; }
        .aq-cabinet-part { position: relative; overflow: hidden; border-radius: var(--aq-radius); }
        @container (max-width: ${STACK_BELOW_PX}px) {
          .aq-cabinet-openings { grid-template-columns: minmax(0, 1fr); row-gap: var(--aq-post); }
          .aq-cabinet-post { display: none; }
          .aq-cabinet-part { border-radius: var(--aq-radius-stacked); }
        }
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
}

export default AquariumCabinet
