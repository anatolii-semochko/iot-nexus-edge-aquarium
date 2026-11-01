import React, { useId } from 'react'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { INK, STATE_COLORS, ZONE_COLORS } from './panelTheme'
import { PERIODS, SERIES_COLORS, formatValue, hasReading, periodDomain, valuesForMode, worstZone } from './gaugeModel'
import { useSeriesSource } from './seriesSource'
import SevenSegment, { sevenSegmentWidth } from './SevenSegment'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-dashboard')

// Simple round gauge for the aquarium info panel (AGENTS_TO_DO.md
// 2026-10-01) - a readable sibling of the core's PrecisionRoundGauge.
// One round frame (rim colored by the worst zone of what is shown, a
// light tint of that zone over the face when out of range) with three
// faces (2026-10-06, gaugeModel.js):
// - analog: bold zone segments over the top half - a bit more than 180
//   degrees (see EXTRA_DEG) -, a big bold value, the gauge name under it
//   sized to its length. Segments follow the configured limits: one per
//   zone run between min, errLow, warnLow, warnHigh, errHigh and max -
//   unset limits drop out, adjacent runs of the same color merge - each
//   as long as its value range. Two or three values get nested bands
//   (the main value outside), each with its own needle (black, blue,
//   brown - layered from the longest up, each with a tail), and rows of
//   title / value / unit shrinking downwards instead of value + name; a
//   `steps` value (a 1-10 level) is drawn as one segment per level.
// - digital: rows of short title / seven-segment value / unit above the
//   dividing line - titles right-aligned and values left-aligned to one
//   shared vertical line, the block centered; two columns above five
//   values; sized to the row count and the face's width; the value is
//   colored only when out of the green zone.
// - graph: one strip per value, stacked, on black, the curve (light
//   colors) over out-of-green zone bands; the face's out-of-range tint
//   shows only around the strips; vertically the curve's own min..max
//   fills 90% of the strip, so zones beyond it fall outside. A period chip (top right) cycles the
//   period; the two-day view marks midnight with a faint line.
// A click on the face cycles the modes (pointer cursor when there is more
// than one); the gear (right of the value; in the graph mode right of
// the value under the graphs) opens the gauge's configuration.
//
// limits: { min, max, errLow, warnLow, warnHigh, errHigh } (nulls allowed)

const GAP_DEG = 4
const SEAM_DEG = 0.4
// Rim colors - darker shades of the zone colors (2026-10-04).
const RIM_COLORS = { green: '#1f8a45', yellow: '#d4940a', red: '#c23838' }
// Digital value color out of the green zone - the zone yellow is too
// light for text on white.
const TEXT_ZONE_COLORS = { green: INK, yellow: '#b7791f', red: ZONE_COLORS.red }
// Graphs are drawn on black (2026-10-06): out-of-green zones as bands in
// the same fill as the face's out-of-range tint (ALARM_TINT_OPACITY), the
// green zone left black; curves in light versions of SERIES_COLORS.
const ALARM_TINT_OPACITY = 0.12
const GRAPH_BG = '#000'
const GRAPH_SERIES_COLORS = ['#ffffff', '#5aa9ff', '#d99a5e']
const GRAPH_LINE = '#fff' // midnight divider
const MUTED_TEXT = '#6b7280'
// Zone bands as [inner, outer] fractions of r, by number of values: one
// band as before (0.52-0.88); nested bands reach further in and out, with
// a gap between them.
const BANDS = {
  1: [[0.52, 0.88]],
  2: [
    [0.64, 0.9],
    [0.42, 0.6],
  ],
  3: [
    [0.71, 0.9],
    [0.535, 0.675],
    [0.36, 0.5],
  ],
}
// A needle reaches two thirds into its band (incl. its round cap); the
// main needle has a tail 0.1 long.
const TAIL = 0.1
// How far the arc extends below the horizontal on each side, degrees.
// Started at asin(TAIL / BAND_MID) = 8.2 (centerline down to the line the
// tail ends on at 50%), widened by 2.1 to 10.3 (2026-10-01) to halve the
// gap between the band's lower ends and the value digits, then by 4 more
// to 14.3 at the user's request. Tune here.
const EXTRA_DEG = 14.3
const START_DEG = 180 - EXTRA_DEG
const SWEEP_DEG = 180 + 2 * EXTRA_DEG
// Gear (configuration) position and size, fractions of r - right of the
// analog value (scale-config.png); in the analog mode nudged by
// GEAR_ANALOG_SHIFT (scene units, ~ screen pixels at full width).
const GEAR = { x: 0.74, y: 0.28, r: 0.085 }
const GEAR_ANALOG_SHIFT = { x: -3, y: 2 }
// In the graph and digital modes the gear sits under the dividing line,
// right of the value / name (scales5.png).
const GEAR_GRAPH = { x: 0.54, y: 0.63 }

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

