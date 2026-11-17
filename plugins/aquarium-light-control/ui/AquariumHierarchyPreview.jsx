import React from 'react'
import { BORDER_GREY } from './theme'

// Table-row preview for Week/Month/Year Profiles (AGENTS_TO_DO.md
// 2026-09-15 - "Додаємо малі Preview в рядках таблиці", "як в Day
// Profiles") - same 200x30 glance-sized thumbnail convention as
// `AquariumPowerCurvePreview.jsx`/`AquariumProgramPreview.jsx`.
//
// Fix (AGENTS_TO_DO.md 2026-09-21) - used to also draw a red/green
// Total/Plant "curve" here, built from `{unit, totalW, plantW}` cells
// (each slot's own already-cascaded MPT average). That was misleading,
// not just unnecessary: at this level a cell's `totalW` is ONE flat
// `total_wh / 24` average for the whole day/week it covers, not a real
// time-of-day shape - it only ever changes at a period's own boundary
// (where the blue line below already marks it), so the "curve" added
// no information while looking exactly like a real one (the genuine
// per-minute shape Day Profiles' own preview draws). Now just the
// period-boundary lines - the only thing this level's own periods
// genuinely have to show.
const AquariumHierarchyPreview = ({ totalUnits, periodStarts = [] }) => {
  const width = 200
  const height = 30
  const x = (unit) => (unit / totalUnits) * width

  return (
    <svg
      className="ne-table-preview"
      preserveAspectRatio="none"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ background: '#000', border: `1px solid ${BORDER_GREY}`, borderRadius: 4, overflow: 'hidden', boxSizing: 'content-box' }}
    >
      {periodStarts.map((start) => (
        <line key={start} x1={x(start)} y1={0} x2={x(start)} y2={height} stroke="var(--cui-info, blue)" strokeWidth={1} />
      ))}
    </svg>
  )
}

export default AquariumHierarchyPreview
