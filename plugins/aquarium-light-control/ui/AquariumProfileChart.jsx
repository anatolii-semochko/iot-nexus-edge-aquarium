import React, { useEffect, useId, useRef, useState } from 'react'

// One universal chart, replacing the three that grew independently
// (CurveViewer/EqualizerEditor in AquariumLightControlPowerCurvesTab.jsx,
// ProgramDiagram in AquariumLightControlProgramsTab.jsx) - 2026-09-14,
// the user's own words: "Дві різні компоненти підтримувати складно...
// зараз додаємо як мінімум третю. Я хочу створити одну універсальну на
// базі вже відполірованої. Використати для нових форм. І замінити нею
// старі." Staged rollout: built here first for the NEW forms (Month/
// Year Profiles' own "Chart coming soon" stubs), pending visual
// approval before Day Curves/Day Profiles get switched over to it too
// (their own current components are intentionally left untouched for
// now - see those files' own history for just how many hand-tuned edge
// cases live in them).
//
// The generalization: every consumer's own X axis is some number of
// discrete UNITS (1440 minutes for a single day, up to 366 days for a
// Year Profile) grouped into fixed-width CELLS (a cell is one curve
// point for a daily chart, one calendar day for a longer one) - the
// user's own clarification: "під розбивкою осі X я мав на увазі -
// розрахунок точок Y" (adapting the X axis just means computing a
// different Y value per cell, not a different rendering algorithm).
// Every cell carries a `totalW` (red line) and optional `plantW`
// (green line, `showPlantLine`) - callers compute whatever those mean
// in their own domain (a curve's raw Watts; a Day Profile's per-
// channel spectrum sum; a Month/Year Profile's resolved child's own
// stored `max_watts`/`plant_wh`) and hand this component a flat array,
// same "dumb renderer, smart caller" split every chart in this plugin
// already used individually.
//
// Y axis: fixed system ceiling (`maxPower`), never auto-scaled to the
// data's own peak - same reasoning CurveViewer/ProgramDiagram already
// each had on their own (comparing REAL levels between templates only
// works if the ceiling never moves). Height is a fixed pixel total
// (`CHART_TOTAL_HEIGHT`), not `* pxPerUnit` like ProgramDiagram used to
// scale it - CurveViewer's own fixed-height convention is simpler and
// already proven not to visibly jump on a container-width change,
// that's the one this unification keeps.
const CHART_TOTAL_HEIGHT = 196
const AXIS_HEIGHT = 14

const hexToRgb = (hex) => {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex ?? '')
  if (!m) return [255, 255, 255]
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
}

// Same zero-aware anchor construction CurveViewer/ProgramDiagram each
// already used - a non-zero cell contributes one anchor at its own
// center (smooth curvature between real values), a zero cell
// contributes two anchors pinned to the baseline at its own exact
// start/end (so a 0W stretch's stroke can be genuinely broken rather
// than drawn as a flat phantom line sitting on the baseline, and a
// smoothed ramp into/out of zero doesn't overshoot past the true
// zero-crossing instant).
function buildAnchors(cells, cellUnits, totalUnits, valueOf, y) {
  const dayAnchors = cells.flatMap((c) => {
    const v = valueOf(c)
    return v === 0
      ? [
          { unit: c.unit, py: y(0), zero: true },
          { unit: c.unit + cellUnits, py: y(0), zero: true },
        ]
      : [{ unit: c.unit + cellUnits / 2, py: y(v), zero: false }]
  })
  if (dayAnchors.length === 0) return []
  const first = dayAnchors[0]
  const last = dayAnchors[dayAnchors.length - 1]
  const wrapped = [{ ...last, unit: last.unit - totalUnits }, ...dayAnchors, { ...first, unit: first.unit + totalUnits }]
  return wrapped.filter((a, i) => i === 0 || a.unit !== wrapped[i - 1].unit || a.py !== wrapped[i - 1].py)
}