// An arc clockwise from `fromDeg` to `toDeg`; over 180 degrees it needs
// the SVG large-arc flag, else it is drawn the short way round (a gauge
// with one zone over the whole scale - e.g. TDS - came out downwards).
const arc = (fromDeg, toDeg, radius) => {
  const [x1, y1] = polar(fromDeg, radius)
  const [x2, y2] = polar(toDeg, radius)
  const large = toDeg - fromDeg > 180 ? 1 : 0
  return `M${x1} ${y1} A${radius} ${radius} 0 ${large} 1 ${x2} ${y2}`
}

// Font size that makes `text` about `width` wide (average glyph ~0.56 em),
// kept between `min` and `max`.
const fitSize = (text, width, min, max) => Math.max(min, Math.min(max, width / (Math.max(1, text.length) * 0.56)))

const valueColor = (v, muted) => muted ?? (hasReading(v) ? TEXT_ZONE_COLORS[zoneAt(v.value, v.limits)] : MUTED_TEXT)

// --- analog --------------------------------------------------------------------

const bandSegments = (v, [inner, outer], r, muted) => {
  const { min, max } = v.limits
  const frac = (x) => (Math.min(max, Math.max(min, x)) - min) / (max - min)
  const degAt = (x) => START_DEG + frac(x) * SWEEP_DEG
  const radius = r * ((inner + outer) / 2)
  const width = r * (outer - inner)
  if (v.steps) {
    // one segment per integer level, small gaps between them
    const levels = []
    for (let level = Math.ceil(min); level <= Math.floor(max); level++) levels.push(level)
    return levels.map((level) => (
      <path
        key={level}
        d={arc(degAt(level - 0.5) + GAP_DEG / 4, degAt(level + 0.5) - GAP_DEG / 4, radius)}
        fill="none"
        stroke={muted ?? ZONE_COLORS[zoneAt(level, v.limits)]}
        strokeWidth={width}
      />
    ))
  }
  const runs = zoneRuns(v.limits)
  return runs.map((run, i) => {
    // One continuous arc (2026-10-04): segments meet without gaps (each
    // overlaps the previous by SEAM_DEG so no anti-aliased hairline shows);
    // only the arc's two outer ends are trimmed by half a gap, keeping the
    // extent EXTRA_DEG was tuned for. Lengths stay true to the values.
    const span = degAt(run.to) - degAt(run.from)
    const trim = Math.min(GAP_DEG / 2, span * 0.15)
    const from = degAt(run.from) + (i === 0 ? trim : -SEAM_DEG)
    const to = degAt(run.to) - (i === runs.length - 1 ? trim : 0)
    if (to - from < 1) return null // zone too narrow to draw
    return <path key={i} d={arc(from, to, radius)} fill="none" stroke={muted ?? ZONE_COLORS[run.zone]} strokeWidth={width} />
  })
}

