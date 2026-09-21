import React from 'react'
import { BORDER_GREY } from './theme'

// Table-row preview for Week/Month/Year Profiles (AGENTS_TO_DO.md
// 2026-09-15 - "Додаємо малі Preview в рядках таблиці", "як в Day
// Profiles") - same 200x30 glance-sized thumbnail convention as
// `AquariumPowerCurvePreview.jsx`/`AquariumProgramPreview.jsx`, but
// driven by pre-resolved `{unit, totalW, plantW}` cells (each slot's
// own already-cascaded MPT average, the same shape
// `AquariumLightControlMonthProfilesTab.jsx`'s own `dayCells()` and
// `AquariumLightControlYearProfilesTab.jsx`'s own equivalent already
// compute for their big chart) rather than a curve's raw points - one
// shared component instead of a third near-identical one, since
// there's no per-channel spectrum available at these levels to draw a
// color band from anyway (unlike the Day-level previews), so the
// shape is simpler: just the Total/Plant lines, no band.
const buildPaths = (cells, totalUnits, valueOf, x, y, height, width) => {
  const anchors = cells.flatMap((c) => {
    const v = valueOf(c)
    return v === 0
      ? [
          { unit: c.unit, py: height, zero: true },
          { unit: c.unit + 1, py: height, zero: true },
        ]
      : [{ unit: c.unit + 0.5, py: y(v), zero: false }]
  })
  const first = anchors[0]
  const last = anchors[anchors.length - 1]
  const wrapped = [{ ...last, unit: last.unit - totalUnits }, ...anchors, { ...first, unit: first.unit + totalUnits }]
  const coords = wrapped.map((a) => [x(a.unit), a.py])

  let fillPath = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`
  fillPath += ` L ${width},${height} L 0,${height} Z`

  let strokePath = ''
  let runOpen = false
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    const segmentVisible = !(wrapped[i - 1].zero && wrapped[i].zero)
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
  return { strokePath, fillPath }
}

const AquariumHierarchyPreview = ({ cells, totalUnits, maxPower, showPlantLine = false, periodStarts = [] }) => {
  const width = 200
  const height = 30

  if (!cells || cells.length === 0) {
    return (
      <div
        style={{ width, height, background: '#000', border: `1px solid ${BORDER_GREY}`, borderRadius: 4, boxSizing: 'content-box' }}
      />
    )
  }

  const x = (unit) => (unit / totalUnits) * width
  const y = (v) => height - (Math.min(v, maxPower) / maxPower) * height

  const totalPaths = buildPaths(cells, totalUnits, (c) => c.totalW, x, y, height, width)
  const plantPaths = showPlantLine ? buildPaths(cells, totalUnits, (c) => c.plantW ?? 0, x, y, height, width) : null

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ background: '#000', border: `1px solid ${BORDER_GREY}`, borderRadius: 4, overflow: 'hidden', boxSizing: 'content-box' }}
    >
      {/* Item 3 (AGENTS_TO_DO.md 2026-09-20) - period-boundary lines,
          same blue as the big `AquariumProfileChart`'s own, drawn FIRST
          so the total/plant lines layer on top of them, not the other
          way round. */}
      {periodStarts.map((start) => (
        <line key={start} x1={x(start)} y1={0} x2={x(start)} y2={height} stroke="var(--cui-info, blue)" strokeWidth={1} />
      ))}
      {showPlantLine && plantPaths && (
        <>
          <path d={plantPaths.fillPath} fill="#2eb85c" fillOpacity={0.2} stroke="none" />
          <path d={plantPaths.strokePath} fill="none" stroke="#2eb85c" strokeWidth={1.5} strokeOpacity={0.85} />
        </>
      )}
      <path d={totalPaths.fillPath} fill="#fff" fillOpacity={0.15} stroke="none" />
      <path d={totalPaths.strokePath} fill="none" stroke="red" strokeWidth={1.5} strokeOpacity={0.85} />
    </svg>
  )
}

export default AquariumHierarchyPreview
