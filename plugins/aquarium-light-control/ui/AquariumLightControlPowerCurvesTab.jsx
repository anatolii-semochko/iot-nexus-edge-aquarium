import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  CAlert,
  CButton,
  CFormInput,
  CFormSelect,
  CFormTextarea,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { request } from 'src/api/client'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import DefaultToggle from './DefaultToggle'
import AquariumPowerCurvePreview from './AquariumPowerCurvePreview'

const STEP_OPTIONS = [1, 5, 10, 15, 20, 30, 60]
const MINUTES_PER_DAY = 1440
// Shared by CurveViewer and EqualizerEditor so the two chart modes
// always render at exactly the same total pixel height - without this,
// switching Viewer/Editor shifted everything below the chart, since
// each mode's own natural height differed (AGENTS_TO_DO.md 2026-09-05
// - "скачки змісту сторінки нижче діаграми").
const CHART_TOTAL_HEIGHT = 196

const minuteToHHMM = (minute) => {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const generateGrid = (stepMinutes) => {
  const count = MINUTES_PER_DAY / stepMinutes
  return Array.from({ length: count }, (_, i) => i * stepMinutes)
}

// Evaluates a set of points as a step function (each point's value holds
// until the next point's minute) - the model these curves actually are
// now (AGENTS_TO_DO.md 2026-09-01 clarification: "фіксована кількість
// відрізків залежно від вибраного кроку", NOT a piecewise-linear curve
// through arbitrary points). Wraps past midnight - the last point's
// value holds through to the first point's own minute.
const stepValueAt = (points, minute) => {
  const sorted = [...points].sort((a, b) => a.minute - b.minute)
  let value = sorted[sorted.length - 1]?.powerWatts ?? 0
  for (const p of sorted) {
    if (p.minute <= minute) value = p.powerWatts
    else break
  }
  return value
}

// Resamples any point set onto a fresh even grid for `stepMinutes` -
// used both when the step selector changes (regenerate the curve at the
// new resolution) and defensively when loading a curve that predates
// this dense-grid model (this project's own seeded "Default" curve was
// created with step 3's sparse 2-point model).
const resampleToGrid = (points, stepMinutes) =>
  generateGrid(stepMinutes).map((minute) => ({ minute, powerWatts: stepValueAt(points, minute) }))

// Sum of each segment's power over its own duration - Power(W) x hours
// = Wh directly. Segments are contiguous and cover the full day exactly
// (by construction, `points.length === 1440/stepMinutes`), so this is a
// plain sum, no interpolation/wrap-segment math needed anymore.
const computeTotalWh = (points, stepMinutes) =>
  points.reduce((sum, p) => sum + p.powerWatts * (stepMinutes / 60), 0)

// Smoothed read-only preview (steps 3-4 split, AGENTS_TO_DO.md
// 2026-09-01 - "в режимі в'ювера можемо показати з закругленими
// кутами") - quadratic-bezier-through-midpoints smoothing, a standard
// lightweight technique (no charting library, same approach
// WeatherControlPanel.jsx's own zone diagram already uses). Each
// segment's OWN center (minute + step/2) is treated as its value's true
// time position - two phantom points (last segment shifted a day
// earlier, first segment shifted a day later) give the smoothing
// correct curvature right at the midnight edges, since the curve is
// cyclic (the day repeats), then get clipped back to the visible range.
//
// Axis labels live in a dedicated strip below the plot (`axisHeight`,
// same convention as the Editor's own bars) rather than overlapping the
// bottom of the chart area itself (AGENTS_TO_DO.md 2026-09-04 -
// "можемо винести [лейбли] нижче нульової лінії?").
//
// `maxPower` is the caller's own fixed system ceiling (every enabled
// main channel's own `maxPowerWatts`, summed), NOT auto-scaled to this
// curve's own data - same fixed-scale convention `EqualizerEditor`
// already uses. Auto-scaling per curve made every curve fill the same
// visual height regardless of its real intensity, hiding exactly the
// thing these previews are for: comparing REAL levels between curves,
// not just shapes (AGENTS_TO_DO.md 2026-09-04 - "сенс в цих графіках
// не тільки в кривій, а і в рівнях... потрібно показувати криву без
// адаптації до висоти графіка").
const CurveViewer = ({ points, stepMinutes, maxPower }) => {
  // Real-pixel width, not a CSS percentage - `width` (the viewBox's own
  // width) is set to the container's own measured pixel width directly,
  // so 1 viewBox unit is always exactly 1 real pixel on X, matching the
  // Y axis's own existing 1:1 scale (`height` already equals
  // `CHART_TOTAL_HEIGHT` exactly). The OLD `width="100%"` +
  // `preserveAspectRatio="none"` combination stretched X independently
  // of Y to fill the row responsively while keeping height fixed - a
  // reasonable way to get "responsive width, fixed height," but it also
  // stretched every `<text>` glyph's own WIDTH by that same factor
  // (their height stayed correct, since Y-scale was always 1), making
  // digits visibly wider here than in `ProgramDiagram`/`EqualizerEditor`
  // (AGENTS_TO_DO.md 2026-09-10 - "в Power Curves Preview... цифри
  // ширші... в Power Curves Editor і Programs Preview цифри вужчі").
  // Measuring the container directly (same `ResizeObserver` pattern
  // `ProgramDiagram`/`EqualizerEditor` already use) and using that as a
  // literal pixel `width` gets the same responsive-width/fixed-height
  // behavior with NO axis mismatch, so text renders at its own natural,
  // undistorted proportions - same fix, same reasoning as
  // `ProgramDiagram`'s own 2026-09-10 zoom-selector rewrite.
  // `useLayoutEffect`, not `useEffect` - Editor->Viewer remounts this
  // component fresh each switch (it's a ternary against `EqualizerEditor`,
  // not toggled visibility), so on mount `width` needs its real value
  // BEFORE the browser's first paint, or the switch visibly flashes at
  // the stale default before snapping to the container's real size
  // (AGENTS_TO_DO.md 2026-09-10 - "Editor->Viewer відбувається з
  // блиманнями... відкривається вузенькою, потім... підганяється").
  // `ResizeObserver`'s own callback always fires asynchronously (after
  // paint) regardless of which hook sets it up, so `useLayoutEffect`
  // alone doesn't help without also reading the container's width
  // directly and synchronously here first - the observer then only
  // handles LATER resizes (window resize, etc.), not the initial one.
  // `EqualizerEditor`'s own width never has this problem since it's
  // computed synchronously from `points.length` on the very first
  // render, with no measurement step to wait for.
  const containerRef = useRef(null)
  const [width, setWidth] = useState(900)
  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    setWidth(el.getBoundingClientRect().width)
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setWidth(entry.contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const axisHeight = 14
  const plotHeight = CHART_TOTAL_HEIGHT - axisHeight
  // Same reference-width scaling as `ProgramDiagram`'s own `pxPerUnit`
  // (containerWidth / 600), used only for the curve stroke below - so
  // the red line renders at the same on-screen thickness in both
  // diagrams regardless of container width (AGENTS_TO_DO.md 2026-09-10
  // - "зроби... товщиною 2 пікселя, як в Program Diagram... для
  // уніфікації стилю"). Not applied to anything else here (gridlines,
  // labels) - those weren't part of this request.
  const pxPerUnit = width / 600

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  // Zero maps to the exact bottom edge and maxPower maps to the exact
  // top edge - no padding on either side. Bottom padding was removed
  // earlier (a 0W stretch's fill would otherwise leave a permanently-
  // filled band even during true 0W, AGENTS_TO_DO.md 2026-09-04 - "я
  // бачу... блакитну заливку, так якби там є значення"); top padding
  // had the exact same problem in reverse - a curve genuinely AT the
  // system ceiling (e.g. the "Test" template's own 100% blocks) never
  // actually reached the drawing area's own top edge, always stopping
  // `topPadding` short of it (AGENTS_TO_DO.md 2026-09-04 - "цей графік
  // не дістає до стелі діаграми"). Symmetric fix: no padding on either
  // axis extreme.
  // Clamped to maxPower, same as EqualizerEditor's own `y` below - a
  // stored curve can legitimately hold a value above the CURRENT
  // maxPower (e.g. a main channel was enabled when the curve was made
  // and got disabled since, lowering the system's live ceiling); an
  // unclamped power/maxPower > 1 pushes y negative, and a fill polygon
  // with a vertex above the plot's own top edge can render with a
  // canceled-out (invisible) fill under the nonzero winding rule even
  // though the stroke line looks fine (AGENTS_TO_DO.md 2026-09-10 -
  // "На кроці 30хв зникає заливка під кривою" on the "Test" curve,
  // whose 120W points exceed the current 110W system ceiling).
  const y = (power) => plotHeight - (Math.min(power, maxPower) / maxPower) * plotHeight

  // A non-zero point contributes ONE anchor at its own segment's center
  // (unchanged - nice smooth curvature between real values). A zero
  // point instead contributes TWO anchors, pinned to the baseline at
  // its own segment's exact start and end - so a 0W stretch renders
  // flat across its own true duration, matching the underlying step-
  // function data precisely. Anchoring zero at a single center point
  // (like every other point) let a ramp down from a nonzero neighbor
  // visually overshoot past the true zero-crossing instant, bleeding a
  // sliver of line into the start of the next real 0W segment
  // (AGENTS_TO_DO.md 2026-09-04 - "я бачу коротку синю лінію (не
  // нуль)" right at the start of a curve like "Aquarium Day", whose
  // last point before midnight is a small but non-zero 0.5W).
  const dayAnchors = points.flatMap((p) =>
    p.powerWatts === 0
      ? [
          { minute: p.minute, py: plotHeight, zero: true },
          { minute: p.minute + stepMinutes, py: plotHeight, zero: true },
        ]
      : [{ minute: p.minute + stepMinutes / 2, py: y(p.powerWatts), zero: false }],
  )
  const firstAnchor = dayAnchors[0]
  const lastAnchor = dayAnchors[dayAnchors.length - 1]
  const wrappedAnchors = [
    { ...lastAnchor, minute: lastAnchor.minute - MINUTES_PER_DAY },
    ...dayAnchors,
    { ...firstAnchor, minute: firstAnchor.minute + MINUTES_PER_DAY },
  ]
  // Collapse duplicate boundary anchors from back-to-back 0W points -
  // each contributes its own start/end pair, so consecutive zero
  // segments share an exact duplicate anchor at the shared boundary.
  // Fewer of these redundant zero-length "Q x,y x,y" curve commands
  // avoids a Chrome rasterizer quirk that can drop painting a sliver of
  // otherwise-valid fill at certain zoom levels (AGENTS_TO_DO.md
  // 2026-09-10 - "заливку показувати не хоче, навіть коли масштаб
  // змінюю").
  const anchors = wrappedAnchors.filter(
    (a, i) => i === 0 || a.minute !== wrappedAnchors[i - 1].minute || a.py !== wrappedAnchors[i - 1].py,
  )

  const coords = anchors.map((a) => [x(a.minute), a.py])

  // Fill polygon stays one continuous shape - during a true 0W stretch
  // its own height is already ~0 there (per the baseline fix above), so
  // it needs no gap logic of its own.
  let fillPath = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 1; i < coords.length; i++) {
    const [px, py] = coords[i - 1]
    const [cx, cy] = coords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}`

  // Stroke line breaks during any stretch of two-or-more consecutive
  // zero anchors instead of drawing a flat "phantom" line along the
  // bottom - 0W means the light is genuinely off, not a data point like
  // any other (AGENTS_TO_DO.md 2026-09-04 - "виглядає, що немає даних.
  // Власне так... давай спробуємо приховати"). A segment only gets
  // hidden when BOTH its endpoints are zero anchors, so a ramp up from
  // or down to zero still draws all the way to the zero baseline - only
  // the flat all-off middle disappears, and thanks to the boundary-
  // pinned zero anchors above, it now touches down exactly at the true
  // zero-crossing instant instead of a segment-center approximation.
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

  const majorHours = [0, 6, 12, 18, 24]
  const minorHours = [2, 4, 8, 10, 14, 16, 20, 22]

  return (
    <div ref={containerRef} style={{ width: '100%' }}>
    <svg
      width={width}
      height={CHART_TOTAL_HEIGHT}
      viewBox={`0 0 ${width} ${plotHeight + axisHeight}`}
      // Black background regardless of theme, matching Programs tab's
      // own `ProgramDiagram` (AGENTS_TO_DO.md 2026-09-10 - "приведемо
      // Power Curves до стилів в Programs... чорний фон для редактора і
      // в'ювера") - a fixed black canvas everywhere the curve itself is
      // white, so grid/label colors below are hardcoded rather than
      // theme-variable, same reasoning as that diagram's own comment.
      style={{ background: '#000', display: 'block' }}
      // `width` is a literal pixel value equal to the container's own
      // measured width (see the `ResizeObserver` above), not a CSS
      // percentage - both `width` and the viewBox width are the same
      // number, so the X scale factor is always exactly 1, matching Y
      // (viewBox height already equals `CHART_TOTAL_HEIGHT`). No
      // `preserveAspectRatio` override is needed since both axes are
      // already 1:1 - text and strokes render at their true, undistorted
      // proportions (AGENTS_TO_DO.md 2026-09-10 - "звузити... цифри
      // ширші", same fix as `ProgramDiagram`'s own real-pixel-width
      // rewrite).
      // Clip to the visible day - the phantom wrap points extend past
      // both edges purely to steer the spline's curvature, they're not
      // meant to be seen themselves.
    >
      <clipPath id="curve-viewer-clip">
        <rect x={0} y={0} width={width} height={plotHeight} />
      </clipPath>
      {/* Fill first, gridlines on top of it, curve line on top of
          everything - gridlines drawn UNDER the fill (as in the first
          pass) ended up muted by its own translucency stacking on top,
          making the 2-hour minor lines effectively invisible. */}
      <g clipPath="url(#curve-viewer-clip)">
        {/* Monochrome transparent fill, not the old blue tint (AGENTS_TO_DO.md
            2026-09-10 - "блакитна заливка під кривою... потрібна
            монохромна прозора"), matching the curve line's own white. */}
        <path d={`${fillPath} L ${width},${plotHeight} L 0,${plotHeight} Z`} fill="#fff" fillOpacity={0.15} stroke="none" />
      </g>
      {/* Zero baseline - without it, a stretch at or near 0W (now a
          genuine gap in the line/fill since round 3's own fix) reads as
          simply empty space rather than "the curve is sitting at 0
          here," the same way the vertical hour lines already give a
          reference for the x-axis (AGENTS_TO_DO.md 2026-09-04 - "у нас
          там порожньо"). Same style as the minor vertical ticks. */}
      <line x1={0} y1={plotHeight} x2={width} y2={plotHeight} stroke="var(--cui-border-color)" strokeWidth={1} strokeOpacity={0.3} />
      {/* Gridlines every 2 hours, all labeled now - minor (odd-of-6)
          ticks fainter than the major 6-hour ticks. */}
      {minorHours.map((h) => (
        <g key={h}>
          <line x1={x(h * 60)} y1={0} x2={x(h * 60)} y2={plotHeight} stroke="var(--cui-border-color)" strokeWidth={1} strokeOpacity={0.3} />
          {/* Hardcoded grey, not the theme-variable secondary color
              (AGENTS_TO_DO.md 2026-09-10, matching ProgramDiagram's own
              same fix 2026-09-09) - this chart's background is always
              black regardless of theme, so a theme-variable label color
              can go near-invisible in light mode. */}
          {/* `10`, matching ProgramDiagram's own axis labels exactly
              (AGENTS_TO_DO.md 2026-09-10 - "на prevew Power Curve:
              занизькі... зроби їх однаковими по висоті... з
              гармонічною висотою") - this chart's own Y-axis already
              renders at a literal 1:1 pixel scale (`height` equals
              `CHART_TOTAL_HEIGHT` exactly), so a bare `fontSize` here
              IS its final on-screen size, same as there. */}
          <text x={x(h * 60)} y={plotHeight + 11} fontSize={10} fill="#aaa" textAnchor="middle">
            {h}:00
          </text>
        </g>
      ))}
      {majorHours.map((h) => (
        <g key={h}>
          <line x1={x(h * 60)} y1={0} x2={x(h * 60)} y2={plotHeight} stroke="var(--cui-border-color)" strokeWidth={1} strokeOpacity={0.5} />
          <text
            x={x(h * 60)}
            y={plotHeight + 11}
            fontSize={10}
            fill="#aaa"
            textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}
          >
            {h}:00
          </text>
        </g>
      ))}
      <g clipPath="url(#curve-viewer-clip)">
        {/* Red, bold - not the theme primary color (AGENTS_TO_DO.md
            2026-09-10 - "змінюємо всюди колір білої жирної кривої
            потужності на червоний"), matching ProgramDiagram's own curve
            line exactly. */}
        <path d={strokePath} fill="none" stroke="red" strokeWidth={2 * pxPerUnit} strokeOpacity={0.85} />
      </g>
    </svg>
    </div>
  )
}

// Draggable equalizer editor (AGENTS_TO_DO.md 2026-09-01 - "Хотілось би
// мати можливість кожну точку тягнути вверх-вниз, як на еквалайзері" /
// "еквалайзер-редактор в широкому блоці з горизонтальним скролінгом в
// парент блоці") - fixed-width bars (not percentage/viewBox-scaled like
// the viewer - at up to 1440 bars (the 1min step, AGENTS_TO_DO.md
// 2026-09-10) this is meant to overflow and scroll, not compress to
// fit), one drag target per segment. Vertical drag range
// is 0..maxPower, `maxPower` fixed (not auto-scaled to current data) so
// the scale doesn't shift under the user's cursor mid-drag - the sum of
// every enabled main channel's own `maxPowerWatts` (the system's real
// physical ceiling) is what the caller passes in.
//
// Width behavior (AGENTS_TO_DO.md 2026-09-04 polish round - "розтягнути
// на всю ширину блоку, якщо редактор вужчий, і скролити, якщо ширший"):
// `naturalWidth` (bar count x each bar's own pixel width) is the SVG's
// own viewBox unit width; CSS width is `max(100%, naturalWidth px)` -
// whichever is larger wins, so a coarse step (few wide bars, e.g. 60min
// -> 24 bars) stretches to fill the row, while a fine step (many bars,
// e.g. 1min -> 1440 bars) keeps its natural pixel width and scrolls
// inside the wrapping `overflow-x: auto` div instead of inflating it.
// `preserveAspectRatio="none"` lets that horizontal scale apply
// independently of the (always 1:1) vertical scale, so drag math stays
// exact - `getBoundingClientRect()` reports the true on-screen box in
// either case, and only the vertical axis is used for the Y -> Watts
// conversion.
const EqualizerEditor = ({ points, stepMinutes, maxPower, onChange, onDragChange }) => {
  const barWidth = 18
  const gap = 3
  const axisHeight = 16
  const height = CHART_TOTAL_HEIGHT - axisHeight
  const naturalWidth = points.length * (barWidth + gap)
  const svgRef = useRef(null)
  const [dragIndex, setDragIndex] = useState(null)

  // Pick the tightest "nice" clock interval (AGENTS_TO_DO.md 2026-09-04
  // - "розрахуй оптимальну кількість для кожного кроку") whose per-label
  // raw-unit spacing still clears a legibility floor - scales BOTH ways:
  // a coarse 60min step (1 bar/hour) thins out to every 2 hours (as
  // before - one bar's own `barWidth+gap` is narrower than a "HH:MM"
  // string needs), while a fine 5-15min step has bars to spare and gets
  // MORE labels than just the hour marks (e.g. 5min -> every 15min).
  // `candidate % stepMinutes === 0` keeps every label aligned exactly on
  // a real grid point. Already generalizes correctly to the 1min step
  // added 2026-09-10 ("не забудь за адаптацію кроків часової сітки")
  // with no changes needed here - `15` is still the first candidate that
  // clears `minLabelSpacing` (15 bars x 21px = 315px), so a 1min curve
  // still gets one label every 15 minutes rather than one per bar.
  const minLabelSpacing = 40
  const labelIntervalMinutes =
    [15, 30, 60, 120, 240].find(
      (candidate) => candidate % stepMinutes === 0 && (candidate / stepMinutes) * (barWidth + gap) >= minLabelSpacing,
    ) ?? 240

  const y = (power) => height - (Math.min(power, maxPower) / maxPower) * height
  const powerFromClientY = (clientY) => {
    const rect = svgRef.current.getBoundingClientRect()
    const relY = Math.min(Math.max(clientY - rect.top, 0), height)
    return Math.round((((height - relY) / height) * maxPower) * 2) / 2
  }

  const startDrag = (i, e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragIndex(i)
    const watts = powerFromClientY(e.clientY)
    onChange(i, watts)
    onDragChange?.({ minute: points[i].minute, powerWatts: watts })
  }
  const moveDrag = (i, e) => {
    if (dragIndex !== i) return
    const watts = powerFromClientY(e.clientY)
    onChange(i, watts)
    onDragChange?.({ minute: points[i].minute, powerWatts: watts })
  }
  const endDrag = () => {
    setDragIndex(null)
    onDragChange?.(null)
  }

  return (
    // Black background matching CurveViewer/ProgramDiagram (AGENTS_TO_DO.md
    // 2026-09-10).
    <div style={{ width: '100%', overflowX: 'auto', background: '#000' }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${naturalWidth} ${height + axisHeight}`}
        preserveAspectRatio="none"
        style={{ display: 'block', width: `max(100%, ${naturalWidth}px)`, height: height + axisHeight }}
      >
        {points.map((p, i) => {
          const showLabel = p.minute % labelIntervalMinutes === 0
          const bx = i * (barWidth + gap)
          return (
            <g key={p.minute}>
              {showLabel && (
                <text x={bx} y={height + 12} fontSize={9} fill="#aaa">
                  {minuteToHHMM(p.minute)}
                </text>
              )}
              {/* Monochrome light bars, not the theme primary color
                  (AGENTS_TO_DO.md 2026-09-10 - "в редакторі бігунки
                  повинні бути теж монохромні світлі") - brighter while
                  being dragged, same white the curve line itself uses. */}
              <rect
                x={bx}
                y={y(p.powerWatts)}
                width={barWidth}
                height={height - y(p.powerWatts)}
                rx={2}
                fill="#fff"
                fillOpacity={dragIndex === i ? 0.9 : 0.55}
                style={{ pointerEvents: 'none' }}
              />
              <rect
                x={bx}
                y={0}
                width={barWidth}
                height={height}
                fill="transparent"
                style={{ cursor: 'ns-resize', touchAction: 'none' }}
                onPointerDown={(e) => startDrag(i, e)}
                onPointerMove={(e) => moveDrag(i, e)}
                onPointerUp={endDrag}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}

const emptyDraft = () => ({
  name: '',
  description: '',
  stepMinutes: 30,
  points: generateGrid(30).map((minute) => ({ minute, powerWatts: 0 })),
  calcMethod: 'raw',
  mode: 'viewer',
})

const draftFromRow = (c) => ({
  name: c.name,
  description: c.description ?? '',
  stepMinutes: c.step_minutes,
  points: resampleToGrid(c.points, c.step_minutes),
  calcMethod: c.calc_method,
  mode: 'viewer',
})

// "Power Curves" tab ("Часово-Рівневий темплейт", AGENTS_TO_DO.md
// 2026-09-01 Light Program Editor roadmap) - one of the three "flagship"
// editors (Light Profiles / Power Curves / Programs), planned for reuse
// on the Dashboard later, so this one gets real design attention rather
// than a bare CRUD form. Points are a fixed-size, evenly-spaced array
// (`length === 1440/stepMinutes`, "Максимум 24*60/5=288 відрізків.
// Мінімум - 24" - the user's own words, though the max grew to
// 24*60/1=1440 once a 1min step was added, AGENTS_TO_DO.md 2026-09-10
// - "Додай до кроків Power Curves крок 1хв") - an equalizer's worth of
// bands, not arbitrary freeform points. Changing the step resamples the curve
// via `resampleToGrid` (reads the OLD data as a step function, samples
// it onto the new grid) - existing shape survives a resolution change.
//
// No Plant/Total Wh breakdown here (an earlier pass had one, wired to a
// "preview against a Light Profile" hack) - correctly walked back:
// %Plant genuinely needs to know which Light Profile is active when,
// and a standalone Power Curve has no such notion until a Program
// exists to pair the two. Total Wh stays - it's self-contained, no
// Light Profile needed.
//
// Table-with-expandable-rows redesign (AGENTS_TO_DO.md 2026-09-04) -
// same per-row `drafts` (keyed by id) pattern as
// AquariumLightControlTemplatesTab.jsx, so more than one curve can be
// mid-edit at once; the expanded row is this same Viewer/Editor pair,
// just full width instead of in a side column.
const AquariumLightControlPowerCurvesTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [curves, setCurves] = useState(null)
  const [programs, setPrograms] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  // { id, minute, powerWatts } | null - which row's Equalizer is
  // currently being dragged, lifted up here (rather than kept as local
  // state inside EqualizerEditor) so the value can be shown in the
  // fixed header row next to "Total:" instead of a block that appears/
  // disappears below the chart, shifting Save/Cancel up and down under
  // the cursor (AGENTS_TO_DO.md 2026-09-04 - "все знизу скаче вниз-
  // вверх"). Single shared slot is fine - only one row can be dragged
  // at a time - tagged with `id` so each row's own header only reacts
  // to its own drag.
  const [dragInfo, setDragInfo] = useState(null)

  const reload = () =>
    request('/power-curves')
      .then(setCurves)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/light-programs').then(setPrograms)
  }, [])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - proactive UI half of the guards api.ts
  // already enforces server-side.
  const deleteBlockReason = (c) => {
    if (c.is_default) return 'Cannot delete the default power curve - set a different default first'
    if (curves.length <= 1) return 'Cannot delete the last remaining power curve'
    const usedBy = programs?.find((p) => p.power_curve_id === c.id)
    if (usedBy) return `Used by Program "${usedBy.name}" - assign it a different curve first`
    return null
  }

  const startNew = () => {
    setCreating(true)
    setDrafts((d) => ({ ...d, new: emptyDraft() }))
    setExpandedIds((ids) => [...ids, 'new'])
  }

  const cancelNew = () => {
    setCreating(false)
    setExpandedIds((ids) => ids.filter((id) => id !== 'new'))
  }

  const toggleRow = (c) => {
    if (!isExpanded(c.id)) {
      setDrafts((d) => ({ ...d, [c.id]: draftFromRow(c) }))
    }
    toggleOne(c.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const changeStep = (id, stepMinutes) => {
    const draft = drafts[id]
    updateDraft(id, { stepMinutes, points: resampleToGrid(draft.points, stepMinutes) })
  }

  const updatePointPower = (id, i, powerWatts) => {
    const draft = drafts[id]
    updateDraft(id, { points: draft.points.map((p, idx) => (idx === i ? { ...p, powerWatts } : p)) })
  }

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    const { mode, ...body } = drafts[id]
    try {
      if (id === 'new') {
        await request('/power-curves', { method: 'POST', body: JSON.stringify(body) })
        cancelNew()
      } else {
        await request(`/power-curves/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
        toggleOne(id)
      }
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/power-curves/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const setDefault = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/power-curves/${id}/set-default`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  if (!curves || !programs) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    const totalWh = computeTotalWh(draft.points, draft.stepMinutes)
    return (
      <div className="py-1 px-2">
        <div className="mb-2 d-flex align-items-center gap-2">
          <CFormInput
            size="sm"
            className="flex-grow-1"
            placeholder={'Name'}
            value={draft.name}
            onChange={(e) => updateDraft(id, { name: e.target.value })}
          />
          <span className="text-body-secondary small text-nowrap">Step:</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={draft.stepMinutes}
            onChange={(e) => changeStep(id, Number(e.target.value))}
          >
            {STEP_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </CFormSelect>
          <span className="text-body-secondary small text-nowrap">Calc:</span>
          <CFormSelect
            size="sm"
            style={{ width: 'auto' }}
            value={draft.calcMethod}
            onChange={(e) => updateDraft(id, { calcMethod: e.target.value })}
          >
            <option value="raw">Raw</option>
            <option value="smooth">Smooth</option>
          </CFormSelect>
          <div className="btn-group">
            <CButton
              size="sm"
              color="secondary"
              variant={draft.mode === 'viewer' ? undefined : 'outline'}
              onClick={() => updateDraft(id, { mode: 'viewer' })}
            >
              Viewer
            </CButton>
            <CButton
              size="sm"
              color="secondary"
              variant={draft.mode === 'editor' ? undefined : 'outline'}
              onClick={() => updateDraft(id, { mode: 'editor' })}
            >
              Editor
            </CButton>
          </div>
        </div>

        <CFormTextarea
          className="mb-2"
          size="sm"
          rows={2}
          placeholder="Description"
          value={draft.description}
          onChange={(e) => updateDraft(id, { description: e.target.value })}
        />

        {draft.mode === 'viewer' ? (
          <CurveViewer points={draft.points} stepMinutes={draft.stepMinutes} maxPower={maxPower} />
        ) : (
          <EqualizerEditor
            points={draft.points}
            stepMinutes={draft.stepMinutes}
            maxPower={maxPower}
            onChange={(i, watts) => updatePointPower(id, i, watts)}
            onDragChange={(info) => setDragInfo(info ? { id, ...info } : null)}
          />
        )}

        <div className="d-flex justify-content-end align-items-center gap-3 mt-2 mb-1">
          {dragInfo?.id === id && (
            <span className="text-body-secondary small">
              Editing {minuteToHHMM(dragInfo.minute)}: <span style={{ fontWeight: 600 }}>{dragInfo.powerWatts.toFixed(1)}W</span>
            </span>
          )}
          <span className="text-body-secondary small">
            Total: <span style={{ fontWeight: 600 }}>{totalWh.toFixed(0)}Wh</span>
          </span>
          <CButton size="sm" color="success" disabled={busyId === id} onClick={() => save(id)}>
            Save
          </CButton>
          <CButton
            size="sm"
            variant="outline"
            color="secondary"
            disabled={busyId === id}
            onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
          >
            Cancel
          </CButton>
        </div>
      </div>
    )
  }

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable responsive className="table-no-last-border mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell>Name</CTableHeaderCell>
            <CTableHeaderCell>Description</CTableHeaderCell>
            <CTableHeaderCell>Preview</CTableHeaderCell>
            <CTableHeaderCell>Max</CTableHeaderCell>
            <CTableHeaderCell>Total</CTableHeaderCell>
            <CTableHeaderCell className="text-end">
              <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
                Create
              </CButton>
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={6} className="text-body-secondary small border-bottom-0">
                  New power curve
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={6} className="p-0">
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor('new')}</div>
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {curves.map((c) => {
            const noBorderWhenExpanded = isExpanded(c.id) ? 'border-bottom-0' : undefined
            return (
            <React.Fragment key={c.id}>
              <CTableRow>
                <CTableDataCell className={noBorderWhenExpanded}>{c.name}</CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <div
                    style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={c.description || ''}
                  >
                    {c.description}
                  </div>
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <AquariumPowerCurvePreview curve={c} maxPower={maxPower} />
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>{Math.max(...c.points.map((p) => p.powerWatts), 0).toFixed(1)}W</CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  {computeTotalWh(resampleToGrid(c.points, c.step_minutes), c.step_minutes).toFixed(0)}Wh
                </CTableDataCell>
                <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                  <div className="d-flex justify-content-end gap-1">
                    <DefaultToggle active={c.is_default} disabled={busyId === c.id} onClick={() => setDefault(c.id)} />
                    <ConfirmDeleteButton
                      itemLabel={c.name}
                      disabled={busyId === c.id || Boolean(deleteBlockReason(c))}
                      title={deleteBlockReason(c) ?? undefined}
                      onConfirm={() => remove(c.id)}
                    />
                    <ExpandToggleButton expanded={isExpanded(c.id)} onClick={() => toggleRow(c)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(c.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={6} className="p-0">
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor(c.id)}</div>
                  </CTableDataCell>
                </CTableRow>
              )}
            </React.Fragment>
            )
          })}
        </CTableBody>
      </CTable>
    </div>
  )
}

export default AquariumLightControlPowerCurvesTab