// Value rows of a multi-value analog face (2026-10-06): one centered row
// per value - title, value, unit - each smaller than the one above; the
// gauge name is the first row's title, a value's `analogTitle` (when set,
// '' = none) replaces its title here. Per number of values: value font
// size (fraction of r), title/unit size relative to the value, and the
// visible gap between rows - from one row's baseline to the next row's
// digit tops (ROW_CAP of its font size), the same for every pair, so the
// rows read evenly spaced. Two rows after scales3.png (second row in the
// three-row middle size, its baseline kept where the 0.238 size put it -
// hence the wider gap), three after scales4.png with the middle size
// between the outer two.
const ROW_CAP = 0.72
const ROW_LAYOUT = {
  2: { top: 0.4, gap: 0.073, rows: [{ size: 0.34, small: 0.5 }, { size: 0.22, small: 0.5 }] },
  3: {
    top: 0.4,
    gap: 0.055,
    rows: [
      { size: 0.31, small: 0.55 },
      { size: 0.22, small: 0.6 },
      { size: 0.155, small: 0.65 },
    ],
  },
}
// With a gear, the first row moves left to clear it.
const ROW_GEAR_SHIFT = 0.07
// Needle tails: the main one TAIL long, the shorter needles shorter.
const TAILS = [TAIL, 0.075, 0.06]

const AnalogFace = ({ values, r, label, muted, hasGear }) => {
  const bands = BANDS[Math.min(3, values.length)]
  const multi = values.length > 1
  // Layered bottom-up from the longest: black, then blue over it, then
  // brown over blue; each with a short tail on the other side.
  const needles = values.map((v, i) => {
    if (!hasReading(v)) return null
    const { min, max } = v.limits
    const deg = START_DEG + ((Math.min(max, Math.max(min, v.value)) - min) / (max - min)) * SWEEP_DEG
    const [inner, outer] = bands[i]
    const width = (multi ? 0.05 : 0.06) - i * 0.005
    const [nx, ny] = polar(deg, r * (inner + (outer - inner) * (2 / 3) - width / 2))
    const [tx, ty] = polar(deg + 180, r * TAILS[i])
    return (
      <line key={v.key} x1={tx} y1={ty} x2={nx} y2={ny} stroke={muted ?? SERIES_COLORS[i]} strokeWidth={r * width} strokeLinecap="round" />
    )
  })
  const pivot = needles.some(Boolean) && <circle r={r * (multi ? 0.07 : 0.08)} fill={muted ?? INK} />
  const bandPaths = values.map((v, i) => <g key={v.key}>{bandSegments(v, bands[i], r, muted)}</g>)

  if (multi) {
    const layout = ROW_LAYOUT[Math.min(3, values.length)]
    let baseline = r * layout.top
    const rows = values.map((v, i) => {
      if (i > 0) baseline += r * (layout.gap + ROW_CAP * layout.rows[i].size)
      const size = r * layout.rows[i].size
      const small = layout.rows[i].small
      const x = i === 0 && hasGear ? -r * ROW_GEAR_SHIFT : 0
      const title = i === 0 ? label ?? v.title : v.analogTitle ?? v.title
      const valueText = formatValue(v)
      // fit the row into the face's width at its height
      const halfChord = Math.sqrt(Math.max(0, (r * 0.9) ** 2 - baseline ** 2))
      const width = Math.min(r * 1.2, halfChord * 2 * 0.95)
      const length = valueText.length + ((title ?? '').length + (v.unit ?? '').length) * 0.5 + 1
      const rowSize = Math.min(size, width / (length * 0.56))
      const color = muted ?? (i === 0 ? valueColor(v) : SERIES_COLORS[i])
      const row = (
        <text key={v.key} x={x} y={baseline} textAnchor="middle" fontSize={rowSize} fontWeight={800} fill={color} style={{ fontVariantNumeric: 'tabular-nums' }}>
          {title && (
            <tspan fontSize={rowSize * small} fontWeight={500} fill={muted ?? (i === 0 ? INK : color)}>
              {`${title} `}
            </tspan>
          )}
          {valueText}
          {v.unit && (
            <tspan fontSize={rowSize * small} fontWeight={700} dx={r * 0.02}>
              {v.unit}
            </tspan>
          )}
        </text>
      )
      return row
    })
    return (
      <g>
        {bandPaths}
        {needles}
        {pivot}
        {rows}
      </g>
    )
  }

  const main = values[0]
  const mainText = formatValue(main)
  const valueSize = fitSize(mainText + (main.unit ? ' '.repeat(Math.ceil(main.unit.length / 2)) : ''), r * 1.15, r * 0.28, r * 0.42)
  const labelSize = fitSize(label ?? '', r * 0.95, r * 0.14, r * 0.24)
  return (
    <g>
      {bandPaths}
      {needles}
      {pivot}
      <text
        y={r * 0.46}
        textAnchor="middle"
        fontSize={valueSize}
        fontWeight={800}
        fill={valueColor(main, muted)}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {mainText}
        {main.unit && (
          <tspan fontSize={valueSize * 0.5} fontWeight={700} dx={r * 0.03}>
            {main.unit}
          </tspan>
        )}
      </text>
      {label && (
        <text y={r * 0.52 + labelSize * 1.02} textAnchor="middle" fontSize={labelSize} fontWeight={500} fill={muted ?? INK}>
          {label}
        </text>
      )}
    </g>
  )
}

