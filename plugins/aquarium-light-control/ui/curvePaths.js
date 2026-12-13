import { buildCurveShape, shapeSegmentsFor } from '../curveShape.ts'

// SVG stroke/fill paths of one series of cells - the drawing side of
// curveShape.ts, shared by AquariumProfileChart and both table previews
// so every chart draws exactly the curve the process outputs
// (AGENTS_TO_DO.md 2026-10-05).
//
// `cells` - ascending `{ unit, ... }`, one per `cellUnits`-wide cell;
// `valueOf(cell)` - this series' Watts; `zeroOf(cell)` - the geometry
// flag, the TOTAL's own zero-ness for every series of the same cells
// (curveShape.ts header - keeps the plant line on the same curve
// family as the total, as in the real per-channel output).
// `x(unit)`/`y(watts)` - the caller's own scales; `plotBottom` - the
// baseline's pixel y; `width` - the plot's right edge.
export function buildCurvePaths({ cells, cellUnits, totalUnits, valueOf, zeroOf, smooth, x, y, plotBottom, width }) {
  if (!cells || cells.length === 0) return { strokePath: '', fillPath: '' }
  return smooth
    ? buildSmoothPaths(cells, cellUnits, totalUnits, valueOf, zeroOf, x, y, plotBottom, width)
    : buildRawPaths(cells, cellUnits, valueOf, x, y, plotBottom, width)
}

function buildSmoothPaths(cells, cellUnits, totalUnits, valueOf, zeroOf, x, y, plotBottom, width) {
  const shape = buildCurveShape(
    cells.map((c) => c.unit),
    cells.map((c) => zeroOf(c)),
    cellUnits,
    totalUnits,
    'smooth',
  )
  const segments = shapeSegmentsFor(
    shape,
    cells.map((c) => valueOf(c)),
  )
  if (segments.length === 0) return { strokePath: '', fillPath: '' }

  const q = (s) => ` Q ${x(s.cx)},${y(s.cy)} ${x(s.x1)},${y(s.y1)}`
  let fillPath = `M ${x(segments[0].x0)},${y(segments[0].y0)}`
  segments.forEach((s) => {
    fillPath += q(s)
  })
  fillPath += ` L ${width},${plotBottom} L 0,${plotBottom} Z`

  let strokePath = ''
  let runOpen = false
  segments.forEach((s) => {
    if (!s.visible) {
      runOpen = false
      return
    }
    if (!runOpen) {
      strokePath += ` M ${x(s.x0)},${y(s.y0)}`
      runOpen = true
    }
    strokePath += q(s)
  })
  return { strokePath, fillPath }
}

// Raw (step-function) stroke/fill - a literal staircase through each
// cell's own value, no curvature, the same step function the process
// drives in raw mode.
function buildRawPaths(cells, cellUnits, valueOf, x, y, plotBottom, width) {
  let strokePath = ''
  let fillPath = `M 0,${plotBottom}`
  let runOpen = false
  cells.forEach((c) => {
    const startX = x(c.unit)
    const endX = x(c.unit + cellUnits)
    const v = valueOf(c)
    const py = y(v)
    fillPath += ` L ${startX},${py} L ${endX},${py}`
    if (v === 0) {
      if (runOpen) {
        strokePath += ` L ${startX},${plotBottom}`
        runOpen = false
      }
      return
    }
    strokePath += runOpen ? ` L ${startX},${py}` : ` M ${startX},${plotBottom} L ${startX},${py}`
    strokePath += ` L ${endX},${py}`
    runOpen = true
  })
  if (runOpen) strokePath += ` L ${width},${plotBottom}`
  fillPath += ` L ${width},${plotBottom} Z`
  return { strokePath, fillPath }
}
