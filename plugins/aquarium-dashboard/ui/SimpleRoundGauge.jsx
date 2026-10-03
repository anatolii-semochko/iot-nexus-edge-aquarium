import React from 'react'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { INK, STATE_COLORS, ZONE_COLORS } from './panelTheme'

// Simple round gauge for the aquarium info panel (AGENTS_TO_DO.md
// 2026-10-01) - a readable sibling of the core's PrecisionRoundGauge:
// bold zone segments over the top half - a bit more than 180 degrees
// (see EXTRA_DEG) -, a big bold value, and the gauge name under it sized
// to its length so short and long names fill a similar width.
// Segments follow the configured limits (2026-10-01): one per zone run
// between min, errLow, warnLow, warnHigh, errHigh and max - unset limits
// drop out, adjacent runs of the same color merge - each as long as its
// value range, e.g. red/yellow/green/yellow/red for a two-sided scale,
// red/yellow/green for "days left".
// No icon, no LOW/HIGH captions.
//
// limits: { min, max, errLow, warnLow, warnHigh, errHigh } (nulls allowed)

const GAP_DEG = 4
const SEAM_DEG = 0.4
// Rim colors - darker shades of the zone colors (2026-10-04).
const RIM_COLORS = { green: '#1f8a45', yellow: '#d4940a', red: '#c23838' }
// Radii as fractions of r: the zone band spans 0.52-0.88; the needle
// reaches 0.73 (+ its 0.03 round cap = 0.76: two thirds into the band),
// its tail is 0.1 long.
const BAND_INNER = 0.52
const BAND_OUTER = 0.88
const NEEDLE = 0.73
const TAIL = 0.1
const BAND_MID = (BAND_INNER + BAND_OUTER) / 2
// How far the arc extends below the horizontal on each side, degrees.
// Started at asin(TAIL / BAND_MID) = 8.2 (centerline down to the line the
// tail ends on at 50%), widened by 2.1 to 10.3 (2026-10-01) to halve the
// gap between the band's lower ends and the value digits, then by 4 more
// to 14.3 at the user's request. Tune here.
const EXTRA_DEG = 14.3
const START_DEG = 180 - EXTRA_DEG
const SWEEP_DEG = 180 + 2 * EXTRA_DEG

// Zone runs [{ from, to, zone }] across [min, max] from the limits.
const zoneRuns = (limits) => {
  const { min, max, errLow, warnLow, warnHigh, errHigh } = limits
  const cuts = [errLow, warnLow, warnHigh, errHigh].filter((v) => v != null && v > min && v < max)
  const edges = [...new Set([min, ...cuts, max])].sort((a, b) => a - b)
  const runs = []
  for (let i = 0; i < edges.length - 1; i++) {
    const zone = zoneAt((edges[i] + edges[i + 1]) / 2, limits)
    const last = runs[runs.length - 1]
    if (last && last.zone === zone) last.to = edges[i + 1]
    else runs.push({ from: edges[i], to: edges[i + 1], zone })
  }
  return runs
}

const polar = (deg, radius) => {
  const rad = (deg * Math.PI) / 180
  return [radius * Math.cos(rad), radius * Math.sin(rad)]
}

const arc = (fromDeg, toDeg, radius) => {
  const [x1, y1] = polar(fromDeg, radius)
  const [x2, y2] = polar(toDeg, radius)
  return `M${x1} ${y1} A${radius} ${radius} 0 0 1 ${x2} ${y2}`
}

// Font size that makes `text` about `width` wide (average glyph ~0.56 em),
// kept between `min` and `max`.
const fitSize = (text, width, min, max) => Math.max(min, Math.min(max, width / (Math.max(1, text.length) * 0.56)))

const SimpleRoundGauge = ({ x, y, r, value, limits, label, unit, decimals = 1, state = 'active' }) => {
  const { min, max } = limits
  const frac = (v) => (Math.min(max, Math.max(min, v)) - min) / (max - min)
  const hasValue = state !== 'absent' && value != null && !Number.isNaN(value)
  const zone = hasValue ? zoneAt(value, limits) : 'green'
  const muted = state === 'absent' || state === 'inactive' ? STATE_COLORS[state] : null
  const isError = state === 'error' || (state === 'active' && zone === 'red')
  // Rim shows the reading's zone: green in range, yellow / red out of it
  // (2026-10-03 - was black in range); muted grey when inactive / absent.
  const rimColor = isError ? RIM_COLORS.red : muted ?? RIM_COLORS[zone]
  // Out of range: a light tint of the zone's color over the face, so it
  // stands out at a glance (2026-10-04).
  const alarm = !muted && (isError || zone !== 'green') ? (isError ? 'red' : zone) : null
  const textColor = isError ? ZONE_COLORS.red : muted ?? INK

  const band = r * BAND_MID
  const degAt = (v) => START_DEG + frac(v) * SWEEP_DEG
  const runs = zoneRuns(limits)
  const segments = runs.map((run, i) => {
    // One continuous arc (2026-10-04): segments meet without gaps (each
    // overlaps the previous by SEAM_DEG so no anti-aliased hairline shows);
    // only the arc's two outer ends are trimmed by half a gap, keeping the
    // extent EXTRA_DEG was tuned for. Lengths stay true to the values.
    const width = degAt(run.to) - degAt(run.from)
    const trim = Math.min(GAP_DEG / 2, width * 0.15)
    const from = degAt(run.from) + (i === 0 ? trim : -SEAM_DEG)
    const to = degAt(run.to) - (i === runs.length - 1 ? trim : 0)
    if (to - from < 1) return null // zone too narrow to draw
    return (
      <path
        key={i}
        d={arc(from, to, band)}
        fill="none"
        stroke={muted ?? ZONE_COLORS[run.zone]}
        strokeWidth={r * (BAND_OUTER - BAND_INNER)}
      />
    )
  })

  const needleDeg = START_DEG + frac(hasValue ? value : min) * SWEEP_DEG
  const [nx, ny] = polar(needleDeg, r * NEEDLE)
  const [tx, ty] = polar(needleDeg + 180, r * TAIL)

  const valueText = hasValue ? value.toFixed(decimals) : '—'
  const valueSize = fitSize(valueText + (unit ? ' '.repeat(Math.ceil(unit.length / 2)) : ''), r * 1.3, r * 0.3, r * 0.42)
  const valueY = r * 0.46
  const labelY = r * 0.52
  const labelSize = fitSize(label ?? '', r * 0.95, r * 0.14, r * 0.24)

  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill="#fff" stroke={rimColor} strokeWidth={r * 0.1} />
      {alarm && <circle r={r * 0.95} fill={ZONE_COLORS[alarm]} opacity={0.12} />}
      {segments}
      {hasValue && (
        <g>
          <line x1={tx} y1={ty} x2={nx} y2={ny} stroke={muted ?? INK} strokeWidth={r * 0.06} strokeLinecap="round" />
          <circle r={r * 0.08} fill={muted ?? INK} />
        </g>
      )}
      <text
        y={valueY}
        textAnchor="middle"
        fontSize={valueSize}
        fontWeight={800}
        fill={textColor}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {valueText}
        {unit && (
          <tspan fontSize={valueSize * 0.5} fontWeight={700} dx={r * 0.03}>
            {unit}
          </tspan>
        )}
      </text>
      {label && (
        <text y={labelY + labelSize * 1.02} textAnchor="middle" fontSize={labelSize} fontWeight={500} fill={muted ?? INK}>
          {label}
        </text>
      )}
    </g>
  )
}

export default SimpleRoundGauge