// --- digital -------------------------------------------------------------------

// Graph face layout, fractions of r (scales5.png, 2026-10-06): the strips
// end at `bottom`; under it the value (one line, all values in their
// curve colors when several) and the gauge name.
const GRAPH = { top: -0.8, bottom: 0.5, valueBaseline: 0.73, valueSize: 0.21, labelBaseline: 0.877, labelSize: 0.124 }
// Several values: the line is fitted to this width, moved left to clear
// the gear and raised closer to the graphs (scales6.png).
const GRAPH_MULTI = { width: 0.85, shift: 0.08, valueBaseline: 0.67 }
// Height of an on/off activity strip relative to a value strip.
const ACTIVITY_WEIGHT = 0.35


// Digital face layout, fractions of r (2026-10-06): rows from `top` down
// to the same dividing line as the graph mode (GRAPH.bottom, scales5.png);
// under it the gauge name, the gear right of it. Values in seven-segment
// digits (SevenSegment.jsx).
const DIGITAL = { top: -0.62, labelBaseline: 0.75, labelSize: 0.18, colGap: 0.08, maxHalf: 0.82, minDigit: 0.1, minTitle: 0.13, lineGap: 0.08 }
// Average bold glyph width, em (titles are measured, not rendered, here).
const BOLD_EM = 0.62

// Half-width usable for text spanning [y1, y2] - the face's chord at the
// edge nearest the rim, with a small margin.
const rowHalf = (r, y1, y2) => {
  const y = Math.max(Math.abs(y1), Math.abs(y2))
  return Math.min(r * DIGITAL.maxHalf, Math.sqrt(Math.max(0, (r * 0.9) ** 2 - y ** 2)) * 0.95)
}

// Single column: a title column right-aligned to a shared vertical line,
// the values (seven-segment digits + unit) left-aligned from it; the
// whole block centered in the face. `split` - that line's x.
const singleColumnLayout = (rows, r, maxTitle, maxDigit) => {
  const gap = r * 0.06 // between the title column and the values
  // extra right margin of the title column: the titles move left of the
  // values, the values keep their place (the block is centered without it)
  const titlePad = r * 0.05
  const unitGap = r * 0.06 // value -> unit
  const unitSizeFor = (digitH) => Math.min(digitH * 0.65, r * 0.17)
  const titleW = (row, titleSize) => (row.v.title ?? '').length * titleSize * BOLD_EM
  const valueW = (row, digitH) =>
    sevenSegmentWidth(row.text, digitH) + (row.v.unit ? unitGap + row.v.unit.length * unitSizeFor(digitH) * BOLD_EM : 0)
  const place = (titleSize, digitH) => {
    const T = Math.max(0, ...rows.map((row) => titleW(row, titleSize)))
    const V = Math.max(0, ...rows.map((row) => valueW(row, digitH)))
    const split = -(T + gap + V) / 2 + T + gap / 2
    const fits = rows.every(
      (row) =>
        split - gap / 2 - titlePad - titleW(row, titleSize) >= -row.half && split + gap / 2 + valueW(row, digitH) <= row.half,
    )
    return { split, fits }
  }
  // where a row does not fit the face at its height, the titles give way
  // first (down to DIGITAL.minTitle), then the digits (to DIGITAL.minDigit)
  let titleSize = maxTitle
  let digitH = maxDigit
  let placed = place(titleSize, digitH)
  while (!placed.fits && titleSize > r * DIGITAL.minTitle) {
    titleSize = Math.max(r * DIGITAL.minTitle, titleSize * 0.96)
    placed = place(titleSize, digitH)
  }
  while (!placed.fits && digitH > r * DIGITAL.minDigit) {
    digitH = Math.max(r * DIGITAL.minDigit, digitH * 0.96)
    placed = place(titleSize, digitH)
  }
  // the block (centered, units included) then moves right by half the
  // room left at the right in its tightest row - titles and values sit a
  // bit right of center, no size changes
  const valueLeft = placed.split + gap / 2
  const room = Math.min(...rows.map((row) => row.half - (valueLeft + valueW(row, digitH))))
  const shift = Math.max(0, room) * 0.5
  return {
    titleSize,
    digitH,
    unitSize: unitSizeFor(digitH),
    unitGap,
    titleRight: placed.split - gap / 2 - titlePad + shift,
    valueLeft: valueLeft + shift,
  }
}

