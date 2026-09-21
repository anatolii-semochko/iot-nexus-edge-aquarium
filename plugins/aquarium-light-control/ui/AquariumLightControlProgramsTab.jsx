import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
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
import { cilArrowBottom, cilArrowTop, cilTrash } from '@coreui/icons'
import { request } from 'src/api/client'
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import IconButton from 'src/components/IconButton'
import { useExpandableRows } from 'src/hooks/useExpandableRows'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import DefaultToggle from './DefaultToggle'
import AquariumProgramPreview from './AquariumProgramPreview'

const MINUTES_PER_DAY = 1440
// Program-only editing granularity for the period table below the
// diagram - independent of the selected Power Curve's own step_minutes
// (that one governs the curve's data resolution; this one is purely a
// UI affordance for how coarsely period boundaries snap/move) -
// deliberately not persisted server-side, same "UI-only field stripped
// before save" precedent as this project's own Power Curves tab
// (`mode: 'viewer'/'editor'`).
const STEP_OPTIONS = [1, 2, 5, 10, 15, 20, 30, 60]
// A discrete zoom selector, not the continuous Ctrl+Scroll gesture this
// diagram had before (AGENTS_TO_DO.md 2026-09-10 - "У нас погано
// зумиться діаграма Program. Вона розтягується разом з текстами і
// товщиною вертикальних ліній"): the old approach rendered the SVG's
// own viewBox at a FIXED abstract width (600) then stretched it to a
// variable CSS pixel width via `preserveAspectRatio="none"`, so every
// stroke width and font size specified in that abstract coordinate
// space grew (unevenly - X and Y scaled independently) as zoom
// increased, and only the period-boundary lines had a manual per-
// element correction for it. The new approach removes the abstract/
// stretched distinction entirely - the viewBox width IS the real CSS
// pixel width at every zoom level (`width = containerWidth * zoom`,
// same formula the old code used, just no longer decoupled from the
// rendered size), so 1 viewBox unit is always exactly 1 real pixel on
// both axes and nothing needs manual compensation, matching
// `AquariumLightControlPowerCurvesTab.jsx`'s own `EqualizerEditor`
// convention (fixed-pixel dimensions, more/wider content scrolls
// instead of stretching). `1` reproduces "fits the block, no scroll"
// exactly as before.
const ZOOM_OPTIONS = [1, 2, 4, 8, 16]

const minuteToHHMM = (minute) => {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const roundToStep = (minute, step) => Math.round(minute / step) * step

// Press-and-hold spinner behavior: a quick click steps once, holding
// past HOLD_DELAY_MS auto-repeats every REPEAT_INTERVAL_MS until
// released - AGENTS_TO_DO.md 2026-09-10 ("додай авто інкремент/
// декремент для затиснутих... кнопочок"), same convention as core's
// own `NumericStepper.jsx` (Dev Simulator's +/- stepper).
const HOLD_DELAY_MS = 1000
const REPEAT_INTERVAL_MS = 50

// A period's own editable Start time - "-"/time-input/"+", split out
// as its own component (rather than inline JSX in `renderPeriodRow`)
// specifically so the hold-repeat timers below can live in real React
// state/refs: `renderPeriodRow` itself is a plain function called 0-N
// times per render for whichever periods exist, not a component, so
// hooks can't live directly inside it (same reason `hoveredPeriod`
// state lives on the top-level component instead - Rules of Hooks).
//
// `onChange` is the parent's own `setPeriodBoundary` call - a
// synchronous local draft-state update, not a network round trip like
// `NumericStepper`'s own `onCommit` can be, but a `runningMinuteRef` is
// still needed for the same reason that component has one: the
// `setInterval` callback below is created ONCE (inside `startHold`) and
// keeps running unchanged for the whole hold - it closes over whatever
// `minute` was at that instant, not whatever it becomes after each of
// its own commits, so without a ref every tick would recompute the same
// "one step past the ORIGINAL value" instead of accumulating. The ref
// is updated immediately inside `doStep` (so consecutive ticks within
// one hold add up correctly) and re-synced from the real prop whenever
// it changes (so a clamp imposed by `moveBoundary` upstream - e.g. a
// neighbor period hit its own minimum length - is reflected on the next
// tick instead of the hold silently drifting past it).
//
// A native `<input type="time">`'s displayed format (12h with AM/PM vs
// 24h) follows the BROWSER's own UI locale, not the page's or even the
// element's own `lang` attribute in Chromium - confirmed live (2026-09-
// 10, "Прибери AM/PM. Бажаний формат 00:00-24:00"): setting `lang="uk-
// UA"` on the input had no effect, still AM/PM. Since there's no
// portable way to force a native time picker's own format regardless of
// the browser/OS locale it's running under, this is a plain validated
// text field instead - guarantees the exact "00:00" format everywhere,
// independent of any locale setting. Same local-edit-buffer/commit-on-
// blur pattern as `NumericStepper.jsx`'s own `editable` mode: typing
// doesn't touch the draft until a valid `HH:MM` is committed (blur or
// Enter); anything else reverts the display back to the live value.
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

const PeriodStartInput = ({ minute, step, onChange }) => {
  const [text, setText] = useState(() => minuteToHHMM(minute))
  // Re-syncs the displayed text whenever `minute` changes from OUTSIDE
  // this input's own edit (the +/- buttons, or another period's own
  // edit shifting this boundary) - set directly during render, React's
  // own documented "adjust state when a prop changes" pattern (same as
  // `NumericStepper.jsx`'s own `text`/`syncedCurrent` pair).
  const [syncedMinute, setSyncedMinute] = useState(minute)
  if (minute !== syncedMinute) {
    setSyncedMinute(minute)
    setText(minuteToHHMM(minute))
  }

  const commitText = () => {
    const match = TIME_PATTERN.exec(text.trim())
    if (!match) {
      setText(minuteToHHMM(minute))
      return
    }
    const rounded = roundToStep(Number(match[1]) * 60 + Number(match[2]), step)
    setText(minuteToHHMM(rounded))
    if (rounded !== minute) onChange(rounded)
  }

  const runningMinuteRef = useRef(minute)
  useEffect(() => {
    runningMinuteRef.current = minute
  }, [minute])

  const holdTimeoutRef = useRef(null)
  const repeatIntervalRef = useRef(null)
  const didAutoRepeatRef = useRef(false)

  const stopHold = () => {
    clearTimeout(holdTimeoutRef.current)
    clearInterval(repeatIntervalRef.current)
    holdTimeoutRef.current = null
    repeatIntervalRef.current = null
  }
  useEffect(() => stopHold, [])
  useEffect(() => {
    window.addEventListener('pointerup', stopHold)
    window.addEventListener('pointercancel', stopHold)
    return () => {
      window.removeEventListener('pointerup', stopHold)
      window.removeEventListener('pointercancel', stopHold)
    }
  }, [])

  const doStep = (direction) => {
    const next = runningMinuteRef.current + direction * step
    runningMinuteRef.current = next
    onChange(next)
  }

  const startHold = (direction) => {
    stopHold()
    didAutoRepeatRef.current = false
    holdTimeoutRef.current = setTimeout(() => {
      didAutoRepeatRef.current = true
      doStep(direction)
      repeatIntervalRef.current = setInterval(() => doStep(direction), REPEAT_INTERVAL_MS)
    }, HOLD_DELAY_MS)
  }

  const handleClick = (direction) => {
    if (didAutoRepeatRef.current) {
      didAutoRepeatRef.current = false
      return
    }
    doStep(direction)
  }

  return (
    <div className="d-flex align-items-center gap-1">
      <CButton
        size="sm"
        variant="outline"
        color="secondary"
        onPointerDown={() => startHold(-1)}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onClick={() => handleClick(-1)}
      >
        -
      </CButton>
      <CFormInput
        type="text"
        inputMode="numeric"
        size="sm"
        style={{ width: 56 }}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <CButton
        size="sm"
        variant="outline"
        color="secondary"
        onPointerDown={() => startHold(1)}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onClick={() => handleClick(1)}
      >
        +
      </CButton>
    </div>
  )
}

// Moves boundary `i` (the shared edge between periods[i-1] and
// periods[i]) to `value`, clamped so neither neighbor drops below
// `minDuration` - the AGENTS_TO_DO.md Q&A's own "мінімальна тривалість
// періоду... не менше кроку сітки Power Curves" rule. `i` ranges 1..
// periods.length-1 (boundary 0 is always minute 0, boundary N is always
// 1440 - the day's own fixed edges, per "День повністю заповнений
// періодами", never independently editable).
const moveBoundary = (periods, i, value, minDuration) => {
  const lowerLimit = periods[i - 1].start + minDuration
  const upperLimit = periods[i].end - minDuration
  const clamped = Math.min(Math.max(value, lowerLimit), upperLimit)
  return periods.map((p, idx) => {
    if (idx === i - 1) return { ...p, end: clamped }
    if (idx === i) return { ...p, start: clamped }
    return p
  })
}

const periodAtMinute = (periods, minute) =>
  periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1]

