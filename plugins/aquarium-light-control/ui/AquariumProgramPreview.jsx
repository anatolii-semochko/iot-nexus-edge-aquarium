import React, { useId } from 'react'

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
  const height = 30

  if (!curve) return <div style={{ width, height, background: '#000' }} />

  const bandHeight = height * 0.4
  const curveTop = bandHeight
  const curveHeight = height - bandHeight
  const sortedPoints = [...curve.points].sort((a, b) => a.minute - b.minute)
  const sortedPeriods = [...periods].sort((a, b) => a.start - b.start)

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  const y = (power) => curveTop + curveHeight - (power / maxPower) * curveHeight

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
  const anchors = [
    { ...lastAnchor, minute: lastAnchor.minute - MINUTES_PER_DAY },
    ...dayAnchors,
    { ...firstAnchor, minute: firstAnchor.minute + MINUTES_PER_DAY },
  ]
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

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#000', display: 'block' }}>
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
        <path d={strokePath} fill="none" stroke="#fff" strokeWidth={1} />
      </g>
    </svg>
  )
}

export default AquariumProgramPreview