const DigitalFace = ({ values, r, label, muted }) => {
  const n = values.length
  const cols = n > 5 ? 2 : 1
  // two columns are too narrow for title and value side by side: the
  // title goes on its own line above the value
  const stacked = cols === 2
  const perCol = Math.ceil(n / cols)
  const top = r * DIGITAL.top
  // the dividing line stays at GRAPH.bottom; the rows end lineGap above it
  const lineY = r * GRAPH.bottom
  const bottom = lineY - r * DIGITAL.lineGap
  const h = (bottom - top) / perCol
  const maxTitle = stacked ? Math.min(h * 0.42, r * 0.16) : Math.min(h * 0.55, r * 0.19)
  const maxDigit = stacked ? Math.min(h * 0.5, r * 0.22) : Math.min(h * 0.68, r * 0.3)
  // every row: its baseline and the face's usable half-width there
  const rows = values.map((v, i) => {
    const col = Math.floor(i / perCol)
    const rowTop = top + (i % perCol) * h
    const baseline = stacked ? rowTop + h * 0.9 : rowTop + h / 2 + maxDigit / 2
    return { v, col, rowTop, baseline, text: formatValue(v), half: rowHalf(r, baseline - maxDigit, baseline) }
  })

  let body
  if (!stacked) {
    const L = singleColumnLayout(rows, r, maxTitle, maxDigit)
    body = rows.map(({ v, text, baseline }) => {
      const digitsW = sevenSegmentWidth(text, L.digitH)
      return (
        <g key={v.key}>
          <text x={L.titleRight} y={baseline} textAnchor="end" fontSize={L.titleSize} fontWeight={600} fill={muted ?? MUTED_TEXT}>
            {v.title}
          </text>
          <SevenSegment text={text} x={L.valueLeft} y={baseline} height={L.digitH} color={valueColor(v, muted)} />
          {v.unit && (
            <text x={L.valueLeft + digitsW + L.unitGap} y={baseline} fontSize={L.unitSize} fontWeight={600} fill={muted ?? MUTED_TEXT}>
              {v.unit}
            </text>
          )}
        </g>
      )
    })
  } else {
    // two columns, title above value; digits one size for all, shrunk
    // until the widest value fits its column (down to DIGITAL.minDigit)
    const unitSize = Math.min(maxDigit * 0.65, r * 0.14)
    const unitWidth = Math.max(0, ...values.map((u) => (u.unit ?? '').length)) * unitSize * BOLD_EM
    const unitGap = unitWidth > 0 ? r * 0.035 : 0
    const placed = rows.map((row) => {
      const left = row.col === 0 ? -row.half : (r * DIGITAL.colGap) / 2
      const right = row.col === 0 ? (-r * DIGITAL.colGap) / 2 : row.half
      return { ...row, left, right, valueRight: right - unitWidth - unitGap }
    })
    let digitH = maxDigit
    for (const row of placed) {
      const fit = (row.valueRight - row.left) / Math.max(sevenSegmentWidth(row.text, 1), 0.01)
      digitH = Math.min(digitH, Math.max(fit, r * DIGITAL.minDigit))
    }
    body = placed.map(({ v, text, rowTop, baseline, left, right, valueRight }) => (
      <g key={v.key}>
        <text x={left} y={rowTop + h * 0.34} fontSize={maxTitle} fontWeight={600} fill={muted ?? MUTED_TEXT}>
          {v.title}
        </text>
        <SevenSegment text={text} x={valueRight} y={baseline} height={digitH} color={valueColor(v, muted)} anchor="end" />
        {v.unit && (
          <text x={right - unitWidth} y={baseline} fontSize={unitSize} fontWeight={600} fill={muted ?? MUTED_TEXT}>
            {v.unit}
          </text>
        )}
      </g>
    ))
  }

  return (
    <g>
      {body}
      <line
        x1={-rowHalf(r, lineY, lineY) / 0.95}
        y1={lineY}
        x2={rowHalf(r, lineY, lineY) / 0.95}
        y2={lineY}
        stroke={INK}
        strokeOpacity={0.25}
        strokeWidth={r * 0.012}
      />
      {label && (
        <text y={r * DIGITAL.labelBaseline} textAnchor="middle" fontSize={r * DIGITAL.labelSize} fontWeight={500} fill={muted ?? INK}>
          {label}
        </text>
      )}
    </g>
  )
}

