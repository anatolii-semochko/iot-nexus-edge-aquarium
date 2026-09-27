import React from 'react'
import { BORDER_GREY, TOTAL_POWER_COLOR, TOTAL_POWER_FILL_OPACITY } from './theme'

const MINUTES_PER_DAY = 1440

// Table-row preview for a Power Curve (AGENTS_TO_DO.md 2026-09-04 table
// redesign round) - a compact, non-interactive version of
// `AquariumLightControlPowerCurvesTab.jsx`'s own "Viewer" mode
// (quadratic-bezier-through-midpoints smoothing, same cyclic phantom-
// point technique for correct curvature at the midnight edges) - no
// axis labels or gridlines, this is a glance-sized thumbnail, not a
// diagram to read values off of. Zero-baseline and zero-gap-in-the-
// line behavior mirror the Viewer's own fixes (AGENTS_TO_DO.md
// 2026-09-04 round 2/3) - this component predates those rounds and had
// fallen out of sync, showing a phantom sliver of line/fill at 0W spots
// the Viewer itself no longer does.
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
  const sorted = [...curve.points].sort((a, b) => a.minute - b.minute)

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  // 0W maps flush to the bottom and maxPower flush to the top - no
  // padding on either side, see the Viewer's own comment on this same
  // symmetric fix (a curve genuinely at the ceiling never actually
  // touched it while a top padding was in effect).
  // Clamped to maxPower - see CurveViewer's own identical fix in
  // AquariumLightControlPowerCurvesTab.jsx (AGENTS_TO_DO.md 2026-09-10
  // - "На кроці 30хв зникає заливка під кривою").
  const y = (power) => height - (Math.min(power, maxPower) / maxPower) * height

  // Zero points anchor at their own segment's true start/end (not
  // center) - see the Viewer's own comment on this same fix for why a
  // single centered anchor lets a ramp down from a small-but-nonzero
  // neighbor visually overshoot past the true zero-crossing instant.
  const dayAnchors = sorted.flatMap((p) =>
    p.powerWatts === 0
      ? [
          { minute: p.minute, py: height, zero: true },
          { minute: p.minute + curve.step_minutes, py: height, zero: true },
        ]
      : [{ minute: p.minute + curve.step_minutes / 2, py: y(p.powerWatts), zero: false }],
  )
  const firstAnchor = dayAnchors[0]
  const lastAnchor = dayAnchors[dayAnchors.length - 1]
  const wrappedAnchors = [
    { ...lastAnchor, minute: lastAnchor.minute - MINUTES_PER_DAY },
    ...dayAnchors,
    { ...firstAnchor, minute: firstAnchor.minute + MINUTES_PER_DAY },
  ]
  // Collapse duplicate boundary anchors from back-to-back 0W points -
  // see CurveViewer's own identical fix in
  // AquariumLightControlPowerCurvesTab.jsx (AGENTS_TO_DO.md 2026-09-10).
  const anchors = wrappedAnchors.filter(
    (a, i) => i === 0 || a.minute !== wrappedAnchors[i - 1].minute || a.py !== wrappedAnchors[i - 1].py,
  )
  const coords = anchors.map((a) => [x(a.minute), a.py])

  let fillPath = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`

  // Same run-splitting as the Viewer - a segment only draws when at
  // least one endpoint is non-zero, so a true 0W stretch shows no line.
  let strokePath = ''
  let runOpen = false
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    const segmentVisible = !(anchors[i - 1].zero && anchors[i].zero)
    if (!segmentVisible) {
      if (runOpen) {
        strokePath += ` L ${px},${py}`
        runOpen = false
      }
      continue
    }
    if (!runOpen) {
      strokePath += ` M ${px},${py}`
      runOpen = true
    }
    strokePath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  if (runOpen) {
    const [lx, ly] = coords[coords.length - 1]
    strokePath += ` L ${lx},${ly}`
  }

  return (
    <svg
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
        <path d={`${fillPath} L ${width},${height} L 0,${height} Z`} fill={TOTAL_POWER_COLOR} fillOpacity={TOTAL_POWER_FILL_OPACITY} stroke="none" />
        <path d={strokePath} fill="none" stroke={TOTAL_POWER_COLOR} strokeWidth={1.5} strokeOpacity={0.85} />
      </g>
    </svg>
  )
}

export default AquariumPowerCurvePreview
