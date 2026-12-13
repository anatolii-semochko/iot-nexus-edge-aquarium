import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  CAlert,
  CBadge,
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
import { NarrowFields, WIDE_ONLY, cx } from 'src/components/table/narrow'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import ConfirmDeleteButton from './ConfirmDeleteButton'
import DefaultToggle from './DefaultToggle'
import AquariumProgramPreview from './AquariumProgramPreview'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumTestStopButton from './AquariumTestStopButton'
import { buildCurveShape, cellEnergyHours, resampleToGrid } from '../curveShape.ts'
import {
  TEST_DURATION_OPTIONS_SEC,
  DEFAULT_TEST_DURATION_SEC,
  startAquariumTest,
  stopAquariumTest,
  isSameTestTarget,
  useTestVirtualMinute,
} from './aquariumTest'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-light-control')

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

// "common/plant" cell formatting (AGENTS_TO_DO.md 2026-09-19 - "Total"
// already split common/plant on Wh, but a Plant-heavy setup had no way
// to see its own Plant-only Max/Max Total, only its own Total split) -
// the plant half only ever shows when the process actually has a Plant
// channel configured AND this specific row's own plant value is a real
// number (e.g. always null for a bare Day Curve, which has no spectrum
// awareness of its own).
// Item 1 (AGENTS_TO_DO.md 2026-09-20) - each value gets its OWN title,
// not one combined title spanning both. No cursor override anywhere
// here - `title` alone doesn't change it, and the user was explicit
// this must stay the plain pointer/default cursor.
const formatSplit = (common, plant, hasPlantChannels, unit, digits, commonTitle, plantTitle) => {
  if (common == null) return '-'
  const commonSpan = (
    <span key="common" title={commonTitle}>
      {common.toFixed(digits)}
      {unit}
    </span>
  )
  if (!hasPlantChannels || plant == null) return commonSpan
  return (
    <>
      {commonSpan}
      {'/'}
      <span key="plant" title={plantTitle}>
        {plant.toFixed(digits)}
        {unit}
      </span>
    </>
  )
}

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