// --- graph ---------------------------------------------------------------------

const GraphStrip = ({ gaugeId, v, i, top, bottom, r, period, now, muted }) => {
  const [start, end] = periodDomain(period, now)
  // demo shapes or the aquarium's history - seriesSource.jsx; null while loading
  const source = useSeriesSource()
  const series = hasReading(v) ? (source(`${gaugeId}.${v.key}`, v, period, now) ?? []) : []
  const x = (t) => -r + ((t - start) / (end - start)) * 2 * r
  let lo = Math.min(...series.map((p) => p.v))
  let hi = Math.max(...series.map((p) => p.v))
  if (!series.length || v.onoff) {
    // on/off: always the full 0..1 range
    lo = v.limits.min
    hi = v.limits.max
  }
  if (hi - lo < 1e-9) {
    const pad = Math.max(Math.abs(hi) * 0.02, (v.limits.max - v.limits.min) * 0.02, 0.5)
    lo -= pad
    hi += pad
  }
  // min..max fills 90% of the strip: 5% margin top and bottom
  const range = (hi - lo) / 0.9
  const yLo = lo - range * 0.05
  const yHi = hi + range * 0.05
  const y = (val) => bottom - ((val - yLo) / (yHi - yLo)) * (bottom - top)
  const clampY = (val) => Math.min(bottom, Math.max(top, y(val)))
  const runs = v.onoff ? [] : zoneRuns({ ...v.limits, min: Math.min(v.limits.min, yLo), max: Math.max(v.limits.max, yHi) })
  const path = series
    .map((p, k) => {
      const px = x(p.t)
      const py = y(p.v)
      if (k === 0) return `M${px} ${py}`
      return v.steps || v.onoff ? `H${px} V${py}` : `L${px} ${py}`
    })
    .join(' ')
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  return (
    <g>
      {/* opaque, so the face's out-of-range tint stays outside the graphs */}
      <rect x={-r} y={top} width={2 * r} height={bottom - top} fill={GRAPH_BG} />
      {runs.map((run, k) => {
        if (run.zone === 'green') return null
        const y1 = clampY(run.to)
        const y2 = clampY(run.from)
        return y2 - y1 > 0.01 ? (
          <rect key={k} x={-r} y={y1} width={2 * r} height={y2 - y1} fill={muted ?? ZONE_COLORS[run.zone]} opacity={ALARM_TINT_OPACITY} />
        ) : null
      })}
      {period === '2d' && (
        <line x1={x(midnight.getTime())} y1={top} x2={x(midnight.getTime())} y2={bottom} stroke={GRAPH_LINE} strokeOpacity={0.25} strokeWidth={r * 0.012} />
      )}
      {path && v.onoff && (
        // activity: the "on" stretches filled
        <path d={`${path} V${y(0)} H${x(start)} Z`} fill={muted ?? GRAPH_SERIES_COLORS[i]} opacity={0.35} />
      )}
      {path && (
        <path d={path} fill="none" stroke={muted ?? GRAPH_SERIES_COLORS[i]} strokeWidth={r * 0.022} strokeLinejoin="round" strokeLinecap="round" />
      )}
    </g>
  )
}

