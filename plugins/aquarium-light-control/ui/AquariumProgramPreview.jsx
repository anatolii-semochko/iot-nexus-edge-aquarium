import React, { useId } from 'react'
import { TOTAL_POWER_COLOR, TOTAL_POWER_FILL_OPACITY } from './theme'
import { resampleToGrid } from '../curveShape.ts'
import { buildCurvePaths } from './curvePaths'

const MINUTES_PER_DAY = 1440

const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const periodAtMinute = (periods, minute) =>
  periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1]

const channelWattsAtCell = (period, profilesById, mainChannels, curvePowerAtCell) => {
  const profile = period.lightProfileId != null ? profilesById[period.lightProfileId] : null
  return mainChannels.map((ch, i) => {
    if (!ch.enabled || !profile) return 0
    const spectrum = profile.channel_spectrum?.[i] ?? 0
    return (spectrum / 100) * curvePowerAtCell
  })
}

// Screen blend, same formula/reasoning as AquariumLightProfilePreview.jsx's
// own doc comment (and AquariumLightControlProgramsTab.jsx's own
// `mixCellColor`, ported there from here-ish 2026-09-08) - duplicated
// rather than imported, matching this file's own sibling previews
// (AquariumPowerCurvePreview.jsx, AquariumLightProfilePreview.jsx): each
// row's preview is a small, self-contained visual widget, not fed by
// the main tab module's own internals.
const mixCellColor = (channelWatts, mainChannels) => {
  let productR = 1
  let productG = 1
  let productB = 1
  mainChannels.forEach((ch, i) => {
    if (!ch.enabled || !ch.maxPowerWatts) return
    const alpha = Math.min((channelWatts[i] ?? 0) / ch.maxPowerWatts, 1)
    if (alpha <= 0) return
    const [cr, cg, cb] = hexToRgb(ch.color)
    productR *= 1 - alpha * (cr / 255)
    productG *= 1 - alpha * (cg / 255)
    productB *= 1 - alpha * (cb / 255)
  })
  return `rgb(${Math.round((1 - productR) * 255)}, ${Math.round((1 - productG) * 255)}, ${Math.round((1 - productB) * 255)})`
}

// Table-row preview for a Program (AGENTS_TO_DO.md 2026-09-08 - "має
// відображати зменшену копію діаграми з збереженням пропорцій (40+60%),
// але на діаграмі з кривою бачимо тільки криву білу лінію рівнів. 0
// паддінгів. Мінімалізм") - a shrunk-down, glance-sized copy of
// `AquariumLightControlProgramsTab.jsx`'s own `ProgramDiagram`: the same
// 40%/60% color-band/curve-line split and the same screen-blend gradient
// band, but with every other layer (grid, hour labels, red period-
// boundary lines, axis strip) stripped out - this is a thumbnail, not a
// diagram to read values off of, matching `AquariumPowerCurvePreview
// .jsx`'s own "no axis labels or gridlines" convention exactly. Zero
// internal padding/gap between band and curve, unlike the big diagram's
// own deliberate `bandGap` - there's no room for one at this size and
// nothing to visually separate here.
// `smooth` - the profile's own Smooth/Raw method; the curve is drawn
// through the same shared code as the big chart (curvePaths.js ->
// curveShape.ts, AGENTS_TO_DO.md 2026-10-05), exactly as the process
// would drive it.
const AquariumProgramPreview = ({ periods, curve, mainChannels, profilesById, maxPower, smooth }) => {
  const gradientId = useId()
  const clipId = useId()
  const width = 200
  // Band shrunk another 20% on top of the original 40/60 split
  // (AGENTS_TO_DO.md 2026-09-10 - "зменши верхню частину діаграми...
  // на 20%. Нижню лиши як є. І в малому рядковому Preview теж"),
  // mirroring `ProgramDiagram`'s own reasoning: the curve keeps
  // exactly the height the old 40/60 split gave it, only the band (and
  // therefore the thumbnail's total height) shrinks.
  const legacyHeight = 30
  const legacyBandHeight = legacyHeight * 0.4
  const curveHeight = legacyHeight - legacyBandHeight
  const bandHeight = legacyBandHeight * 0.8
  const curveTop = bandHeight
  const height = bandHeight + curveHeight

  if (!curve) return <div className="ne-table-preview" style={{ width, height, background: '#000', borderRadius: 4, overflow: 'hidden' }} />

  const sortedPoints = resampleToGrid(curve.points, curve.step_minutes)
  const sortedPeriods = [...periods].sort((a, b) => a.start - b.start)

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  // Clamped to maxPower - see ProgramDiagram's own identical fix in
  // AquariumLightControlProgramsTab.jsx (AGENTS_TO_DO.md 2026-09-10 -
  // "На кроці 30хв зникає заливка під кривою").
  const y = (power) => curveTop + curveHeight - (Math.min(power, maxPower) / maxPower) * curveHeight

  const gradientStops = sortedPoints.map((p) => {
    const period = periodAtMinute(sortedPeriods, p.minute)
    const watts = channelWattsAtCell(period, profilesById, mainChannels, p.powerWatts)
    return {
      offset: Math.min(Math.max((p.minute + curve.step_minutes / 2) / MINUTES_PER_DAY, 0), 1),
      color: mixCellColor(watts, mainChannels),
    }
  })

  const { strokePath, fillPath } = buildCurvePaths({
    cells: sortedPoints.map((p) => ({ unit: p.minute, totalW: p.powerWatts })),
    cellUnits: curve.step_minutes,
    totalUnits: MINUTES_PER_DAY,
    valueOf: (c) => c.totalW,
    zeroOf: (c) => c.totalW === 0,
    smooth,
    x,
    y,
    plotBottom: curveTop + curveHeight,
    width,
  })

  return (
    <svg
      className="ne-table-preview"
      preserveAspectRatio="none"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ background: '#000', display: 'block', borderRadius: 4, overflow: 'hidden' }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
          {gradientStops.map((s, i) => (
            <stop key={i} offset={s.offset} stopColor={s.color} />
          ))}
        </linearGradient>
        <clipPath id={clipId}>
          <rect x={0} y={curveTop} width={width} height={curveHeight} />
        </clipPath>
      </defs>
      <rect x={0} y={0} width={width} height={bandHeight} fill={`url(#${gradientId})`} />
      <g clipPath={`url(#${clipId})`}>
        {/* Item 3 (AGENTS_TO_DO.md 2026-09-20) - period-boundary lines,
            same blue as the big `AquariumProfileChart`'s own, drawn
            FIRST so the curve layers on top of them, not the other way
            round - same "no divider at the very start" convention
            (skip the first period, its own boundary is always 0). */}
        {sortedPeriods.slice(1).map((p) => (
          <line key={p.start} x1={x(p.start)} y1={curveTop} x2={x(p.start)} y2={curveTop + curveHeight} stroke="var(--cui-info, blue)" strokeWidth={1} />
        ))}
        {/* Monochrome transparent fill under the curve, matching
            `ProgramDiagram`'s own big diagram (AGENTS_TO_DO.md
            2026-09-10 - "додай заливку під кривою в малому прев'ю
            програми"). */}
        <path d={fillPath} fill={TOTAL_POWER_COLOR} fillOpacity={TOTAL_POWER_FILL_OPACITY} stroke="none" />
        <path d={strokePath} fill="none" stroke={TOTAL_POWER_COLOR} strokeWidth={1} />
      </g>
    </svg>
  )
}

export default AquariumProgramPreview