// Per-channel Watts at a given curve cell, given whichever period's
// Light Profile is active at that moment - same formula process.ts's
// own main-channel loop already uses (`targetW = spectrumPercent/100 *
// basePower`), with the Power Curve's own instantaneous value standing
// in for "basePower" (this project's own architecture decision, step 2:
// a curve says "how much power total right now", the active profile
// says "how that splits across channels").
const channelWattsAtCell = (period, profilesById, mainChannels, curvePowerAtCell) => {
  const profile = period.lightProfileId != null ? profilesById[period.lightProfileId] : null
  return mainChannels.map((ch, i) => {
    if (!ch.enabled || !profile) return 0
    const spectrum = profile.channel_spectrum?.[i] ?? 0
    return (spectrum / 100) * curvePowerAtCell
  })
}

const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Color/brightness formula: "screen blend" (AGENTS_TO_DO.md 2026-09-07,
// ported into this file 2026-09-08 - "Ми сьогодні мали таку саму
// проблему в Light Profiles Preview - подивись, як її вирішили"), the
// standard technique for combining several LIGHT sources (as opposed to
// paint/pigment) - per RGB component, `1 - Π(1 - alpha_i * colorNorm_i)`
// across every enabled channel, where `alpha_i` is that channel's own
// Watts relative to ITS OWN `maxPowerWatts` (not a shared reference).
// This file's own gradient band used a plain additive sum until now,
// which clips to white too fast for a mid-power dip to read as any
// visible change once several channels are already moderately loaded -
// exactly the bug caught live on the "Test" program's own midday power
// dip not showing up at all in the band, even though the curve itself
// clearly dips. See `AquariumLightProfilePreview.jsx`'s own doc comment
// for the full history of the two earlier, less-satisfying formulas
// (weighted-average hue, plain additive) this one replaced there first.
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

// Sum of every channel's own Watts across the whole day, cell by cell -
// "Total" now means the REAL commanded total (sum of per-channel
// targets, matching process.ts's own `totalPowerW`), not just the
// curve's raw value - those differ whenever a Light Profile's spectrum
// percentages don't happen to sum to 100. Plant Wh is the same sum
// restricted to `isPlant` channels - finally computable now that a
// Program pairs a Power Curve with a real per-period Light Profile
// (AGENTS_TO_DO.md's own long-deferred note, steps 3-4/5 entries).
const computeProgramMetrics = (periods, curve, mainChannels, profilesById) => {
  if (!curve) return { totalWh: 0, plantWh: 0 }
  const hours = curve.step_minutes / 60
  let totalWh = 0
  let plantWh = 0
  curve.points.forEach((point) => {
    const period = periodAtMinute(periods, point.minute)
    const watts = channelWattsAtCell(period, profilesById, mainChannels, point.powerWatts)
    mainChannels.forEach((ch, i) => {
      totalWh += watts[i] * hours
      if (ch.isPlant) plantWh += watts[i] * hours
    })
  })
  return { totalWh, plantWh }
}

// The Program's own daily diagram ("Візуалізація добової блок-
// діаграми", AGENTS_TO_DO.md 2026-09-01 Light Program Editor roadmap
// step 7) - three layers over the same 0-1440 horizontal axis:
// 1. A colored band, a single SVG gradient smoothly interpolated across
//    every Power Curve grid cell's own additive-mixed color per
//    `mixCellColor` above - "Діаграма підсвічується градуально по
//    горизонталі очікуваним кольором і яскравістю" was the original
//    spec (archive-development's own 2026-08-31 Q&A: "градієнтом
//    кольору/яскравості"), but an earlier round rendered one flat-
//    filled rect per cell instead, reading as coarse hard-edged blocks
//    rather than a real gradient (AGENTS_TO_DO.md 2026-09-07 - "дуже
//    груба градація з малою роздільчою здатністю візуально") - see the
//    gradient-stop construction below for the actual fix. Fixed at 30%
//    of the plot height, the curve line's own clip area gets the
//    remaining 70% (AGENTS_TO_DO.md 2026-09-07 polish round).
// 2. The selected Power Curve's own smoothed line on top ("На діаграмі
//    повинна бути вибрана крива потужності") - same quadratic-bezier-
//    through-midpoints smoothing AquariumLightControlPowerCurvesTab.jsx's
//    own Viewer mode uses (including its "break the stroke across a 0W
//    run instead of drawing a flat line along the baseline" fix,
//    2026-09-07 - "Біла жирна лінія рівня потужності на нульовій
//    позначці не повинна відображатися"), duplicated here rather than
//    shared since each tab's diagram is meant to stand alone.
// 3. Solid 2px vertical lines at period boundaries (2026-09-07 -
//    replaced the original dashed white lines, both for visibility
//    against the colored band and to read unambiguously as "a boundary",
//    not just another gridline; originally red, swapped to blue in a
//    2026-09-10 color experiment alongside the curve line itself
//    swapping from white to red - see that round's own comment on the
//    curve stroke below).
//
// Grid (2026-09-07) originally matched AquariumLightControlPowerCurvesTab
// .jsx's own CurveViewer exactly - a fixed 2-hour-spaced vertical grid
// (major every 6h, minor every 2h, both labeled) plus a zero baseline.
// The major (6h) ticks still always show, but the minor ticks became
// zoom-adaptive in the 2026-09-10 zoom-selector round (see that round's
// own comment above `majorMinutes`/`minorMinutes`) - denser as the
// diagram is zoomed in, rather than staying fixed at 2h regardless of
// how much extra width zooming reveals. Hour labels live in their own
// strip below the zero line rather than overlapping the chart content.
// Both the gridlines and the period-boundary
// lines stop at `curveTop` (2026-09-07 - "роздільчі лінії повинні
// закінчуватися зверху ДО ГРАДАЦІЇ") rather than running through the
// gradient band, so the band stays a clean, uninterrupted color area
// against the black background.
const ProgramDiagram = ({ periods, curve, mainChannels, profilesById, hoveredIndex, zoom, smooth }) => {
  // Derived fresh from the live `periods` prop every render, not a
  // snapshot taken at hover time - `periods[i]`'s own `start`/`end` can
  // change afterward (the -/+ buttons or typing a new time) while the
  // mouse never leaves the row, so a snapshot would silently go stale
  // and highlight the period's OLD boundaries (AGENTS_TO_DO.md
  // 2026-09-10 - "відмічений жовтим... період на діаграмі не
  // перераховується автоматично").
  const hoveredPeriod = hoveredIndex != null ? periods[hoveredIndex] : null
  // `useId` keeps the gradient/clip ids unique per rendered instance -
  // more than one Program row can be expanded at once, and a hardcoded
  // id would let the browser's own id-based `url(#...)` lookup resolve
  // to whichever instance's <defs> happened to render last, silently
  // breaking every OTHER instance's own clip/fill.
  const gradientId = useId()
  const clipId = useId()

  // Real-pixel sizing (AGENTS_TO_DO.md 2026-09-10 - see `ZOOM_OPTIONS`'s
  // own comment for the full "why" of this rewrite). `containerWidth` is
  // the block's own measured width, unrelated to `zoom` - it's the
  // reference the diagram fits exactly at `zoom === 1`, same measuring
  // setup this diagram already had before zoom existed.
  //
  // Measuring `containerRef` directly only works because the two
  // `<CTableDataCell colSpan={7} className="p-0">` cells that host this
  // diagram (in the outer table below) wrap their content in a
  // `<div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,
  // 1fr)' }}>` - the exact same fix already documented in this file's
  // own history for `AquariumLightControlPowerCurvesTab.jsx`'s
  // EqualizerEditor: CoreUI's `<CTable>` uses `table-layout: auto` by
  // default, whose column-sizing algorithm still consults an
  // `overflow: auto` descendant's own preferred (min-content) width -
  // without the `minmax(0, 1fr)` grid track breaking that chain, a
  // zoomed-in SVG here would inflate the surrounding table cell instead
  // of scrolling inside itself, which in turn would make the NEXT
  // ResizeObserver tick report an even bigger `containerWidth` -
  // genuine runaway feedback caught live while this diagram's zoom was
  // first built (reported widths in the tens of millions of pixels from
  // a single wheel tick, before the grid wrapper was in place).
  const containerRef = useRef(null)
  const [containerWidth, setContainerWidth] = useState(900)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setContainerWidth(entry.contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Plain wheel scroll pans the (possibly zoomed-wide) diagram
  // horizontally, same convenience as before - a native (non-React)
  // listener is required here, not `onWheel`: React 17+ registers its
  // own synthetic wheel listener as `passive: true` at the root, so
  // `e.preventDefault()` inside a regular `onWheel` handler is silently
  // ignored (with a console warning). Ctrl/Cmd+Scroll is left alone
  // (no `preventDefault`) so the browser's own native page-zoom still
  // works over this element, now that this diagram no longer hijacks
  // that gesture for its own (removed) continuous zoom.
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

  // The diagram's own on-screen WIDTH scales with `zoom`; nothing else
  // does. `pxPerUnit` converts the design's original abstract units
  // (tuned for a 600-wide canvas) into real pixels at the container's
  // OWN natural density, same at every zoom level - the diagram simply
  // gets wider (more of the day's own timeline per pixel-row) as zoom
  // increases, never taller, and never distorted, matching
  // `EqualizerEditor`'s own "more/wider content scrolls, nothing
  // stretches unevenly" convention.
  const width = containerWidth * zoom
  const pxPerUnit = containerWidth / 600
  const axisHeightUnits = 16
  const bandGapUnits = 4
  // Band/curve split changed from 30/70 to 40/60 (AGENTS_TO_DO.md
  // 2026-09-08), then the band shrunk another 20% on top of that
  // (2026-09-10 - "зменши верхню частину діаграми... по висоті на
  // 20%. Нижню лиши як є"): the curve's own height is kept exactly
  // what the old 40/60 split gave it, and only the band's own height
  // (and therefore the diagram's total height) shrinks - the request
  // was explicitly to shrink the band, not to re-split the same total.
  // `axisHeightUnits` only ever feeds this abstract band/curve-height
  // proportion math (via `legacyPlotHeightUnits`) - it is NOT the
  // actual rendered axis-strip height below, see `axisHeight` there.
  const legacyPlotHeightUnits = 180 - axisHeightUnits
  const legacyBandHeightUnits = (legacyPlotHeightUnits - bandGapUnits) * 0.4
  const curveHeightUnits = legacyPlotHeightUnits - bandGapUnits - legacyBandHeightUnits
  const bandHeightUnits = legacyBandHeightUnits * 0.8
  const curveTopUnits = bandHeightUnits + bandGapUnits
  const plotHeightUnits = curveTopUnits + curveHeightUnits
  const bandGap = bandGapUnits * pxPerUnit
  const curveHeight = curveHeightUnits * pxPerUnit
  const bandHeight = bandHeightUnits * pxPerUnit
  const curveTop = curveTopUnits * pxPerUnit
  const plotHeight = plotHeightUnits * pxPerUnit
  // Fixed pixel literal, NOT `* pxPerUnit` - same convention as the
  // label's own `fontSize`/y-offset (2026-09-10 round), and the exact
  // same value CurveViewer's own `axisHeight` uses, so the reserved
  // strip below the zero line is pixel-for-pixel identical on both
  // diagrams. Previously this scaled with `pxPerUnit` (container
  // density) while the label above it didn't anymore, so on any
  // reasonably wide/zoomed diagram the strip reserved far more room
  // than the label actually needed, showing up as a big empty black
  // gap at the very bottom (AGENTS_TO_DO.md 2026-09-10 - "великий
  // чорний паддінг під лейблами... зробити [лейбли] однаковими
  // візуально на обох діаграмах").
  const axisHeight = 14
  const height = plotHeight + axisHeight
  const sortedPoints = [...curve.points].sort((a, b) => a.minute - b.minute)
  // Fixed system ceiling, NOT auto-scaled to this curve's own peak -
  // same fixed-scale convention AquariumLightControlPowerCurvesTab.jsx's
  // own CurveViewer already uses, and for the same reason (AGENTS_TO_DO.md
  // 2026-09-08 - "Масштаб графіка... не відповідає рівню виданого
  // темплейту... в темплейті він менший"): auto-scaling to each curve's
  // own max makes every curve's peak touch the top of the chart
  // regardless of how much of the system's real capacity it actually
  // uses, hiding exactly what this diagram is for - comparing a
  // curve's REAL level, not just its shape.
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const x = (minute) => (minute / MINUTES_PER_DAY) * width
  // Clamped to maxPower - see CurveViewer's own identical fix in
  // AquariumLightControlPowerCurvesTab.jsx (AGENTS_TO_DO.md 2026-09-10
  // - "На кроці 30хв зникає заливка під кривою"): a stored curve can
  // hold a value above the CURRENT maxPower if a main channel was
  // disabled after the curve was created, and an unclamped y goes
  // negative, which can make the fill polygon render invisible under
  // the nonzero winding rule even though the stroke line looks fine.
  const y = (power) => curveTop + curveHeight - (Math.min(power, maxPower) / maxPower) * curveHeight

  // Zero-aware anchors, ported from CurveViewer's own logic: a non-zero
  // point contributes one anchor at its segment's center (nice smooth
  // curvature), a zero point contributes TWO anchors pinned to the
  // baseline at its segment's exact start/end - so a 0W stretch's own
  // stroke can be genuinely broken (see the run-splitting loop below)
  // rather than drawn as a flat line sitting on the zero baseline.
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
  // A run of consecutive 0W points each contributes its own start/end
  // anchor pair, so back-to-back zero segments share an exact duplicate
  // anchor at the boundary between them (same minute, same baseline py)
  // - collapsing those into one keeps the same visible shape but avoids
  // feeding a zero-length "Q x,y x,y" curve command into the path for
  // every extra 0W point in the run. AGENTS_TO_DO.md 2026-09-10 - "В
  // Programs все одно заливку показувати не хоче, навіть коли масштаб
  // змінюю": Chrome's SVG rasterizer can drop painting a sliver of an
  // otherwise-valid fill at certain non-integer zoom/scale factors when
  // the path is built from many of these redundant no-op segments (a
  // long run of consecutive 0W points, like the "Test" curve/program's
  // own multi-hour off periods, was generating dozens of them) - fewer
  // degenerate segments is a real fix for that, not a workaround.
  const anchors = wrappedAnchors.filter(
    (a, i) => i === 0 || a.minute !== wrappedAnchors[i - 1].minute || a.py !== wrappedAnchors[i - 1].py,
  )
  const curveCoords = anchors.map((a) => [x(a.minute), a.py])

  // A run of two-or-more consecutive zero anchors breaks the stroke
  // entirely instead of drawing a flat "phantom" line - 0W means the
  // light is genuinely off. Only the flat all-off middle disappears; a
  // ramp up from or down to zero still draws all the way to the
  // baseline, since only BOTH endpoints being zero anchors hides a
  // segment.
  let strokePath = ''
  let runOpen = false
  for (let i = 1; i < curveCoords.length; i++) {
    const [px, py] = curveCoords[i - 1]
    const [cx, cy] = curveCoords[i]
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
    const [lx, ly] = curveCoords[curveCoords.length - 1]
    strokePath += ` L ${lx},${ly}`
  }

  // Monochrome transparent fill under the curve (AGENTS_TO_DO.md
  // 2026-09-10 - "заливку... потрібно додати також до діаграми в
  // Programs"), same technique as Power Curves' own `CurveViewer`: one
  // continuous polygon down to the zero baseline, no zero-gap logic of
  // its own needed - during a true 0W stretch the polygon's own height
  // is already ~0 there.
  let fillPath = `M ${curveCoords[0][0]},${curveCoords[0][1]}`
  for (let i = 1; i < curveCoords.length; i++) {
    const [px, py] = curveCoords[i - 1]
    const [cx, cy] = curveCoords[i]
    fillPath += ` Q ${px},${py} ${(px + cx) / 2},${(py + cy) / 2}`
  }
  fillPath += ` L ${curveCoords[curveCoords.length - 1][0]},${curveCoords[curveCoords.length - 1][1]}`
  fillPath += ` L ${width},${plotHeight} L 0,${plotHeight} Z`

  // Raw (unsmoothed) alternative to the two paths above - a literal
  // staircase through the curve's own step-function data, no bezier
  // curvature at all (AGENTS_TO_DO.md 2026-09-10 - "додати ще один
  // селектор згладжувати/не згладжувати... для візуалізації червоної
  // лінії в програмі (згладжена/не згладжена)"). Each point holds its
  // own value flat across its own cell (`[minute, minute + step)`), with
  // a vertical riser at the cell boundary into the next point's own
  // value - the plain step-function reading `resampleToGrid` already
  // treats this data as elsewhere in this project, just drawn instead
  // of resampled. Same "0W is a genuine gap" rule as the smoothed
  // stroke, but simpler to express here: a straight line can't overshoot
  // the way a bezier through a discontinuity can, so the raw fill needs
  // no zero-anchor special-casing at all - `y(0)` already sits exactly
  // on the baseline.
  //
  // The stroke ALSO needs an explicit vertical riser down to the
  // baseline at the start and end of every lit run, not just between
  // its own internal steps - a bare `M` at the run's first point jumps
  // the pen there without drawing anything, so the rising/falling edges
  // (where the run actually touches 0W) were invisible even though the
  // internal risers between two non-zero steps rendered fine
  // (AGENTS_TO_DO.md 2026-09-10 - "Немає бокових вертикальних ліній на
  // початку і кінці освітленого періоду... всередині я їх бачу"). The
  // fill never had this problem - it already routes through `y(0)` (the
  // baseline) for every 0W cell, so its own edge is already a plain
  // vertical line at each transition.
  let rawStrokePath = ''
  let rawFillPath = `M 0,${plotHeight}`
  let rawRunOpen = false
  sortedPoints.forEach((p) => {
    const startX = x(p.minute)
    const endX = x(p.minute + curve.step_minutes)
    const py = y(p.powerWatts)
    rawFillPath += ` L ${startX},${py} L ${endX},${py}`
    if (p.powerWatts === 0) {
      if (rawRunOpen) {
        rawStrokePath += ` L ${startX},${plotHeight}`
        rawRunOpen = false
      }
      return
    }
    rawStrokePath += rawRunOpen ? ` L ${startX},${py}` : ` M ${startX},${plotHeight} L ${startX},${py}`
    rawStrokePath += ` L ${endX},${py}`
    rawRunOpen = true
  })
  if (rawRunOpen) rawStrokePath += ` L ${width},${plotHeight}`
  rawFillPath += ` L ${width},${plotHeight} Z`

  const displayStrokePath = smooth ? strokePath : rawStrokePath
  const displayFillPath = smooth ? fillPath : rawFillPath

  const sortedPeriods = [...periods].sort((a, b) => a.start - b.start)

  // Major landmarks (quarter-day boundaries) always show, regardless of
  // zoom - five labels always have room even at the smallest "fit"
  // width. Minor ticks adapt to zoom instead of staying fixed at every
  // 2 hours (AGENTS_TO_DO.md 2026-09-10 - "Адаптація кількості часових
  // лейблів до масштабу"): same tightest-legible-interval search
  // `EqualizerEditor` already uses for its own axis, scaled by
  // `pxPerUnit` so the legibility floor tracks the container's own
  // density rather than a flat pixel count. At `zoom === 1` this picks
  // exactly the same 120min (2h) interval the diagram always used
  // before zoom existed - `(120/1440)*width` there equals `50*pxPerUnit`
  // precisely, since `width` and `pxPerUnit` both derive from the same
  // `containerWidth`.
  const majorMinutes = [0, 360, 720, 1080, 1440]
  const minLabelSpacingPx = 50 * pxPerUnit
  const minorIntervalMinutes =
    [15, 30, 60, 120].find((candidate) => (candidate / MINUTES_PER_DAY) * width >= minLabelSpacingPx) ?? 120
  const minorMinutes = []
  for (let m = minorIntervalMinutes; m < MINUTES_PER_DAY; m += minorIntervalMinutes) {
    if (!majorMinutes.includes(m)) minorMinutes.push(m)
  }
  // `minuteToHHMM` wraps 1440 back to "00:00", which would misread as
  // the START of the day at the diagram's own far-right edge instead of
  // its end.
  const formatAxisLabel = (m) => (m === MINUTES_PER_DAY ? '24:00' : minuteToHHMM(m))

  // One solid color per grid cell - `smooth` decides only how these get
  // PAINTED (blended into a continuous gradient, or left as hard-edged
  // blocks), never how they're COMPUTED: same `channelWattsAtCell`/
  // `mixCellColor` call this diagram already used before the smoothing
  // toggle existed (AGENTS_TO_DO.md 2026-09-10 - "ще один селектор
  // згладжувати/не згладжувати... для побудови робочої таблиці
  // похвилинних поканальних рівнів потужності").
  const cellColors = sortedPoints.map((p) => {
    const period = periodAtMinute(sortedPeriods, p.minute)
    const watts = channelWattsAtCell(period, profilesById, mainChannels, p.powerWatts)
    return { minute: p.minute, color: mixCellColor(watts, mainChannels) }
  })
  // SVG interpolates linearly between adjacent stops in RGB space, so
  // the band reads as a continuous color transition across the day
  // instead of visibly stepping at every cell boundary - only built
  // (and only rendered, below) when `smooth`; unsmoothed mode paints
  // `cellColors` as hard-edged blocks instead, one flat `<rect>` per
  // cell, matching this diagram's own pre-gradient history (see this
  // component's own top-of-file doc comment).
  const gradientStops = cellColors.map((c) => ({
    offset: Math.min(Math.max((c.minute + curve.step_minutes / 2) / MINUTES_PER_DAY, 0), 1),
    color: c.color,
  }))

  // Period-boundary line width and the grid/curve stroke widths and
  // font sizes below are all `* pxPerUnit`, never `* zoom` - zoom only
  // ever widens the timeline (`width`, above), it never thickens a line
  // or grows a label, which is exactly the distortion this whole
  // rewrite was meant to eliminate.
  const periodLineStrokeWidth = 2 * pxPerUnit

  return (
    <div ref={containerRef} className="mb-1" style={{ width: '100%', overflowX: 'auto' }} title="Scroll to pan">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ background: '#000', display: 'block' }}
      >
        <defs>
          {smooth && (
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
        {/* Height is `curveTop`, not `bandHeight` - the band fills the
            full area up to where the curve's own clip region begins,
            so `bandGap` stays a pure LAYOUT spacing (how far below the
            band the curve line starts) without leaving a visible black
            seam between the two (AGENTS_TO_DO.md 2026-09-08 - "чорний
            зазор між градацією кольорів і графіком"). Unsmoothed mode
            paints the same per-cell colors as hard-edged blocks instead
            of blending them through a gradient. */}
        {smooth ? (
          <rect x={0} y={0} width={width} height={curveTop} fill={`url(#${gradientId})`} />
        ) : (
          cellColors.map((c) => (
            <rect
              key={c.minute}
              x={x(c.minute)}
              y={0}
              width={x(c.minute + curve.step_minutes) - x(c.minute)}
              height={curveTop}
              fill={c.color}
            />
          ))
        )}
        {/* Divider between the color band and the curve area, same
            style as the zero baseline below (AGENTS_TO_DO.md 2026-09-09
            - "додай роздільну лінію між цими блоками, як на 0"). */}
        <line
          x1={0}
          y1={curveTop}
          x2={width}
          y2={curveTop}
          stroke="var(--cui-border-color, #444)"
          strokeWidth={pxPerUnit}
          strokeOpacity={0.3}
        />
        {/* Zero baseline, same convention as CurveViewer's own. */}
        <line
          x1={0}
          y1={plotHeight}
          x2={width}
          y2={plotHeight}
          stroke="var(--cui-border-color, #444)"
          strokeWidth={pxPerUnit}
          strokeOpacity={0.3}
        />
        {minorMinutes.map((m) => (
          <g key={m}>
            <line
              x1={x(m)}
              y1={curveTop}
              x2={x(m)}
              y2={plotHeight}
              stroke="var(--cui-border-color, #444)"
              strokeWidth={pxPerUnit}
              strokeOpacity={0.3}
            />
            {/* Fixed literal, not `* pxPerUnit` - deliberately NOT
                scaled with container width like the rest of this
                diagram's stroke widths/fonts are, so it renders at the
                same literal size as `CurveViewer`'s own axis labels in
                Power Curves regardless of either diagram's own context
                (AGENTS_TO_DO.md 2026-09-10 - "на діаграмі programs:
                зависокі... на prevew Power Curve: занизькі... зроби їх
                однаковими по висоті... з гармонічною висотою"). */}
            <text x={x(m)} y={plotHeight + 11} fontSize={10} fill="#aaa" textAnchor="middle">
              {formatAxisLabel(m)}
            </text>
          </g>
        ))}
        {majorMinutes.map((m) => (
          <g key={m}>
            <line
              x1={x(m)}
              y1={curveTop}
              x2={x(m)}
              y2={plotHeight}
              stroke="var(--cui-border-color, #444)"
              strokeWidth={pxPerUnit}
              strokeOpacity={0.5}
            />
            <text
              x={x(m)}
              y={plotHeight + 11}
              fontSize={10}
              fill="#aaa"
              textAnchor={m === 0 ? 'start' : m === MINUTES_PER_DAY ? 'end' : 'middle'}
            >
              {formatAxisLabel(m)}
            </text>
          </g>
        ))}
        {sortedPeriods.slice(1).map((p) => (
          <line
            key={p.start}
            x1={x(p.start)}
            y1={curveTop}
            x2={x(p.start)}
            y2={plotHeight}
            // Blue, swapped from red in the same 2026-09-10 color
            // experiment that moved the curve line itself from white to
            // red (AGENTS_TO_DO.md - "колір білої жирної кривої
            // потужності на червоний... червоні розділові смуги між
            // періодами на сині").
            stroke="var(--cui-info, blue)"
            strokeWidth={periodLineStrokeWidth}
          />
        ))}
        <g clipPath={`url(#${clipId})`}>
          <path d={displayFillPath} fill="#fff" fillOpacity={0.15} stroke="none" />
          <path d={displayStrokePath} fill="none" stroke="red" strokeWidth={2 * pxPerUnit} strokeOpacity={0.85} />
        </g>
        {/* Hovering a period row below highlights its own stretch of the
            diagram - "замалювати жовтим напівпрозорим кольором блок,
            який відображає відповідний період" (AGENTS_TO_DO.md
            2026-09-08). Drawn last so it tints the band, grid, and curve
            underneath it rather than being covered by them. */}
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
      </svg>
    </div>
  )
}

const emptyDraft = (curves) => ({
  name: '',
  description: '',
  powerCurveId: curves?.[0]?.id ?? null,
  stepMinutes: curves?.[0]?.step_minutes ?? 30,
  zoom: 1,
  smooth: false,
  periods: [{ start: 0, end: 1440, lightProfileId: null }],
})

// `smooth` doubles as BOTH the diagram's own line-rendering style AND
// (2026-09-12 spec - "Smooth/Raw... вибирає метод розрахунку DMCTW")
// the persisted `calc_method` DMCTW reads at compute time - this tab
// already had the selector (originally cosmetic-only, per its own
// "Diagram/table smoothing" title), the spec's own "де ще немає"
// ("where it doesn't exist yet") wording means EXTEND this one rather
// than add a second, confusingly-identically-labelled selector next to
// it. Converted to/from the API's own `calc_method` string at the
// save/load boundary (`save()`, below) - the boolean stays the
// in-memory shape everywhere else in this file (diagram prop, etc.).
const draftFromRow = (p, curves) => ({
  name: p.name,
  description: p.description ?? '',
  powerCurveId: p.power_curve_id,
  stepMinutes: curves.find((c) => c.id === p.power_curve_id)?.step_minutes ?? 30,
  zoom: 1,
  smooth: p.calc_method === 'smooth',
  periods: [...p.periods].sort((a, b) => a.start - b.start),
})

// "Programs" tab ("Редактор програм", AGENTS_TO_DO.md 2026-09-01 Light
// Program Editor roadmap) - step 5 built the entity/CRUD (name, Power
// Curve, is_active); step 6 added the period table (start/template/
// end/order/remove, the "Add Period" edge-case logic); step 7 added the
// daily diagram and the Plant/Total Wh metrics.
//
// Table-with-expandable-rows redesign (AGENTS_TO_DO.md 2026-09-04) -
// same per-row `drafts` (keyed by id) pattern as the other two tabs.
// List columns (2026-09-08): Preview is now a real shrunk-down
// `ProgramDiagram` (`AquariumProgramPreview.jsx`, was a placeholder),
// and Info (a bare "N periods" count) is replaced by three real
// metrics - Max/Plant/Total - computed the same way the expanded
// editor's own bottom row already does, just per row instead of only
// for whichever one is expanded.
const AquariumLightControlProgramsTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  // Same fixed system ceiling `ProgramDiagram` uses for its own curve
  // scale - shared here so the list's own Preview column and Max column
  // both render against the same reference the expanded editor does.
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [programs, setPrograms] = useState(null)
  const [curves, setCurves] = useState(null)
  const [profiles, setProfiles] = useState(null)
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  // { id, start, end } | null - which row's period is currently hovered
  // in the period table, so ProgramDiagram can highlight that stretch
  // (AGENTS_TO_DO.md 2026-09-08). Lifted up here rather than local state
  // inside `renderEditor` - that function isn't its own component (it's
  // a plain helper called 0-N times per render for whichever rows are
  // expanded), so hooks can't live inside it. Scoped by `id` so hovering
  // a period in one expanded row's table doesn't highlight another
  // expanded row's own diagram.
  const [hoveredPeriod, setHoveredPeriod] = useState(null)

  const reload = () =>
    request('/light-programs')
      .then(setPrograms)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request('/power-curves').then(setCurves)
    request('/light-templates').then(setProfiles)
  }, [])

  const profilesById = useMemo(() => {
    const map = {}
    ;(profiles ?? []).forEach((p) => {
      map[p.id] = p
    })
    return map
  }, [profiles])

  // "Delete-кнопка просто disabled з тултипом (чому)" (AGENTS_TO_DO.md
  // delete-protection Q&A) - proactive UI half of the guards api.ts
  // already enforces server-side. Nothing else references a Program, so
  // only the two guards already on the object itself apply here.
  const deleteBlockReason = (p) => {
    if (p.is_active) return 'Cannot delete the active program - set a different one active first'
    if (programs.length <= 1) return 'Cannot delete the last remaining program'
    return null
  }

  const startNew = () => {
    setCreating(true)
    setDrafts((d) => ({ ...d, new: emptyDraft(curves) }))
    setExpandedIds((ids) => [...ids, 'new'])
  }

  const cancelNew = () => {
    setCreating(false)
    setExpandedIds((ids) => ids.filter((id) => id !== 'new'))
  }

  const toggleRow = (p) => {
    if (!isExpanded(p.id)) {
      setDrafts((d) => ({ ...d, [p.id]: draftFromRow(p, curves) }))
    }
    toggleOne(p.id)
  }

  const updateDraft = (id, patch) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const save = async (id) => {
    setBusyId(id)
    setError(null)
    const { stepMinutes, zoom, smooth, ...rest } = drafts[id]
    const body = { ...rest, calcMethod: smooth ? 'smooth' : 'raw' }
    try {
      if (id === 'new') {
        await request('/light-programs', { method: 'POST', body: JSON.stringify(body) })
        cancelNew()
      } else {
        await request(`/light-programs/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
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
      await request(`/light-programs/${id}`, { method: 'DELETE' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const setActive = async (id) => {
    setBusyId(id)
    setError(null)
    try {
      await request(`/light-programs/${id}/set-active`, { method: 'POST' })
      reload()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const setPeriodBoundary = (id, minDuration, boundaryIndex, value) => {
    const draft = drafts[id]
    updateDraft(id, { periods: moveBoundary(draft.periods, boundaryIndex, value, minDuration) })
  }

  const setPeriodProfile = (id, i, lightProfileId) => {
    const draft = drafts[id]
    updateDraft(id, { periods: draft.periods.map((p, idx) => (idx === i ? { ...p, lightProfileId } : p)) })
  }

  const swapOrder = (id, i, direction) => {
    const draft = drafts[id]
    const j = i + direction
    if (j < 0 || j >= draft.periods.length) return
    const periods = [...draft.periods]
    const tmp = periods[i].lightProfileId
    periods[i] = { ...periods[i], lightProfileId: periods[j].lightProfileId }
    periods[j] = { ...periods[j], lightProfileId: tmp }
    updateDraft(id, { periods })
  }

  const removePeriod = (id, i) => {
    const draft = drafts[id]
    if (draft.periods.length <= 1) return
    const periods = [...draft.periods]
    if (i === periods.length - 1) {
      // Removing the last period - merge its time into the previous one
      periods[i - 1] = { ...periods[i - 1], end: periods[i].end }
    } else {
      // Otherwise merge into the following period
      periods[i + 1] = { ...periods[i + 1], start: periods[i].start }
    }
    periods.splice(i, 1)
    updateDraft(id, { periods })
  }

  const addPeriod = (id, minDuration) => {
    const draft = drafts[id]
    const last = draft.periods[draft.periods.length - 1]
    if (last.end - last.start < 2 * minDuration) return
    const periods = [...draft.periods]
    const newBoundary = last.end - minDuration
    periods[periods.length - 1] = { ...last, end: newBoundary }
    periods.push({ start: newBoundary, end: last.end, lightProfileId: null })
    updateDraft(id, { periods })
  }

  if (!programs || !curves || !profiles) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    const draftCurve = curves.find((c) => c.id === draft.powerCurveId)
    const minDuration = draft.stepMinutes
    const canAddPeriod = (() => {
      const last = draft.periods[draft.periods.length - 1]
      return last.end - last.start >= 2 * minDuration
    })()
    const metrics = draftCurve ? computeProgramMetrics(draft.periods, draftCurve, mainChannels, profilesById) : null

    // Two equal side-by-side mini-tables for compactness (AGENTS_TO_DO.md
    // 2026-09-07 polish round) - `periods` plus one trailing "Add Period"
    // slot are split column-major: column 1 gets the first
    // `ceil((N+1)/2)` items (always real periods, a plain prefix), column
    // 2 gets the rest, with the Add Period button always landing as its
    // own last item - this keeps both columns the same row count without
    // any special-casing, since the button is simply item N of N+1.
    const colSize = Math.ceil((draft.periods.length + 1) / 2)
    const col1Periods = draft.periods.slice(0, colSize)
    const col2Periods = draft.periods.slice(colSize)

    const renderPeriodRow = (period, i) => (
      <CTableRow
        key={i}
        onMouseEnter={() => setHoveredPeriod({ id, index: i })}
        onMouseLeave={() => setHoveredPeriod((h) => (h?.id === id ? null : h))}
      >
        <CTableDataCell style={{ whiteSpace: 'nowrap', width: 0 }}>
          {i === 0 ? (
            <span
              className="text-body-secondary d-block text-center border rounded-1"
              style={{ padding: 2 }}
            >
              {minuteToHHMM(period.start)}
            </span>
          ) : (
            <PeriodStartInput
              minute={period.start}
              step={minDuration}
              onChange={(newMinute) => setPeriodBoundary(id, minDuration, i, newMinute)}
            />
          )}
        </CTableDataCell>
        <CTableDataCell>
          <CFormSelect
            size="sm"
            value={period.lightProfileId ?? ''}
            onChange={(e) => setPeriodProfile(id, i, e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">- (0W)</option>
            {profiles.map((prof) => (
              <option key={prof.id} value={prof.id}>
                {prof.icon ? `${prof.icon} ` : ''}
                {prof.name}
              </option>
            ))}
          </CFormSelect>
        </CTableDataCell>
        <CTableDataCell className="text-end" style={{ width: 0 }}>
          <div className="d-flex justify-content-end">
            <IconButton
              icon={cilArrowTop}
              size="sm"
              variant="ghost"
              disabled={i === 0}
              onClick={() => swapOrder(id, i, -1)}
              ariaLabel="Move up"
            />
            <IconButton
              icon={cilArrowBottom}
              size="sm"
              variant="ghost"
              disabled={i === draft.periods.length - 1}
              onClick={() => swapOrder(id, i, 1)}
              ariaLabel="Move down"
            />
            <IconButton
              icon={cilTrash}
              size="sm"
              variant="ghost"
              color="danger"
              disabled={draft.periods.length <= 1}
              onClick={() => removePeriod(id, i)}
              ariaLabel="Remove period"
            />
          </div>
        </CTableDataCell>
      </CTableRow>
    )

    return (
      <div className="py-1 px-2">
        {/* Compact 2x2 layout (AGENTS_TO_DO.md 2026-09-09) - Name and the
            Curve/Step selector pair stack in the left column, Description
            fills the right column at the SAME total height as that
            stacked pair - plain flexbox equal-height-columns (default
            `align-items: stretch` on the outer row, `height: '100%'` on
            the textarea), no JS measurement needed. */}
        <div className="mb-2 d-flex gap-2">
          <div className="d-flex flex-column gap-2" style={{ flex: 1 }}>
            <CFormInput
              size="sm"
              placeholder="Name"
              value={draft.name}
              onChange={(e) => updateDraft(id, { name: e.target.value })}
            />
            <div className="d-flex gap-2">
              <CFormSelect
                size="sm"
                className="flex-grow-1"
                value={draft.powerCurveId ?? ''}
                onChange={(e) => updateDraft(id, { powerCurveId: Number(e.target.value) })}
              >
                {curves.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </CFormSelect>
              <CFormSelect
                size="sm"
                style={{ width: 'auto' }}
                title="Diagram line style + DMCTW calculation method"
                value={draft.smooth ? '1' : '0'}
                onChange={(e) => updateDraft(id, { smooth: e.target.value === '1' })}
              >
                <option value="1">Smooth</option>
                <option value="0">Raw</option>
              </CFormSelect>
              <CFormSelect
                size="sm"
                style={{ width: 'auto' }}
                value={draft.stepMinutes}
                onChange={(e) => updateDraft(id, { stepMinutes: Number(e.target.value) })}
              >
                {STEP_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </CFormSelect>
              <CFormSelect
                size="sm"
                style={{ width: 'auto' }}
                title="Diagram zoom"
                value={draft.zoom}
                onChange={(e) => updateDraft(id, { zoom: Number(e.target.value) })}
              >
                {ZOOM_OPTIONS.map((z) => (
                  <option key={z} value={z}>
                    {z === 1 ? 'Fit' : `${z}x`}
                  </option>
                ))}
              </CFormSelect>
            </div>
          </div>
          <CFormTextarea
            size="sm"
            placeholder="Description"
            style={{ flex: 1, height: 'auto', resize: 'none' }}
            value={draft.description}
            onChange={(e) => updateDraft(id, { description: e.target.value })}
          />
        </div>

        {draftCurve && (
          <ProgramDiagram
            periods={draft.periods}
            curve={draftCurve}
            mainChannels={mainChannels}
            profilesById={profilesById}
            hoveredIndex={hoveredPeriod?.id === id ? hoveredPeriod.index : null}
            zoom={draft.zoom}
            smooth={draft.smooth}
          />
        )}

        <div className="d-flex gap-2 mb-2">
          <CTable hover small borderless className="mb-0" style={{ flex: 1 }}>
            <CTableBody>{col1Periods.map((period, j) => renderPeriodRow(period, j))}</CTableBody>
          </CTable>
          <CTable hover small borderless className="mb-0" style={{ flex: 1 }}>
            <CTableBody>
              {col2Periods.map((period, j) => renderPeriodRow(period, colSize + j))}
              <CTableRow>
                <CTableDataCell colSpan={3} className="p-1">
                  <CButton
                    size="sm"
                    variant="outline"
                    color="secondary"
                    className="w-100"
                    disabled={!canAddPeriod}
                    title={
                      !canAddPeriod
                        ? 'Move an earlier period boundary first - the last period is already at minimum length'
                        : undefined
                    }
                    onClick={() => addPeriod(id, minDuration)}
                  >
                    Add Period
                  </CButton>
                </CTableDataCell>
              </CTableRow>
            </CTableBody>
          </CTable>
        </div>

        <div className="d-flex justify-content-end align-items-center gap-3 my-1">
          {hasPlantChannels && metrics && (
            <span className="text-body-secondary small">
              Plant: <span style={{ fontWeight: 600 }}>{metrics.plantWh.toFixed(0)} Wh</span>
              {metrics.totalWh > 0 && ` (${((metrics.plantWh / metrics.totalWh) * 100).toFixed(1)}%)`}
            </span>
          )}
          {metrics && (
            <span className="text-body-secondary small">
              Total: <span style={{ fontWeight: 600 }}>{metrics.totalWh.toFixed(0)} Wh</span>
            </span>
          )}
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
            <CTableHeaderCell>Plant</CTableHeaderCell>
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
                <CTableDataCell colSpan={7} className="text-body-secondary small border-bottom-0">
                  New program
                </CTableDataCell>
              </CTableRow>
              <CTableRow>
                <CTableDataCell colSpan={7} className="p-0">
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor('new')}</div>
                </CTableDataCell>
              </CTableRow>
            </React.Fragment>
          )}
          {programs.map((p) => {
            const noBorderWhenExpanded = isExpanded(p.id) ? 'border-bottom-0' : undefined
            const rowCurve = curves.find((c) => c.id === p.power_curve_id)
            const rowMetrics = computeProgramMetrics(p.periods, rowCurve, mainChannels, profilesById)
            const rowMax = rowCurve ? Math.max(...rowCurve.points.map((pt) => pt.powerWatts), 0) : 0
            return (
            <React.Fragment key={p.id}>
              <CTableRow>
                <CTableDataCell className={noBorderWhenExpanded}>
                  {p.name}
                  {p.is_active && <span className="text-body-secondary small ms-2">(active)</span>}
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <div
                    style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    title={p.description || ''}
                  >
                    {p.description}
                  </div>
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <AquariumProgramPreview
                    periods={p.periods}
                    curve={rowCurve}
                    mainChannels={mainChannels}
                    profilesById={profilesById}
                    maxPower={maxPower}
                  />
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>{rowMax.toFixed(1)}W</CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>{rowMetrics.plantWh.toFixed(0)}Wh</CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>{rowMetrics.totalWh.toFixed(0)}Wh</CTableDataCell>
                <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                  <div className="d-flex justify-content-end gap-1">
                    <DefaultToggle active={p.is_active} disabled={busyId === p.id} onClick={() => setActive(p.id)} label="Active" />
                    <ConfirmDeleteButton
                      itemLabel={p.name}
                      disabled={busyId === p.id || Boolean(deleteBlockReason(p))}
                      title={deleteBlockReason(p) ?? undefined}
                      onConfirm={() => remove(p.id)}
                    />
                    <ExpandToggleButton expanded={isExpanded(p.id)} onClick={() => toggleRow(p)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(p.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={7} className="p-0">
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>{renderEditor(p.id)}</div>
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

export default AquariumLightControlProgramsTab