const GraphFace = ({ gaugeId, values, r, label, muted, period, now, onCyclePeriod }) => {
  const clipId = useId()
  // top kept clear of the rim, where the round face gets too narrow
  const top = r * GRAPH.top
  const bottom = r * GRAPH.bottom
  const gap = r * 0.04
  // strip heights by weight: an on/off activity gets a thin strip
  const weights = values.map((v) => (v.onoff ? ACTIVITY_WEIGHT : 1))
  const unit = (bottom - top - gap * (values.length - 1)) / weights.reduce((a, b) => a + b, 0)
  const stripTops = weights.map((_, i) => top + weights.slice(0, i).reduce((a, b) => a + b * unit + gap, 0))
  const multi = values.length > 1
  // an on/off activity reads with its title: "Heater On". Line length in
  // full-size characters - titles and units are drawn at 0.55 size.
  const lineLength = values.reduce(
    (sum, v) => sum + formatValue(v).length + 0.55 * ((v.onoff ? v.title.length + 1 : 0) + (v.unit ? v.unit.length + 1 : 0)) + 1.5,
    -1.5,
  )
  const valueSize = multi
    ? Math.max(r * 0.1, Math.min(r * GRAPH.valueSize, (r * GRAPH_MULTI.width) / (lineLength * 0.56)))
    : r * GRAPH.valueSize
  const labelSize = r * GRAPH.labelSize
  const periodInfo = PERIODS.find((p) => p.id === period) ?? PERIODS[1]
  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <circle r={r * 0.95} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {values.map((v, i) => (
          <GraphStrip
            key={v.key}
            gaugeId={gaugeId}
            v={v}
            i={i}
            top={stripTops[i]}
            bottom={stripTops[i] + weights[i] * unit}
            r={r}
            period={period}
            now={now}
            muted={muted}
          />
        ))}
      </g>
      <text
        x={multi ? -r * GRAPH_MULTI.shift : 0}
        y={r * (multi ? GRAPH_MULTI.valueBaseline : GRAPH.valueBaseline)}
        textAnchor="middle"
        fontSize={valueSize}
        fontWeight={800}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {values.map((v, i) => (
          <tspan key={v.key} fill={muted ?? (i === 0 ? valueColor(v) : SERIES_COLORS[i])} dx={i > 0 ? r * 0.12 : 0}>
            {v.onoff && (
              <tspan fontSize={valueSize * 0.55} fontWeight={500}>
                {`${v.title} `}
              </tspan>
            )}
            {formatValue(v)}
            <tspan fontSize={valueSize * 0.55} fontWeight={700}>
              {v.unit ? ` ${v.unit}` : ''}
            </tspan>
          </tspan>
        ))}
      </text>
      {label && (
        <text y={r * GRAPH.labelBaseline} textAnchor="middle" fontSize={labelSize} fontWeight={500} fill={muted ?? INK}>
          {label}
        </text>
      )}
      {/* period chip: cycles the period, not the mode */}
      <g
        transform={`translate(${r * 0.42} ${-r * 0.7})`}
        style={{ cursor: 'pointer' }}
        onClick={(e) => {
          e.stopPropagation()
          onCyclePeriod?.()
        }}
      >
        <title>{tr('{{title}} - click for the next period', { title: periodInfo.title })}</title>
        <rect x={-r * 0.14} y={-r * 0.085} width={r * 0.28} height={r * 0.17} rx={r * 0.085} fill="#fff" opacity={0.92} stroke="#c3cad3" strokeWidth={r * 0.012} />
        <text y={r * 0.045} textAnchor="middle" fontSize={r * 0.12} fontWeight={700} fill={MUTED_TEXT}>
          {periodInfo.label}
        </text>
      </g>
    </g>
  )
}

