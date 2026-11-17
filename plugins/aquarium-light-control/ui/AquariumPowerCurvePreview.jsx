import React from 'react'
import { BORDER_GREY, TOTAL_POWER_COLOR, TOTAL_POWER_FILL_OPACITY } from './theme'
import { resampleToGrid } from '../curveShape.ts'
import { buildCurvePaths } from './curvePaths'

const MINUTES_PER_DAY = 1440

// Table-row preview for a Power Curve (AGENTS_TO_DO.md 2026-09-04 table
// redesign round) - a compact, non-interactive version of the big chart,
// drawing the same curve through the same shared code (curvePaths.js ->
// curveShape.ts, AGENTS_TO_DO.md 2026-10-05): smooth or raw per the
// curve's own `calc_method`, exactly as the process would drive it - no
// axis labels or gridlines, this is a glance-sized thumbnail, not a
// diagram to read values off of.
//
// `maxPower` is the caller's own fixed system ceiling, not auto-scaled
// to this curve's own data - auto-scaling per curve made every row's
// preview fill the same visual height regardless of its real
// intensity, hiding the whole point of showing several of these side
// by side: comparing REAL levels between curves, not just shapes
// (AGENTS_TO_DO.md 2026-09-04 - "сенс в цих графіках не тільки в
// кривій, а і в рівнях... без адаптації до висоти графіка").
const AquariumPowerCurvePreview = ({ curve, maxPower }) => {
  const width = 200
  const height = 30
  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  // 0W maps flush to the bottom and maxPower flush to the top - no
  // padding on either side, see the Viewer's own comment on this same
  // symmetric fix (a curve genuinely at the ceiling never actually
  // touched it while a top padding was in effect).
  // Clamped to maxPower - see CurveViewer's own identical fix in
  // AquariumLightControlPowerCurvesTab.jsx (AGENTS_TO_DO.md 2026-09-10
  // - "На кроці 30хв зникає заливка під кривою").
  const y = (power) => height - (Math.min(power, maxPower) / maxPower) * height

  const cells = resampleToGrid(curve.points, curve.step_minutes).map((p) => ({ unit: p.minute, totalW: p.powerWatts }))
  const { strokePath, fillPath } = buildCurvePaths({
    cells,
    cellUnits: curve.step_minutes,
    totalUnits: MINUTES_PER_DAY,
    valueOf: (c) => c.totalW,
    zeroOf: (c) => c.totalW === 0,
    smooth: curve.calc_method === 'smooth',
    x,
    y,
    plotBottom: height,
    width,
  })

  return (
    <svg
      className="ne-table-preview"
      preserveAspectRatio="none"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      // `content-box` overrides the app-wide `* { box-sizing: border-box }`
      // reset for just this element - under border-box, the 1px border
      // below shrinks the box the `width`/`height` attributes size the
      // drawing surface to, pulling the viewBox's own edges in by the
      // border's own width on each side - on a canvas this small (200x30)
      // that was enough to visibly stop the curve short of the frame
      // (AGENTS_TO_DO.md 2026-09-04 - user found this by toggling the
      // reset in devtools and watching the gap disappear).
      style={{
        background: '#000',
        border: `1px solid ${BORDER_GREY}`,
        borderRadius: 4,
        overflow: 'hidden',
        boxSizing: 'content-box',
      }}
    >
      <clipPath id={`curve-preview-clip-${curve.id}`}>
        <rect x={0} y={0} width={width} height={height} />
      </clipPath>
      <g clipPath={`url(#curve-preview-clip-${curve.id})`}>
        {/* Monochrome white, not the theme primary color (AGENTS_TO_DO.md
            2026-09-10 - "ці стилі також... в стрічковому малому
            в'ювері"), matching CurveViewer's own black-background
            palette. */}
        <path d={fillPath} fill={TOTAL_POWER_COLOR} fillOpacity={TOTAL_POWER_FILL_OPACITY} stroke="none" />
        <path d={strokePath} fill="none" stroke={TOTAL_POWER_COLOR} strokeWidth={1.5} strokeOpacity={0.85} />
      </g>
    </svg>
  )
}

export default AquariumPowerCurvePreview