// Item 1 (AGENTS_TO_DO.md 2026-09-20, "жива валідація періоду") - a
// period "cannot supply" its assigned Light Profile's own spectrum if
// ANY enabled channel's `spectrum% * curve's own raw value` exceeds
// that channel's `maxPowerWatts` at ANY of the curve's points inside
// `[start, end)` - checked at NATIVE (pre-WHDAY) scale, the exact
// "pastka #1" trap (spectrum% x CURVE power, not the profile's own
// base_power_watts) this whole feature area has documented from the
// start, just caught live in the editor now instead of postfactum as
// a smaller Max Total. Only the curve's OWN points need checking, not
// every minute: period boundaries are always rounded to a multiple of
// the curve's own step_minutes (`moveBoundary`/`PeriodStartInput`'s
// own `roundToStep`), so they land exactly on a curve breakpoint, and
// linear/raw interpolation between two breakpoints never exceeds the
// greater of the two endpoints - no separate boundary sampling needed.
const findClippingPeriods = (periods, curve, mainChannels, profilesById) => {
  const clipping = new Set()
  periods.forEach((period, i) => {
    const profile = period.lightProfileId != null ? profilesById[period.lightProfileId] : null
    if (!profile) return
    const inRange = curve.points.filter((p) => p.minute >= period.start && p.minute < period.end)
    const clips = inRange.some((point) =>
      mainChannels.some((ch, chIdx) => {
        if (!ch.enabled || ch.maxPowerWatts === undefined) return false
        const spectrum = profile.channel_spectrum?.[chIdx] ?? 0
        return (spectrum / 100) * point.powerWatts > ch.maxPowerWatts
      }),
    )
    if (clips) clipping.add(i)
  })
  return clipping
}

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
//
// Each channel's own native Watts is clamped to its own `maxPowerWatts`
// BEFORE being folded into totalWh/plantWh (AGENTS_TO_DO.md 2026-09-19,
// "Total не може бути більшим за Max Total") - mirrors mpt.ts's own
// `computeDailyProfileMpt`, which this client-side twin must stay
// consistent with: the table row reads `p.max_total_wh` straight from
// the server but recomputes `totalWh`/`plantWh` here (also needed for
// the still-unsaved draft preview below, which has no server row to
// read from yet) - an unclamped version here would show a native Total
// the server's own already-clamped max_total_wh could come in under,
// which is exactly the inconsistency this round fixed.
//
// Wh integrates the curve the process really drives (curveShape.ts,
// AGENTS_TO_DO.md 2026-10-05) for this profile's own Smooth/Raw method,
// with the same geometry (cells where every channel gets 0W) mpt.ts and
// dmctw.ts use - not a plain `watts * step` cell sum.
const computeProgramMetrics = (periods, curve, mainChannels, profilesById, calcMethod) => {
  if (!curve) return { totalWh: 0, plantWh: 0 }
  const grid = resampleToGrid(curve.points, curve.step_minutes)
  const wattsByCell = grid.map((point) =>
    channelWattsAtCell(periodAtMinute(periods, point.minute), profilesById, mainChannels, point.powerWatts),
  )
  const hours = cellEnergyHours(
    buildCurveShape(
      grid.map((p) => p.minute),
      wattsByCell.map((watts) => watts.every((w) => w === 0)),
      curve.step_minutes,
      MINUTES_PER_DAY,
      calcMethod,
    ),
  )
  let totalWh = 0
  let plantWh = 0
  wattsByCell.forEach((watts, k) => {
    mainChannels.forEach((ch, i) => {
      const clamped = ch.maxPowerWatts !== undefined ? Math.min(watts[i], ch.maxPowerWatts) : watts[i]
      totalWh += clamped * hours[k]
      if (ch.isPlant) plantWh += clamped * hours[k]
    })
  })
  return { totalWh, plantWh }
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
// List columns (2026-09-08): Preview is now a real shrunk-down diagram
// (`AquariumProgramPreview.jsx`, a self-contained widget, was a
// placeholder), and Info (a bare "N periods" count) is replaced by
// three real metrics - Max/Plant/Total - computed the same way the
// expanded editor's own bottom row already does, just per row instead
// of only for whichever one is expanded. The expanded editor's own
// diagram was `ProgramDiagram` (this file's own local component) until
// 2026-09-14, when it was replaced by `AquariumProfileChart.jsx` (the
// unification that also replaced `CurveViewer`/`EqualizerEditor` in
// AquariumLightControlPowerCurvesTab.jsx) - see that file's own header
// comment for the full "why one component" reasoning.
const AquariumLightControlProgramsTab = ({ process }) => {
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  // Same fixed system ceiling `AquariumProfileChart` uses for its own
  // curve scale - shared here so the list's own Preview column and Max
  // column both render against the same reference the expanded editor
  // does.
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [programs, setPrograms] = useState(null)
  const [curves, setCurves] = useState(null)
  const [profiles, setProfiles] = useState(null)
  const live = useProcessLiveState(process.id)
  const liveTest = live.metrics?.test ?? process.metrics?.test ?? null
  // Virtual-clock position for the accelerated-Test yellow line
  // (AGENTS_TO_DO.md 2026-09-22) - same reasoning as `hoveredPeriod`
  // above for why this lives up here rather than inside `renderEditor`:
  // ticks fast only while a `dailyProfile` test is running AT ALL: each
  // editor below decides for itself, as a plain value, whether ITS OWN
  // row is the one to actually show it on.
  const testVirtualMinute = useTestVirtualMinute(liveTest, liveTest?.profileType === 'dailyProfile')
  const [error, setError] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [expandedIds, setExpandedIds] = useState([])
  const { isExpanded, toggleOne } = useExpandableRows(expandedIds, setExpandedIds)
  // { id, start, end } | null - which row's period is currently hovered
  // in the period table, so the diagram can highlight that stretch
  // (AGENTS_TO_DO.md 2026-09-08). Lifted up here rather than local state
  // inside `renderEditor` - that function isn't its own component (it's
  // a plain helper called 0-N times per render for whichever rows are
  // expanded), so hooks can't live inside it. Scoped by `id` so hovering
  // a period in one expanded row's table doesn't highlight another
  // expanded row's own diagram.
  const [hoveredPeriod, setHoveredPeriod] = useState(null)

  const reload = () =>
    request(`/light-programs?processId=${process.id}`)
      .then(setPrograms)
      .catch((err) => setError(err.message))

  useEffect(() => {
    reload()
    request(`/power-curves?processId=${process.id}`).then(setCurves)
    request(`/light-templates?processId=${process.id}`).then(setProfiles)
  }, [process.id])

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
    if (p.is_active) return t('Cannot delete the active program - set a different one active first')
    if (programs.length <= 1) return t('Cannot delete the last remaining program')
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
        await request(`/light-programs?processId=${process.id}`, { method: 'POST', body: JSON.stringify(body) })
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

  // Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - a dailyProfile
  // already has a real per-period spectrum of its own (each period's
  // own `lightProfileId`), unlike a bare dailyCurve - no
  // spectrumOverrideId needed here, `/dmctw`'s own "spectrum" kind
  // resolution already does the right thing.
  const testProgram = (id) =>
    startAquariumTest(process.id, {
      kind: 'profile',
      profileType: 'dailyProfile',
      profileId: id,
      durationMs: DEFAULT_TEST_DURATION_SEC * 1000,
    })

  if (!programs || !curves || !profiles) return <CSpinner size="sm" />

  const renderEditor = (id) => {
    const draft = drafts[id]
    if (!draft) return null
    const draftCurve = curves.find((c) => c.id === draft.powerCurveId)
    const minDuration = draft.stepMinutes
    // Test/Stop epic - same per-draft-only duration pattern Day
    // Curves' own editor uses (not persisted anywhere on the row).
    const testDurationSec = draft.testDurationSec ?? DEFAULT_TEST_DURATION_SEC
    const isTestingThis = isSameTestTarget(liveTest, 'profile', { profileType: 'dailyProfile', profileId: id })
    const canAddPeriod = (() => {
      const last = draft.periods[draft.periods.length - 1]
      return last.end - last.start >= 2 * minDuration
    })()
    const metrics = draftCurve ? computeProgramMetrics(draft.periods, draftCurve, mainChannels, profilesById, draft.smooth ? 'smooth' : 'raw') : null
    const clippingPeriods = draftCurve
      ? findClippingPeriods(draft.periods, draftCurve, mainChannels, profilesById)
      : new Set()
    // Item 1 (AGENTS_TO_DO.md 2026-09-20) - the footer's own one-line
    // conflict summary, in period order - CSS truncation (not a JS
    // "first N" cutoff) does the "only show what fits" job on its own,
    // simpler and correct at any container width.
    const clippingPeriodLabels = [...clippingPeriods]
      .sort((a, b) => a - b)
      .map((i) => `${minuteToHHMM(draft.periods[i].start)}–${minuteToHHMM(draft.periods[i].end)}`)
      .join(', ')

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

    // Fix (AGENTS_TO_DO.md 2026-09-20, "Day/Month Profiles... жовту
    // підсвітку взагалі видалив") - this row's own `hoveredPeriod` state
    // already existed (wired straight into the diagram's own
    // `hoveredIndex`) but NEVER drove any visible highlight on the row
    // itself - the `<CTable hover>` below just gave every row (including
    // the Add Period one) CoreUI's generic gray `:hover`. Now each real
    // period row gets the SAME `--cui-warning` amber the diagram's own
    // hoveredIndex rect uses, applied per-`<CTableDataCell>` (not the
    // `<CTableRow>` itself - each cell paints its own opaque white
    // background on top of the row's, a plain HTML table quirk, same
    // fix Month/Year Profiles needed), and `hover` is dropped from the
    // `<CTable>`s below so the Add Period row - which never sets
    // `hoveredPeriod` - never lights up either.
    const renderPeriodRow = (period, i) => {
      const hoverBg = hoveredPeriod?.id === id && hoveredPeriod?.index === i ? 'rgba(255, 193, 7, 0.18)' : undefined
      return (
        <CTableRow
          key={i}
          onMouseEnter={() => setHoveredPeriod({ id, index: i })}
          onMouseLeave={() => setHoveredPeriod((h) => (h?.id === id ? null : h))}
        >
          <CTableDataCell style={{ whiteSpace: 'nowrap', width: 0, backgroundColor: hoverBg }}>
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
          <CTableDataCell style={{ backgroundColor: hoverBg }}>
            <div
              className={clippingPeriods.has(i) ? 'aq-clip-blink d-inline-block w-100' : undefined}
              title={clippingPeriods.has(i) ? t('This period\'s Light Profile clips at least one channel against the curve\'s own power here - Save is blocked until it fits.') : undefined}
            >
              <CFormSelect
                size="sm"
                value={period.lightProfileId ?? ''}
                onChange={(e) => setPeriodProfile(id, i, e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">{t('- (0W)')}</option>
                {profiles.map((prof) => (
                  <option key={prof.id} value={prof.id}>
                    {prof.icon ? `${prof.icon} ` : ''}
                    {prof.name}
                  </option>
                ))}
              </CFormSelect>
            </div>
          </CTableDataCell>
          <CTableDataCell className="text-end" style={{ width: 0, backgroundColor: hoverBg }}>
            <div className="d-flex justify-content-end">
              <IconButton
                icon={cilArrowTop}
                size="sm"
                variant="ghost"
                disabled={i === 0}
                onClick={() => swapOrder(id, i, -1)}
                ariaLabel={t('Move up')}
              />
              <IconButton
                icon={cilArrowBottom}
                size="sm"
                variant="ghost"
                disabled={i === draft.periods.length - 1}
                onClick={() => swapOrder(id, i, 1)}
                ariaLabel={t('Move down')}
              />
              <IconButton
                icon={cilTrash}
                size="sm"
                variant="ghost"
                color="danger"
                disabled={draft.periods.length <= 1}
                onClick={() => removePeriod(id, i)}
                ariaLabel={t('Remove period')}
              />
            </div>
          </CTableDataCell>
        </CTableRow>
      )
    }

    return (
      <div className="py-1 px-2">
        {/* Same real color-changing blink as Control tab's own
            `aq-overbudget-blink` (AGENTS_TO_DO.md 2026-09-19 item 7) -
            reused here for a clipping period's Light Profile selector
            (2026-09-20 item 1), same "this value is wrong" visual
            language across the plugin. Scoped locally, no shared CSS. */}
        <style>{`
          @keyframes aq-clip-blink {
            0%, 100% { box-shadow: 0 0 0 2px var(--cui-danger, #e55353); border-radius: 0.25rem; }
            50% { box-shadow: 0 0 0 2px transparent; border-radius: 0.25rem; }
          }
          .aq-clip-blink { animation: aq-clip-blink 1s ease-in-out infinite; }
        `}</style>
        {/* Compact 2x2 layout (AGENTS_TO_DO.md 2026-09-09) - Name and the
            Curve/Step selector pair stack in the left column, Description
            fills the right column at the SAME total height as that
            stacked pair - plain flexbox equal-height-columns (default
            `align-items: stretch` on the outer row, `height: '100%'` on
            the textarea), no JS measurement needed. */}
        <div className="mb-2 d-flex gap-2">
          <div className="d-flex flex-column gap-2" style={{ flex: 2 }}>
            <CFormInput
              size="sm"
              placeholder={t('Name')}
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
                title={t('Diagram line style + DMCTW calculation method')}
                value={draft.smooth ? '1' : '0'}
                onChange={(e) => updateDraft(id, { smooth: e.target.value === '1' })}
              >
                <option value="1">{t('Smooth')}</option>
                <option value="0">{t('Raw')}</option>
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
                title={t('Diagram zoom')}
                value={draft.zoom}
                onChange={(e) => updateDraft(id, { zoom: Number(e.target.value) })}
              >
                {ZOOM_OPTIONS.map((z) => (
                  <option key={z} value={z}>
                    {z === 1 ? t('Fit') : `${z}x`}
                  </option>
                ))}
              </CFormSelect>
              <span className="text-body-secondary small text-nowrap align-self-center">{t('Test:')}</span>
              <CFormSelect
                size="sm"
                style={{ width: 'auto' }}
                value={testDurationSec}
                onChange={(e) => updateDraft(id, { testDurationSec: Number(e.target.value) })}
              >
                {TEST_DURATION_OPTIONS_SEC.map((s) => (
                  <option key={s} value={s}>
                    {s} {t('sec')}
                  </option>
                ))}
              </CFormSelect>
              <AquariumTestStopButton
                active={isTestingThis}
                disabled={id === 'new'}
                onStart={() =>
                  startAquariumTest(process.id, {
                    kind: 'profile',
                    profileType: 'dailyProfile',
                    profileId: id,
                    durationMs: testDurationSec * 1000,
                  })
                }
                onStop={() => stopAquariumTest(process.id)}
                label={draft.name || t('Test')}
              />
            </div>
          </div>
          {/* Test/Stop epic (AGENTS_TO_DO.md 2026-09-21) - left column
              widened past 50% (now controls a 5th select + button too),
              Description narrowed below 50% to compensate - same 2:1
              ratio Day Curves' own editor uses (`CCol md={8}`/`{4}`). */}
          <CFormTextarea
            size="sm"
            placeholder={t('Description')}
            style={{ flex: 1, height: 'auto', resize: 'none' }}
            value={draft.description}
            onChange={(e) => updateDraft(id, { description: e.target.value })}
          />
        </div>

        {draftCurve && (
          <AquariumProfileChart
            totalUnits={MINUTES_PER_DAY}
            cellUnits={draftCurve.step_minutes}
            cells={resampleToGrid(draftCurve.points, draftCurve.step_minutes).map((point) => {
              const period = periodAtMinute(draft.periods, point.minute)
              const watts = channelWattsAtCell(period, profilesById, mainChannels, point.powerWatts)
              // `totalW` is the curve's own raw value - same convention
              // the original `ProgramDiagram` always used for its own
              // red line (AGENTS_TO_DO.md 2026-09-15 - "червона лінія
              // не відповідає Day Curves Viewer"), NOT a per-channel-
              // weighted sum, which flatlines to 0 for any period with
              // no assigned Light Profile (a period the curve itself
              // still has real power at) and can otherwise diverge
              // whenever a Light Profile's own spectrum doesn't sum to
              // exactly 100% - both would visibly distort the shape
              // away from what Day Curves shows for the same curve.
              // `plantW` is genuinely per-channel (Plant's own share of
              // that raw value), unlike `totalW` - there's no "raw"
              // equivalent to fall back to for it.
              let plantW = 0
              mainChannels.forEach((ch, i) => {
                if (ch.isPlant) plantW += watts[i]
              })
              return { unit: point.minute, totalW: point.powerWatts, plantW, color: mixCellColor(watts, mainChannels) }
            })}
            maxPower={maxPower}
            showPlantLine={hasPlantChannels}
            cellColor={(c) => c.color}
            smooth={draft.smooth}
            periods={draft.periods}
            hoveredIndex={hoveredPeriod?.id === id ? hoveredPeriod.index : null}
            formatUnitLabel={(m) => (m === MINUTES_PER_DAY ? '24:00' : minuteToHHMM(m))}
            majorUnits={[0, 360, 720, 1080, 1440]}
            minorCandidates={[15, 30, 60, 120]}
            nowUnit={isTestingThis ? testVirtualMinute : undefined}
            zoom={draft.zoom}
          />
        )}

        <div className="d-flex gap-2 mb-2">
          <CTable small borderless className="mb-0" style={{ flex: 1 }}>
            <CTableBody>{col1Periods.map((period, j) => renderPeriodRow(period, j))}</CTableBody>
          </CTable>
          <CTable small borderless className="mb-0" style={{ flex: 1 }}>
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
                        ? t('Move an earlier period boundary first - the last period is already at minimum length')
                        : undefined
                    }
                    onClick={() => addPeriod(id, minDuration)}
                  >
                    {t('Add Period')}
                  </CButton>
                </CTableDataCell>
              </CTableRow>
            </CTableBody>
          </CTable>
        </div>

        <div className="d-flex align-items-center gap-3 my-1">
          {clippingPeriods.size > 0 && (
            // Fix (AGENTS_TO_DO.md 2026-09-20, "не повідомляє, що за
            // конфлікт") - "Conflicting periods: 08:00" alone never said
            // WHAT was wrong. Spelled out: the assigned Light Profile
            // can't deliver the requested spectrum% of the curve's own
            // power on at least one channel without exceeding that
            // channel's own max wattage (`findClippingPeriods`'s own
            // check, above).
            <div
              className="text-danger small text-truncate"
              style={{ flex: '1 1 auto', minWidth: 0 }}
              title={t('These periods\' assigned templates can\'t deliver the requested power on at least one channel: {{clippingPeriodLabels}}', { clippingPeriodLabels })}
            >
              {t('Templates can\'t deliver requested power at:')} {clippingPeriodLabels}
            </div>
          )}
          <div className="d-flex align-items-center justify-content-end gap-3 ms-auto flex-md-shrink-0">
            {hasPlantChannels && metrics && (
              <span className="text-body-secondary small">
                {t('Plant:')} <span style={{ fontWeight: 600 }}>{metrics.plantWh.toFixed(0)} Wh</span>
                {metrics.totalWh > 0 && ` (${((metrics.plantWh / metrics.totalWh) * 100).toFixed(1)}%)`}
              </span>
            )}
            {metrics && (
              <span className="text-body-secondary small">
                {t('Total:')} <span style={{ fontWeight: 600 }}>{metrics.totalWh.toFixed(0)} Wh</span>
              </span>
            )}
            <CButton
              size="sm"
              color="success"
              disabled={busyId === id || clippingPeriods.size > 0}
              title={clippingPeriods.size > 0 ? t('One or more periods clip a channel against the curve\'s own power - fix the blinking selector(s) before saving.') : undefined}
              onClick={() => save(id)}
            >
              {t('Save')}
            </CButton>
            <CButton
              size="sm"
              variant="outline"
              color="secondary"
              disabled={busyId === id}
              onClick={() => (id === 'new' ? cancelNew() : toggleOne(id))}
            >
              {t('Cancel')}
            </CButton>
          </div>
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
            <CTableHeaderCell>{t('Name')}</CTableHeaderCell>
            <CTableHeaderCell>{t('Preview')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Smooth')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Max')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Total')}</CTableHeaderCell>
            <CTableHeaderCell className={WIDE_ONLY}>{t('Max Total')}</CTableHeaderCell>
            <CTableHeaderCell className="text-end">
              <CButton size="sm" variant="outline" color="secondary" disabled={creating} onClick={startNew}>
                {t('Create')}
              </CButton>
            </CTableHeaderCell>
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {creating && (
            <React.Fragment key="new">
              <CTableRow active>
                <CTableDataCell colSpan={7} className="text-body-secondary small border-bottom-0">
                  {t('New program')}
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
            const rowMetrics = computeProgramMetrics(p.periods, rowCurve, mainChannels, profilesById, p.calc_method)
            const rowMax = rowCurve ? Math.max(...rowCurve.points.map((pt) => pt.powerWatts), 0) : 0
            const colSmooth = (
              <CBadge color={p.calc_method === 'smooth' ? 'info' : 'secondary'}>
                {p.calc_method === 'smooth' ? t('Smooth') : t('Raw')}
              </CBadge>
            )
            const colMax = formatSplit(
              rowMax,
              p.plant_max_watts,
              hasPlantChannels,
              'W',
              1,
              t('Peak power (W) this profile\'s own curve declares at any point of the day, across ALL channels - its own ceiling, not scaled by Total/Day.'),
              t('Peak power (W) this profile\'s own curve declares at any point of the day, from PLANT channels only - its own ceiling, not scaled by Total/Day.'),
            )
            const colTotal = formatSplit(
              rowMetrics.totalWh,
              rowMetrics.plantWh,
              hasPlantChannels,
              'Wh',
              0,
              t('Energy (Wh) this profile would deliver over a full day at its own native power, across ALL channels, before any Total/Day scaling.'),
              t('Energy (Wh) this profile would deliver over a full day at its own native power, from PLANT channels only, before any Total/Day scaling.'),
            )
            const colMaxTotal = formatSplit(
              p.max_total_wh,
              p.plant_max_total_wh,
              hasPlantChannels,
              'Wh',
              0,
              t('The largest Total/Day (Wh) this profile could reach via uniform scaling, across ALL channels, before a channel\'s own power cap would distort the spectrum.'),
              t('The largest Total/Day (Wh) this profile could reach via uniform scaling, from PLANT channels only, before a channel\'s own power cap would distort the spectrum.'),
            )
            return (
            <React.Fragment key={p.id}>
              <CTableRow color={p.has_conflict ? 'warning' : undefined}>
                <CTableDataCell title={p.description || undefined} className={noBorderWhenExpanded}>
                  {p.name}
                  {/* on a phone under the name - the name column stays narrow */}
                  {p.is_active && <span className="text-body-secondary small d-block d-md-inline ms-md-2">{t('(active)')}</span>}
                </CTableDataCell>
                <CTableDataCell className={noBorderWhenExpanded}>
                  <AquariumProgramPreview
                    periods={p.periods}
                    curve={rowCurve}
                    mainChannels={mainChannels}
                    profilesById={profilesById}
                    maxPower={maxPower}
                    smooth={p.calc_method === 'smooth'}
                  />
                </CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colSmooth}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colMax}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colTotal}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, noBorderWhenExpanded)}>{colMaxTotal}</CTableDataCell>
                <CTableDataCell className={`text-end ${noBorderWhenExpanded ?? ''}`}>
                  <div className="d-flex justify-content-end gap-1 ne-row-actions">
                    <DefaultToggle active={p.is_active} disabled={busyId === p.id} onClick={() => setActive(p.id)} label={t('Active')} />
                    <ConfirmDeleteButton
                      itemLabel={p.name}
                      disabled={busyId === p.id || Boolean(deleteBlockReason(p))}
                      title={deleteBlockReason(p) ?? undefined}
                      onConfirm={() => remove(p.id)}
                    />
                    <AquariumTestStopButton
                      active={isSameTestTarget(liveTest, 'profile', { profileType: 'dailyProfile', profileId: p.id })}
                      onStart={() => testProgram(p.id)}
                      onStop={() => stopAquariumTest(process.id)}
                      label={p.name}
                    />
                    <ExpandToggleButton expanded={isExpanded(p.id)} onClick={() => toggleRow(p)} />
                  </div>
                </CTableDataCell>
              </CTableRow>
              {isExpanded(p.id) && (
                <CTableRow>
                  <CTableDataCell colSpan={7} className="p-0">
                    <NarrowFields
                      fields={[
                        { label: t('Smooth'), value: colSmooth },
                        { label: t('Max'), value: colMax },
                        { label: t('Total'), value: colTotal },
                        { label: t('Max Total'), value: colMaxTotal },
                      ]}
                    />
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
