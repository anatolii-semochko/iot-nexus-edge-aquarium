import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { NOW_LINE_COLOR, TOTAL_POWER_COLOR, TOTAL_POWER_FILL_OPACITY } from './theme'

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
// (`CURVE_HEIGHT`), not `* pxPerUnit` like ProgramDiagram used to scale
// it - CurveViewer's own fixed-height convention is simpler and already
// proven not to visibly jump on a container-width change, that's the
// one this unification keeps.
//
// Curve and band, two separate stacked `<svg>`s, not one shared height
// split proportionally (2026-09-19 - "вони розділені процентним
// відношенням по висоті... зроби... одною висотою (в константі)") - a
// band-less chart (Day Curves, Week/Month/Year Profiles) used to get a
// TALLER curve than a chart with a band (Day Profiles, Control tab),
// since the banded ones gave up ~26% of the same shared total to the
// band. `CURVE_HEIGHT` is now the one constant every consumer's curve
// gets, band or no band - the value that was already the band-less
// default, so Day Curves/Week/Month/Year Profiles look identical to
// before; `BAND_HEIGHT` is its own independent constant (close to the
// old ~24%-of-196 proportional value, just no longer computed as a
// fraction of anything). No more `bandGap` either - a gap made sense
// splitting one shared canvas, not two already-separate elements
// touching at a shared border (see the `borderBottom` on the band
// `<svg>` below - the "invisible seam... just a border" the user asked
// for).
const CURVE_HEIGHT = 196
const BAND_HEIGHT = 47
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
 * Ignored entirely when `showCurve={false}` (Week/Month/Year Profiles,
 * AGENTS_TO_DO.md 2026-09-21 - at those levels a cell's own value is
 * one flat per-period average, not a real shape, so callers there omit
 * `cells`/`cellUnits`/`maxPower`/`showPlantLine` altogether).
 * `periods` (optional) - array of `{ start, end }` in the same unit
 * space, for the blue divider lines + `hoveredIndex`'s own yellow
 * highlight (same convention Day Profiles' own diagram already uses).
 * `cellColor` (optional) - `(cell) => cssColor`, renders a color band
 * as its own separate `<svg>` above the curve (2026-09-19 - was one
 * shared canvas with the curve, splitting a shared height
 * proportionally; now two stacked elements, each its own fixed height
 * constant, glued together with a border rather than a gap - see
 * `CURVE_HEIGHT`/`BAND_HEIGHT`'s own comment). Omit `cellColor`
 * entirely for a chart with nothing meaningful to show there (e.g. a
 * bare Day Curve with no channel/spectrum context of its own) - no
 * band `<svg>` renders at all, not just an empty one.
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
 * vertical line across the full plot height, on top of everything else
 * - rendered in BOTH the band and curve `<svg>`s when a band exists
 * (same reason `hoveredIndex`'s own highlight is duplicated too - two
 * separate elements now, each needs its own copy for the line to still
 * read as one continuous marker running through the whole chart). A
 * plain marker, not tied to `periods`/`hoveredIndex` at all - unlike
 * those, this isn't about a period's own boundary, just "where in the
 * axis is right now".
 */
const AquariumProfileChart = ({
  totalUnits,
  cellUnits,
  cells,
  maxPower,
  showPlantLine = false,
  // Fix (AGENTS_TO_DO.md 2026-09-21) - Week/Month/Year Profiles' own
  // "curve" was never a real time-of-day shape at that level (one flat
  // `total_wh / 24` average per period, changing only at the SAME
  // boundary the blue `periods` lines already mark) - misleading, not
  // just redundant. `showCurve = false` skips the total/plant path
  // rendering (and the `cells`-driven anchor math feeding it) entirely
  // for those callers, while every axis/gridline/period-line feature
  // below stays untouched - `cells`/`maxPower`/`showPlantLine` become
  // unused and callers now omit them.
  showCurve = true,
  cellColor,
  smooth = true,
  periods,
  hoveredIndex,
  formatUnitLabel,
  majorUnits,
  unlabeledUnits = [],
  minorCandidates,
  zoom = 1,
  mode = 'viewer',
  onCellChange,
  onDragChange,
  nowUnit,
  // Control tab (AGENTS_TO_DO.md 2026-09-27) - the same grey seam line as
  // between band and curve, drawn along the chart's top edge where a
  // caller stacks another block directly above it.
  topSeam = false,
}) => {
  const svgRef = useRef(null)
  const [dragUnit, setDragUnit] = useState(null)
  const containerRef = useRef(null)
  const [containerWidth, setContainerWidth] = useState(900)
  // Fix (AGENTS_TO_DO.md 2026-09-20, "діаграма спочатку малюється, а
  // потім підганяється FIT... видно візуальний стрибок") - `useEffect`
  // runs AFTER the browser has already painted the first frame at the
  // hardcoded 900px fallback, so any container narrower/wider than that
  // visibly snapped to its real width a frame later. `useLayoutEffect`
  // runs synchronously after DOM mutations but BEFORE that paint, so
  // the correct width is already in place by the time anything reaches
  // the screen - same fix either way, just swapping which paint it
  // lands before.
  useLayoutEffect(() => {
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
  const plotHeight = CURVE_HEIGHT - AXIS_HEIGHT
  const height = CURVE_HEIGHT

  const x = (unit) => (unit / totalUnits) * width
  const y = (watts) => plotHeight - (Math.min(watts, maxPower) / maxPower) * plotHeight

  const totalAnchors = showCurve ? buildAnchors(cells, cellUnits, totalUnits, (c) => c.totalW, y) : []
  const totalPaths = !showCurve
    ? { strokePath: '', fillPath: '' }
    : smooth
      ? buildSmoothPaths(totalAnchors, x, plotHeight, width)
      : buildRawPaths(cells, cellUnits, (c) => c.totalW, x, y, plotHeight, width)

  const plantAnchors = showCurve && showPlantLine ? buildAnchors(cells, cellUnits, totalUnits, (c) => c.plantW ?? 0, y) : []
  const plantPaths =
    showCurve && showPlantLine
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
      if (!majorUnits.includes(u) && !unlabeledUnits.includes(u)) minorUnits.push(u)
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
  // (same granularity `EqualizerEditor` always used). `svgRef` is the
  // curve `<svg>` specifically (the band, when present, is its own
  // separate element now) - its own `width`/`height` attributes match
  // its `viewBox` exactly (no CSS scaling), so a client pixel maps 1:1
  // onto an SVG unit here, same assumption every other pixel-based
  // measurement in this component already relies on.
  const wattsFromClientY = (clientY) => {
    const rect = svgRef.current.getBoundingClientRect()
    const relY = Math.min(Math.max(clientY - rect.top, 0), plotHeight)
    return Math.round(((maxPower * (plotHeight - relY)) / plotHeight) * 2) / 2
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

  // Hover-highlight and the `nowUnit` marker used to be one shape each,
  // spanning band+curve in a single shared svg - now that they're two
  // separate elements, both need their own copy of each so the visual
  // effect (a highlight/line running continuously through the whole
  // chart) survives the split unchanged (2026-09-19 - "жовтою заливкою
  // при наведенні... продублювати в обох графіках").
  const hoverHighlight = (blockHeight) =>
    hoveredPeriod && (
      <rect
        x={x(hoveredPeriod.start)}
        y={0}
        width={x(hoveredPeriod.end) - x(hoveredPeriod.start)}
        height={blockHeight}
        fill="var(--cui-warning, #ffc107)"
        fillOpacity={0.3}
        style={{ pointerEvents: 'none' }}
      />
    )
  const seamLine = (y) => (
    <line x1={0} y1={y} x2={width} y2={y} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />
  )
  const nowLine = (blockHeight) =>
    nowUnit != null && (
      <line
        x1={x(nowUnit)}
        y1={0}
        x2={x(nowUnit)}
        y2={blockHeight}
        stroke={NOW_LINE_COLOR}
        strokeWidth={3}
        style={{ pointerEvents: 'none' }}
      />
    )

  return (
    <div
      ref={containerRef}
      className="mb-1"
      // Fix (AGENTS_TO_DO.md 2026-09-20, "розсуваються елементи на
      // сторінці поза діаграмою") - `overflowX: 'auto'` alone clips this
      // container's own PAINTED content correctly, but a wide zoomed
      // `<svg width={...}>` child still contributes its full intrinsic
      // width when an ancestor with auto table-layout (every consumer
      // embeds this inside a `<CTableDataCell colSpan={...}>`) measures
      // preferred column widths - the table's own auto-layout algorithm
      // rebalances how much of its (unchanged) total width each OTHER
      // column gets based on that inflated preferred-width signal, which
      // is what visibly shifted the table's other headers by a few px
      // every time `zoom` changed. `contain: 'layout'` was tried first
      // and measured to have NO effect - CSS containment isn't honored
      // by the table auto-layout sizing algorithm specifically. The
      // `width: '1px'` + `minWidth: '100%'` pair below IS effective
      // (verified via `getBoundingClientRect` before/after a zoom
      // change): an explicit `width` overrides intrinsic/content-based
      // sizing for THIS box's own preferred-width contribution (now
      // reported as ~1px, however wide the zoomed SVG inside actually
      // is), while `minWidth: 100%` still stretches it to fill the real
      // available width at paint time - same trick as the well-known
      // flex-child version, applied here to a table-cell ancestor
      // instead.
      style={{ width: '1px', minWidth: '100%', overflowX: 'auto' }}
      // ДОДАТКОВО (AGENTS_TO_DO.md 2026-09-20) - only true when `zoom`
      // actually makes `width` wider than the container, i.e. panning
      // is genuinely possible; at the default zoom=1 (every Week/
      // Month/Year Profiles chart, and Day Curves/Day Profiles at
      // their own default) the content never overflows, so the title
      // was misleadingly promising a scroll that can't happen.
      title={zoom > 1 ? 'Scroll to pan' : undefined}
    >
      {hasBand && (
        <svg
          width={width}
          height={BAND_HEIGHT}
          viewBox={`0 0 ${width} ${BAND_HEIGHT}`}
          style={{ background: '#000', display: 'block', boxSizing: 'content-box' }}
        >
          <defs>
            {smooth && (
              <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
                {gradientStops.map((s, i) => (
                  <stop key={i} offset={s.offset} stopColor={s.color} />
                ))}
              </linearGradient>
            )}
          </defs>
          {smooth ? (
            <rect x={0} y={0} width={width} height={BAND_HEIGHT} fill={`url(#${gradientId})`} />
          ) : (
            cells.map((c) => (
              <rect
                key={c.unit}
                x={x(c.unit)}
                y={0}
                width={x(c.unit + cellUnits) - x(c.unit)}
                height={BAND_HEIGHT}
                fill={cellColor(c)}
              />
            ))
          )}
          {hoverHighlight(BAND_HEIGHT)}
          {nowLine(BAND_HEIGHT)}
          {topSeam && seamLine(0)}
          {/* The band/curve seam (2026-09-20 fix) - a real SVG line, same
              color/opacity as every other divider/axis line in the curve
              below it, not a CSS `border-bottom`. Two bugs from one cause:
              a CSS border under the app-wide `border-box` reset shrinks
              the rendered content area without shrinking `viewBox`, which
              throws off the 1-unit=1-px mapping this component's own
              coordinate math depends on everywhere - the seam ALSO read
              visibly lighter than intended (a solid border has no
              `strokeOpacity` to match the curve's own 0.3-opacity grid
              lines) AND the two `<svg>`s silently drifted out of x-axis
              alignment by a growing amount toward the right edge (the
              hover-highlight "розходиться справа" report) - `boxSizing:
              content-box` on both svgs is the same defensive fix
              `AquariumPowerCurvePreview.jsx` already established for
              this exact bug class, kept even though nothing here should
              add a border going forward. */}
          {seamLine(BAND_HEIGHT)}
        </svg>
      )}
      <svg
        ref={svgRef}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ background: '#000', display: 'block', boxSizing: 'content-box' }}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={width} height={plotHeight} />
          </clipPath>
        </defs>

        <line x1={0} y1={plotHeight} x2={width} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />

        {minorUnits.map((u) => (
          <g key={u}>
            <line x1={x(u)} y1={0} x2={x(u)} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.3} />
            <text x={x(u)} y={plotHeight + 11} fontSize={10} fill="#aaa" textAnchor="middle">
              {formatUnitLabel(u)}
            </text>
          </g>
        ))}
        {majorUnits.map((u) => (
          <g key={u}>
            <line x1={x(u)} y1={0} x2={x(u)} y2={plotHeight} stroke="var(--cui-border-color, #444)" strokeWidth={pxPerUnit} strokeOpacity={0.5} />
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
        {/* Fix (AGENTS_TO_DO.md 2026-09-20) - reference gridlines with NO
            label, for callers that need more gridlines than can fit
            readable text (Year Profiles' own 12 real calendar-month
            starts - `majorUnits` alone stays sparse/quarterly so its
            own labels stay legible, this fills in the other 8 months as
            plain unlabeled ticks at the SAME real positions the blue
            period lines below use, so the two always agree by
            construction). Excludes anything already in `majorUnits` -
            same position, no point drawing it twice. */}
        {unlabeledUnits
          .filter((u) => !majorUnits.includes(u))
          .map((u) => (
            <line
              key={u}
              x1={x(u)}
              y1={0}
              x2={x(u)}
              y2={plotHeight}
              stroke="var(--cui-border-color, #444)"
              strokeWidth={pxPerUnit}
              strokeOpacity={0.5}
            />
          ))}

        {sortedPeriods.slice(1).map((p) => (
          <line key={p.start} x1={x(p.start)} y1={0} x2={x(p.start)} y2={plotHeight} stroke="var(--cui-info, blue)" strokeWidth={periodLineStrokeWidth} />
        ))}

        {showCurve && (
          <g clipPath={`url(#${clipId})`}>
            {showPlantLine && plantPaths && (
              <>
                <path d={plantPaths.fillPath} fill="#2eb85c" fillOpacity={0.25} stroke="none" />
                <path d={plantPaths.strokePath} fill="none" stroke="#2eb85c" strokeWidth={2 * pxPerUnit} strokeOpacity={0.9} />
              </>
            )}
            <path d={totalPaths.fillPath} fill={TOTAL_POWER_COLOR} fillOpacity={TOTAL_POWER_FILL_OPACITY} stroke="none" />
            <path d={totalPaths.strokePath} fill="none" stroke={TOTAL_POWER_COLOR} strokeWidth={2 * pxPerUnit} strokeOpacity={0.85} />
          </g>
        )}

        {hoverHighlight(plotHeight)}

        {mode === 'editor' &&
          cells.map((c) => (
            <rect
              key={c.unit}
              x={x(c.unit)}
              y={0}
              width={x(c.unit + cellUnits) - x(c.unit)}
              height={plotHeight}
              fill="transparent"
              style={{ cursor: 'ns-resize', touchAction: 'none' }}
              onPointerDown={(e) => startDrag(c, e)}
              onPointerMove={(e) => moveDrag(c, e)}
              onPointerUp={endDrag}
            />
          ))}

        {nowLine(plotHeight)}
        {topSeam && !hasBand && seamLine(0)}
      </svg>
    </div>
  )
}

export { hexToRgb, CURVE_HEIGHT, BAND_HEIGHT }
export default AquariumProfileChart