// Smooth stroke/fill - quadratic bezier through each anchor's own
// midpoint to its neighbor, breaking the stroke across any run of two-
// or-more consecutive zero anchors (0W is a genuine gap, not a data
// point like any other) while the fill polygon stays one continuous
// shape (its own height is already ~0 during a true 0W stretch).
function buildSmoothPaths(anchors, x, plotBottom, width) {
  if (anchors.length < 2) return { strokePath: '', fillPath: '' }
  const coords = anchors.map((a) => [x(a.unit), a.py])
  let fillPath = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`
  fillPath += ` L ${width},${plotBottom} L 0,${plotBottom} Z`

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
  return { strokePath, fillPath }
}

// Raw (step-function) stroke/fill - a literal staircase through each
// cell's own value, no bezier curvature - same technique ProgramDiagram
// already used for its own Smooth/Raw toggle.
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

/**
 * Universal viewer for every "shape over a time axis" chart in this
 * plugin - see this file's own top-of-file comment for the full
 * "why one component" reasoning and the generalization it's built on.
 *
 * `cells` - array of `{ unit, totalW, plantW? }`, ascending, one entry
 * per grid cell of width `cellUnits`, covering `[0, totalUnits)`.
 * `periods` (optional) - array of `{ start, end }` in the same unit
 * space, for the blue divider lines + `hoveredIndex`'s own yellow
 * highlight (same convention Day Profiles' own diagram already uses).
 * `cellColor` (optional) - `(cell) => cssColor`, renders a color band
 * above the curve (omit entirely for a chart with nothing meaningful
 * to show there, e.g. a bare Day Curve with no channel/spectrum
 * context of its own).
 *
 * `mode="editor"` (phase 2, 2026-09-14 - replacing `EqualizerEditor`)
 * overlays one transparent, vertically-draggable rect per cell on the
 * SAME red-line/fill rendering the viewer already uses - dragging
 * reshapes the live curve directly, rather than switching to a
 * separate bar-per-cell visualization the way `EqualizerEditor` used
 * to. `onCellChange(unit, watts)` fires on every drag step (the
 * caller owns `cells` state, same "dumb renderer" split as
 * everything else here); `onDragChange({ unit, totalW } | null)`
 * mirrors `EqualizerEditor`'s own live "Editing HH:MM: 45.0W" caption
 * hook.
 *
 * `nowUnit` (optional, Control tab's own "current daily template"
 * diagram, 2026-09-15) - a single unit position drawn as a bold yellow
 * vertical line across the full plot height (band included), on top of
 * everything else. A plain marker, not tied to `periods`/`hoveredIndex`
 * at all - unlike those, this isn't about a period's own boundary, just
 * "where in the axis is right now".
 */
const AquariumProfileChart = ({
  totalUnits,
  cellUnits,
  cells,
  maxPower,
  showPlantLine = false,
  cellColor,
  smooth = true,
  periods,
  hoveredIndex,
  formatUnitLabel,
  majorUnits,
  minorCandidates,
  zoom = 1,
  mode = 'viewer',
  onCellChange,
  onDragChange,
  nowUnit,
}) => {
  const svgRef = useRef(null)
  const [dragUnit, setDragUnit] = useState(null)
  const containerRef = useRef(null)
  const [containerWidth, setContainerWidth] = useState(900)
  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    setContainerWidth(el.getBoundingClientRect().width)
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setContainerWidth(entry.contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Plain wheel scroll pans a zoomed-wide chart horizontally - same
  // convenience ProgramDiagram's own zoom already had. Ctrl/Cmd+Scroll
  // is left alone so native page-zoom still works.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    const handleWheel = (e) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      el.scrollLeft += e.deltaY !== 0 ? e.deltaY : e.deltaX
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [])

  const gradientId = useId()
  const clipId = useId()

  const width = containerWidth * zoom
  const pxPerUnit = containerWidth / 600
  const hasBand = Boolean(cellColor)
  const bandHeight = hasBand ? CHART_TOTAL_HEIGHT * 0.24 : 0
  const bandGap = hasBand ? CHART_TOTAL_HEIGHT * 0.02 : 0
  const curveTop = bandHeight + bandGap
  const plotHeight = CHART_TOTAL_HEIGHT - AXIS_HEIGHT
  const curveHeight = plotHeight - curveTop
  const height = CHART_TOTAL_HEIGHT

  const x = (unit) => (unit / totalUnits) * width
  const y = (watts) => curveTop + curveHeight - (Math.min(watts, maxPower) / maxPower) * curveHeight

  const totalAnchors = buildAnchors(cells, cellUnits, totalUnits, (c) => c.totalW, y)
  const totalPaths = smooth
    ? buildSmoothPaths(totalAnchors, x, plotHeight, width)
    : buildRawPaths(cells, cellUnits, (c) => c.totalW, x, y, plotHeight, width)

  const plantAnchors = showPlantLine ? buildAnchors(cells, cellUnits, totalUnits, (c) => c.plantW ?? 0, y) : []
  const plantPaths = showPlantLine
    ? smooth
      ? buildSmoothPaths(plantAnchors, x, plotHeight, width)
      : buildRawPaths(cells, cellUnits, (c) => c.plantW ?? 0, x, y, plotHeight, width)
    : null

  const gradientStops = hasBand
    ? cells.map((c) => ({
        offset: Math.min(Math.max((c.unit + cellUnits / 2) / totalUnits, 0), 1),
        color: cellColor(c),
      }))
    : []

  const minLabelSpacingPx = 50 * pxPerUnit
  // `minorCandidates` (15/30/60/120) and `zoom` (1/2/4/8/16, ProgramsTab's
  // own ZOOM_OPTIONS) are both powers of 2 apart, so a candidate's own
  // pixel spacing lands EXACTLY on `minLabelSpacingPx` at a specific zoom
  // level by design, not just approximately - which means the comparison
  // below is a floating-point equality test in disguise. Binary floating-
  // point division (`candidate / totalUnits`) doesn't represent
  // eighths/twelfths exactly, so that exact-equal case was landing a hair
  // UNDER the threshold in practice and silently falling through to the
  // next (coarser) candidate at every zoom level except 1x (saved only by
  // the `?? last candidate` fallback happening to already agree) and 16x
  // (not a boundary case at all - the finest candidate cleared it with
  // real margin) - found live, AGENTS_TO_DO.md 2026-09-15: "Fit" showed
  // the intended 2h minor lines, but 2x/4x/8x all showed that SAME 2h/1h/
  // 30m spacing one candidate coarser than intended instead of properly
  // halving at each step. `- 1e-6` resolves the tie in favor of the
  // finer candidate the design already intends, with no effect on any
  // genuinely-non-boundary comparison.
  const minorInterval =
    (minorCandidates ?? []).find((candidate) => (candidate / totalUnits) * width >= minLabelSpacingPx - 1e-6) ??
    minorCandidates?.[minorCandidates.length - 1]
  const minorUnits = []
  if (minorInterval) {
    for (let u = minorInterval; u < totalUnits; u += minorInterval) {
      if (!majorUnits.includes(u)) minorUnits.push(u)
    }
  }

  // `periods` must already be in ascending `start` order (every caller's
  // own data model keeps periods sorted by construction) - `hoveredIndex`
  // is a plain positional index into this same array, matching whatever
  // index the caller's own period-row list iterates with.
  const sortedPeriods = periods ?? []
  const hoveredPeriod = hoveredIndex != null ? periods[hoveredIndex] : null
  const periodLineStrokeWidth = 2 * pxPerUnit

  // Editor mode only - inverse of `y(watts)` above, snapped to 0.5W
  // (same granularity `EqualizerEditor` always used). The SVG's own
  // `width`/`height` attributes match its `viewBox` exactly (no CSS
  // scaling), so a client pixel maps 1:1 onto an SVG unit here, same
  // assumption every other pixel-based measurement in this component
  // already relies on.
  const wattsFromClientY = (clientY) => {
    const rect = svgRef.current.getBoundingClientRect()
    const relY = Math.min(Math.max(clientY - rect.top, curveTop), plotHeight)
    return Math.round(((maxPower * (plotHeight - relY)) / curveHeight) * 2) / 2
  }
  const startDrag = (cell, e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragUnit(cell.unit)
    const watts = wattsFromClientY(e.clientY)
    onCellChange(cell.unit, watts)
    onDragChange?.({ unit: cell.unit, totalW: watts })
  }
  const moveDrag = (cell, e) => {
    if (dragUnit !== cell.unit) return
    const watts = wattsFromClientY(e.clientY)
    onCellChange(cell.unit, watts)
    onDragChange?.({ unit: cell.unit, totalW: watts })
  }
  const endDrag = () => {
    setDragUnit(null)
    onDragChange?.(null)
  }

  return (
    <div ref={containerRef} className="mb-1" style={{ width: '100%', overflowX: 'auto' }} title="Scroll to pan">
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ background: '#000', display: 'block' }}
      >
        <defs>
          {hasBand && smooth && (
            <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
              {gradientStops.map((s, i) => (
                <stop key={i} offset={s.offset} stopColor={s.color} />
              ))}
            </linearGradient>
          )}
          <clipPath id={clipId}>
            <rect x={0} y={curveTop} width={width} height={curveHeight} />
          </clipPath>
        </defs>

        {hasBand &&
          (smooth ? (
            <rect x={0} y={0} width={width} height={curveTop} fill={`url(#${gradientId})`} />
          ) : (
            cells.map((c) => (
              <rect
                key={c.unit}
                x={x(c.unit)}
                y={0}
                width={x(c.unit + cellUnits) - x(c.unit)}
                height={curveTop}
                fill={cellColor(c)}
              />
            ))
          ))}
        {hasBand && (
          <line x1={0} y1={curveTop} x2={width} y2={curveTop} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />
        )}
        <line x1={0} y1={plotHeight} x2={width} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />

        {minorUnits.map((u) => (
          <g key={u}>
            <line x1={x(u)} y1={curveTop} x2={x(u)} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />
            <text x={x(u)} y={plotHeight + 11} fontSize={10} fill="#aaa" textAnchor="middle">
              {formatUnitLabel(u)}
            </text>
          </g>
        ))}
        {majorUnits.map((u) => (
          <g key={u}>
            <line x1={x(u)} y1={curveTop} x2={x(u)} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.5} />
            <text
              x={x(u)}
              y={plotHeight + 11}
              fontSize={10}
              fill="#aaa"
              textAnchor={u === 0 ? 'start' : u === totalUnits ? 'end' : 'middle'}
            >
              {formatUnitLabel(u)}
            </text>
          </g>
        ))}

        {sortedPeriods.slice(1).map((p) => (
          <line key={p.start} x1={x(p.start)} y1={curveTop} x2={x(p.start)} y2={plotHeight} stroke="var(--cui-info, blue)" strokeWidth={periodLineStrokeWidth} />
        ))}

        <g clipPath={`url(#${clipId})`}>
          {showPlantLine && plantPaths && (
            <>
              <path d={plantPaths.fillPath} fill="#2eb85c" fillOpacity={0.25} stroke="none" />
              <path d={plantPaths.strokePath} fill="none" stroke="#2eb85c" strokeWidth={2 * pxPerUnit} strokeOpacity={0.9} />
            </>
          )}
          <path d={totalPaths.fillPath} fill="#fff" fillOpacity={0.15} stroke="none" />
          <path d={totalPaths.strokePath} fill="none" stroke="red" strokeWidth={2 * pxPerUnit} strokeOpacity={0.85} />
        </g>

        {hoveredPeriod && (
          <rect
            x={x(hoveredPeriod.start)}
            y={0}
            width={x(hoveredPeriod.end) - x(hoveredPeriod.start)}
            height={plotHeight}
            fill="var(--cui-warning, #ffc107)"
            fillOpacity={0.3}
            style={{ pointerEvents: 'none' }}
          />
        )}

        {mode === 'editor' &&
          cells.map((c) => (
            <rect
              key={c.unit}
              x={x(c.unit)}
              y={curveTop}
              width={x(c.unit + cellUnits) - x(c.unit)}
              height={curveHeight}
              fill="transparent"
              style={{ cursor: 'ns-resize', touchAction: 'none' }}
              onPointerDown={(e) => startDrag(c, e)}
              onPointerMove={(e) => moveDrag(c, e)}
              onPointerUp={endDrag}
            />
          ))}

        {nowUnit != null && (
          <line
            x1={x(nowUnit)}
            y1={0}
            x2={x(nowUnit)}
            y2={plotHeight}
            stroke="#ffeb3b"
            strokeWidth={3}
            style={{ pointerEvents: 'none' }}
          />
        )}
      </svg>
    </div>
  )
}

export { hexToRgb, CHART_TOTAL_HEIGHT }
export default AquariumProfileChart
