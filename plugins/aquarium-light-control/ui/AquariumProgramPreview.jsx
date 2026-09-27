import React, { useId } from 'react'
import { TOTAL_POWER_COLOR, TOTAL_POWER_FILL_OPACITY } from './theme'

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
const AquariumProgramPreview = ({ periods, curve, mainChannels, profilesById, maxPower }) => {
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

  if (!curve) return <div style={{ width, height, background: '#000', borderRadius: 4, overflow: 'hidden' }} />

  const sortedPoints = [...curve.points].sort((a, b) => a.minute - b.minute)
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

  // Same zero-aware anchor + run-splitting technique as the big diagram
  // and AquariumPowerCurvePreview.jsx's own curve - a 0W stretch is a
  // genuine gap in the line, not a flat line sitting on the baseline.
  const dayAnchors = sortedPoints.flatMap((p) =>
    p.powerWatts === 0
      ? [
          { minute: p.minute, py: y(0), zero: true },
          { minute: p.minute + curve.step_minutes, py: y(0), zero: true },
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
  // see ProgramDiagram's own identical fix (AGENTS_TO_DO.md 2026-09-10)
  // for why: fewer redundant zero-length curve commands avoids a Chrome
  // rasterizer quirk that can drop painting a sliver of otherwise-valid
  // fill at certain zoom levels.
  const anchors = wrappedAnchors.filter(
    (a, i) => i === 0 || a.minute !== wrappedAnchors[i - 1].minute || a.py !== wrappedAnchors[i - 1].py,
  )
  const coords = anchors.map((a) => [x(a.minute), a.py])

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

  // Monochrome transparent fill under the curve (AGENTS_TO_DO.md
  // 2026-09-10 - "додай заливку під кривою в малому прев'ю програми"),
  // same continuous-polygon-to-baseline technique as `ProgramDiagram`'s
  // own `fillPath` - no zero-gap logic of its own needed, a true 0W
  // stretch's own height is already ~0 there.
  let fillPath = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`
  fillPath += ` L ${width},${curveTop + curveHeight} L 0,${curveTop + curveHeight} Z`

  return (
    <svg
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