// --- gear ----------------------------------------------------------------------

// Outline cog, 8 teeth, unit radius 1 (scale-config.png).
const COG_PATH = (() => {
  const teeth = 8
  const pts = []
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * 2 * Math.PI
    const w = (Math.PI / teeth) * 0.55
    pts.push(polar(((a - w) * 180) / Math.PI, 0.78), polar(((a - w * 0.7) * 180) / Math.PI, 1))
    pts.push(polar(((a + w * 0.7) * 180) / Math.PI, 1), polar(((a + w) * 180) / Math.PI, 0.78))
  }
  return `M${pts.map(([px, py]) => `${px.toFixed(3)} ${py.toFixed(3)}`).join(' L')} Z`
})()

const Gear = ({ r, onClick, at = GEAR, shift = { x: 0, y: 0 } }) => (
  <g
    transform={`translate(${r * at.x + shift.x} ${r * at.y + shift.y}) scale(${r * GEAR.r})`}
    style={{ cursor: 'pointer' }}
    onClick={(e) => {
      e.stopPropagation()
      onClick?.()
    }}
  >
    <title>{tr('Configure')}</title>
    <circle r={1.3} fill="#fff" opacity={0} />
    <path d={COG_PATH} fill="none" stroke={MUTED_TEXT} strokeWidth={0.16} strokeLinejoin="round" />
    <circle r={0.36} fill="none" stroke={MUTED_TEXT} strokeWidth={0.16} />
  </g>
)

// --- frame ---------------------------------------------------------------------

const SimpleRoundGauge = ({ x, y, r, element, mode = 'analog', period = '2d', modeCount = 1, now, onCycleMode, onCyclePeriod, onConfigure }) => {
  const { state = 'active', label } = element
  const values = valuesForMode(element, mode)
  const shown = state === 'absent' ? values.map((v) => ({ ...v, value: null })) : values
  const muted = state === 'absent' || state === 'inactive' ? STATE_COLORS[state] : null
  const zone = worstZone(shown)
  const isError = state === 'error' || (state === 'active' && zone === 'red')
  // Rim shows the reading's zone: green in range, yellow / red out of it
  // (2026-10-03 - was black in range); muted grey when inactive / absent.
  const rimColor = isError ? RIM_COLORS.red : muted ?? RIM_COLORS[zone]
  // Out of range: a light tint of the zone's color over the face, so it
  // stands out at a glance (2026-10-04).
  const alarm = !muted && (isError || zone !== 'green') ? (isError ? 'red' : zone) : null
  const clickable = modeCount > 1

  return (
    <g
      transform={`translate(${x} ${y})`}
      style={clickable ? { cursor: 'pointer' } : undefined}
      onClick={clickable ? onCycleMode : undefined}
    >
      {clickable && <title>{tr('{{name}} - click to switch the view', { name: element.name })}</title>}
      <circle r={r} fill="#fff" stroke={rimColor} strokeWidth={r * 0.1} />
      {alarm && <circle r={r * 0.95} fill={ZONE_COLORS[alarm]} opacity={ALARM_TINT_OPACITY} />}
      {mode === 'digital' ? (
        <DigitalFace values={shown} r={r} label={label} muted={muted} />
      ) : mode === 'graph' ? (
        <GraphFace
          gaugeId={element.id}
          values={shown}
          r={r}
          label={label}
          muted={muted}
          period={period}
          now={now}
          onCyclePeriod={onCyclePeriod}
        />
      ) : (
        <AnalogFace values={shown} r={r} label={label} muted={muted} hasGear={Boolean(onConfigure)} />
      )}
      {onConfigure && (
        <Gear
          r={r}
          onClick={onConfigure}
          at={mode === 'analog' ? GEAR : GEAR_GRAPH}
          shift={mode === 'analog' ? GEAR_ANALOG_SHIFT : undefined}
        />
      )}
    </g>
  )
}

export default SimpleRoundGauge
