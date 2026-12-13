import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  CAlert,
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CFormSelect,
  CInputGroup,
  CInputGroupText,
} from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilPowerStandby } from '@coreui/icons'
import { api, request } from 'src/api/client'
import SubTabs from 'src/components/SubTabs'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import AquariumLightControlTemplatesTab from './AquariumLightControlTemplatesTab'
import AquariumLightControlPowerCurvesTab from './AquariumLightControlPowerCurvesTab'
import AquariumLightControlProgramsTab from './AquariumLightControlProgramsTab'
import AquariumLightControlWeekProfilesTab from './AquariumLightControlWeekProfilesTab'
import AquariumLightControlMonthProfilesTab from './AquariumLightControlMonthProfilesTab'
import AquariumLightControlYearProfilesTab from './AquariumLightControlYearProfilesTab'
import AquariumProfileChart from './AquariumProfileChart'
import AquariumTestStopButton from './AquariumTestStopButton'
import { LightBulbLevelIcon, PlantLevelIcon, powerLevel } from './AquariumPowerLevelIcons'
import {
  TEST_DURATION_OPTIONS_SEC,
  DEFAULT_TEST_DURATION_SEC,
  startAquariumTest,
  stopAquariumTest,
  isSameTestTarget,
  useTestVirtualMinute,
} from './aquariumTest'
import { TOTAL_POWER_COLOR } from './theme'
import { ControlTabIcon, CurvesTabIcon, DayTabIcon, MonthTabIcon, SpectrumTabIcon, WeekTabIcon, YearTabIcon } from './tabIcons'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-light-control')

// A real board's channel fault codes (firmware src/config.h ChannelState, 10+).
const BOARD_FAULT_TEXT = {
  10: 'its current sensor (INA219) does not answer',
  11: 'over its power limit',
  12: 'open string - no current at the set duty',
  13: 'current without PWM - the driver is stuck on',
}

// Labels renamed 2026-09-12 (Seasons/profile-hierarchy spec,
// AGENTS_TO_DO.md) - these three become the bottom three levels of a
// planned 6-level profile hierarchy, so "Programs"/"Light Profiles"/
// "Power Curves" become "Day Profiles"/"Spectrum Profiles"/"Day
// Curves" - label-only rename, `key` values and underlying entities/
// routes/DB tables are untouched (still `light_programs`/
// `light_templates`/`power_curves`). "Week Profiles" (step 3), "Month
// Profiles" (step 4), and "Year Profiles" (step 5) complete the three
// new levels above Day Profiles, giving the full planned final order
// (Control, Year, Month, Week, Day Profiles, Day Curves, Spectrum
// Profiles).
// `conflictRoute` (item 2, AGENTS_TO_DO.md 2026-09-20) - only the four
// levels that actually own periods (and so can carry a `has_conflict`
// flag, migration 020) get one; `dailyCurve`/`lightProfile` never do
// (see mpt.ts's own `CONFLICT_CAPABLE`), so their own tabs never show
// a badge.
const TABS = [
  { key: 'control', label: tr('Control'), Icon: ControlTabIcon },
  { key: 'year-profiles', label: tr('Year'), Icon: YearTabIcon, conflictRoute: '/yearly-profiles' },
  { key: 'month-profiles', label: tr('Month'), Icon: MonthTabIcon, conflictRoute: '/monthly-profiles' },
  { key: 'week-profiles', label: tr('Week'), Icon: WeekTabIcon, conflictRoute: '/weekly-profiles' },
  { key: 'programs', label: tr('Day'), Icon: DayTabIcon, conflictRoute: '/light-programs' },
  { key: 'power-curves', label: tr('Day Curves'), Icon: CurvesTabIcon },
  { key: 'templates', label: tr('Spectrum Profiles'), Icon: SpectrumTabIcon },
]

// Every value live-metrics `mode` can report (process.ts's own
// `lightingMode` auto/manual, plus "test" while a Test is running) -
// the Mode badge reserves the width of the widest one.
const MODE_LABELS = ['auto', 'manual', 'test', 'off']

// Fixed width regardless of the current mode (AGENTS_TO_DO.md
// 2026-09-25): every possible label is stacked in the same grid cell and
// only the current one is visible, so the badge is always as wide as the
// widest label - no hardcoded width to drift from the font. Hidden
// labels are also skipped by screen readers.
const modeColor = (mode) =>
  mode === 'manual' ? 'warning' : mode === 'test' ? 'info' : mode === 'off' ? 'secondary' : 'success'
const modeLabels = (mode) =>
  (MODE_LABELS.includes(mode) ? MODE_LABELS : [...MODE_LABELS, mode]).map((m) => (
    <span key={m} style={{ gridArea: '1 / 1', visibility: m === mode ? 'visible' : 'hidden' }}>
      {m.toUpperCase()}
    </span>
  ))
// Control frame variant (AGENTS_TO_DO.md 2026-09-27) - plain bold text in
// the mode's color instead of a badge, same fixed-width grid trick (the
// cell is always as wide as the longest label, so nothing to its right
// moves when the mode changes).
const ModeText = ({ mode }) => (
  <span
    className="fw-bold"
    style={{
      display: 'inline-grid',
      justifyItems: 'center',
      fontSize: '1.3em',
      letterSpacing: '-0.03em',
      // The cell is as wide as MANUAL (the longest label); pull the next
      // item closer so AUTO's leftover space plus the group gap stays small.
      marginRight: '-1.25rem',
      color: `var(--cui-${modeColor(mode)})`,
    }}
  >
    {modeLabels(mode)}
  </span>
)

// The Control tab frame's earlier head (2026-09-27 - 2026-11-11): the mode, Wh/D, Max and the clock on
// the left, the live power large on the right. Not used now - the strip's row heads the frame (the user,
// 2026-11-11: too tall over the chart, but liked - kept to be used again on request). Its styles - the
// Control tab's own .aq-control-* classes.
// eslint-disable-next-line no-unused-vars
const ControlBlockLarge = ({ mode, whDay, overBudget, liveMax, hasPlantChannels, nowMinute, metrics }) => (
    <div className="aq-control-block" data-coreui-theme="dark">
      <div className="aq-control-left">
        <ModeText mode={mode} />
        <div className="aq-control-item" title={tr('Target Wh a day - set in the aquarium\'s Service -> Settings')}>
          <span className={overBudget ? 'aq-overbudget-blink d-inline-block aq-control-muted' : 'aq-control-muted'}>{whDay} Wh/D</span>
        </div>
        <div
          className="aq-control-item"
          title={tr('Max Power - peak power (W) today (Plant/Common), after Total/Day scaling and hardware clamping')}
        >
          <span className="aq-control-muted">
            {tr('Max')}{' '}
            {liveMax
              ? `${hasPlantChannels ? `${liveMax.plant.toFixed(1)}/` : ''}${liveMax.common.toFixed(1)}W`
              : '-'}
          </span>
        </div>
        <div className="aq-control-item aq-control-muted" title={tr('Server Time')}>
          {nowMinute !== null ? (
            <span>
              {minuteToHHMM(nowMinute).slice(0, 2)}
              <span className="aq-colon-blink">:</span>
              {minuteToHHMM(nowMinute).slice(3)}
            </span>
          ) : (
            '-'
          )}
        </div>
      </div>
      <div className="aq-control-right">
        {hasPlantChannels && (
          <div
            className="aq-control-power"
            style={{ color: PLANT_COLOR }}
            title={powerTitle(tr('Plant Power'), metrics.plantPowerW, liveMax?.plant)}
          >
            <PlantLevelIcon
              level={powerLevel(metrics.plantPowerW, liveMax?.plant)}
              height="0.95em"
            />
            <span>
              <span className="aq-control-power-value">{metrics.plantPowerW !== undefined ? metrics.plantPowerW.toFixed(1) : '-'}</span>
              <span className="aq-control-power-unit">W</span>
            </span>
          </div>
        )}
        <div
          className="aq-control-power"
          style={{ color: COMMON_COLOR }}
          title={powerTitle(tr('Light Power'), metrics.totalPowerW, liveMax?.common)}
        >
          <LightBulbLevelIcon
            level={powerLevel(metrics.totalPowerW, liveMax?.common)}
            height="0.95em"
          />
          <span>
            <span className="aq-control-power-value">{metrics.totalPowerW !== undefined ? metrics.totalPowerW.toFixed(1) : '-'}</span>
            <span className="aq-control-power-unit">W</span>
          </span>
        </div>
      </div>
    </div>
)

// "Plant Power, 43%" - share of today's peak (the row's Max), the same
// 100% the level icons use.
const powerTitle = (name, value, max) =>
  value !== undefined && max > 0 ? `${name}, ${Math.round((value / max) * 100)}%` : name

const PLANT_COLOR = 'rgb(46, 184, 92)'
const COMMON_COLOR = TOTAL_POWER_COLOR

// The 6 profile-hierarchy levels (AGENTS_TO_DO.md 2026-09-12 Seasons/
// profile-hierarchy spec) a Control tab "type" selector can pick from -
// `route` is that level's own API path, `list` is the state key holding
// its already-fetched rows below.
const PROFILE_TYPES = [
  { type: 'yearlyProfile', label: tr('Year Profile'), route: '/yearly-profiles' },
  { type: 'monthlyProfile', label: tr('Month Profile'), route: '/monthly-profiles' },
  { type: 'weeklyProfile', label: tr('Week Profile'), route: '/weekly-profiles' },
  { type: 'dailyProfile', label: tr('Day Profile'), route: '/light-programs' },
  { type: 'dailyCurve', label: tr('Day Curve'), route: '/power-curves' },
  { type: 'lightProfile', label: tr('Spectrum Profile'), route: '/light-templates' },
]

// Duplicated from AquariumLightControlProgramsTab.jsx's own module-level
// helpers (same "self-contained widget" convention every other tab file
// in this plugin already follows) - only what's needed to compute a Day
// Profile's own Max/Plant here, nothing else.
const periodAtMinute = (periods, minute) =>
  periods.find((p) => minute >= p.start && minute < p.end) ?? periods[periods.length - 1]
const channelWattsAtCell = (period, profilesById, mainChannels, curvePowerAtCell) => {
  const profile = period?.lightProfileId != null ? profilesById[period.lightProfileId] : null
  return mainChannels.map((ch, i) => {
    if (!ch.enabled || !profile) return 0
    const spectrum = profile.channel_spectrum?.[i] ?? 0
    return (spectrum / 100) * curvePowerAtCell
  })
}

// Also duplicated from AquariumLightControlProgramsTab.jsx (same
// "screen blend" formula, its own doc comment has the full history) -
// needed here for the day diagram's own color band, driven by
// `/dmctw`'s already-resolved `channelWatts` per minute rather than a
// Day Profile's own periods+curve.
const hexToRgb = (hex) => {
  const clean = (hex || '#000000').replace('#', '')
  const n = parseInt(clean, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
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

// the Dashboard strip's proportions
const STRIP_FONT_SHARE = 0.029 // of the strip's width - the aquarium panel's lamp label
const STRIP_BAND_SHARE = 0.27 // of what the row leaves; the curve takes the rest
// The same row heads the Control tab's frame (the user, 2026-11-11 - the large header was too tall): its
// font as large as the narrow row fits (STRIP_NARROW_EM fonts wide), within STRIP_FONT_PX; at least
// STRIP_WIDE_EM fonts wide - the day's target and peak after the mode as well (on the Dashboard - never)
const STRIP_FONT_PX = [14, 24]
const STRIP_NARROW_EM = 21
const STRIP_WIDE_EM = 36

const minuteToHHMM = (minute) => {
  const h = Math.floor(minute / 60) % 24
  const m = minute % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// "1. Control" (Node Aquarium Light.txt) - mode/template/power totals,
// live via the process's own metrics (plugins/aquarium-light-control/
// process.ts's setMetrics call, same mechanism every other process
// panel's own live numbers already use). This top section reflects
// REAL current hardware output and is untouched by the profile-
// hierarchy section below it.
// `controls` - the row above the frame: "all" - the active template and
// the fast test (this panel's own tab); "fastTest" - the fast test alone
// (Processes - the settings live in the aquarium's Service popup,
// AGENTS_TO_DO.md 2026-10-15); "none" - just the control frame (and its
// warnings): the aquarium dashboard's light panel.
const ControlTab = ({ process, controls = 'all', height }) => {
  const live = useProcessLiveState(process.id)
  const metrics = live.metrics ?? process.metrics ?? {}
  const mode = metrics.mode ?? 'auto'
  // the Dashboard strip's own width (controls="strip") - its row's font follows it
  const stripRef = useRef(null)
  const [stripWidth, setStripWidth] = useState(600)
  useLayoutEffect(() => {
    const el = stripRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(([e]) => setStripWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [controls])
  const liveTest = metrics.test ?? null
  const [testDurationSec, setTestDurationSec] = useState(DEFAULT_TEST_DURATION_SEC)
  // a real board's latched channel faults (the process's metrics) and their clearing
  const boardFaults = Array.isArray(metrics.boardFaults) ? metrics.boardFaults : []
  const [clearing, setClearing] = useState(false)
  const [clearError, setClearError] = useState(null)
  const clearFaults = async () => {
    setClearing(true)
    setClearError(null)
    try {
      await api.sendProcessCommand(process.id, 'clearFaults')
    } catch (e) {
      setClearError(e?.message ?? String(e))
    } finally {
      setClearing(false)
    }
  }
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)
  // Fixed system-aggregate ceiling - kept only as the chart's own
  // fallback now (below, `dmctw.referenceCeiling`'s own dynamic ceiling
  // is preferred whenever it's computable). Every OTHER tab's own chart
  // still uses this fixed value directly for cross-template
  // comparability - only Control tab's diagram gets the dynamic one
  // (item 4, AGENTS_TO_DO.md 2026-09-20).
  const maxPower = mainChannels.filter((c) => c.enabled).reduce((sum, c) => sum + (c.maxPowerWatts ?? 0), 0) || 100

  const [profiles, setProfiles] = useState(null)
  useEffect(() => {
    request(`/light-templates?processId=${process.id}`).then(setProfiles)
  }, [process.id])

  // --- Seasons/profile-hierarchy Control section (AGENTS_TO_DO.md
  // 2026-09-13, step 6) - all 6 levels' own lists, so the type<select>'s
  // paired template<select> can show whichever one matches. Stored on
  // the process's own config (`activeProfileType`/`activeProfileId`/
  // `whDay`), same generic `PATCH /processes/:id/config` mechanism
  // ControlNodePanel/ResourceMonitorPanel already use for their own
  // config fields - NOT a new private route.
  //
  // Wired into `process.ts`'s own AUTO-mode output (step 8, 2026-09-13)
  // - `computeDmctw()` (plugins/aquarium-light-control/dmctw.ts) is the
  // real implementation, fetched fresh every orchestrator tick via this
  // plugin's own `/dmctw` route. Confirmed with the user before flipping
  // this live - no physical light-control hardware is connected yet
  // (only the "Aquarium Light Simulation" virtual devices), so this was
  // safe to wire for real rather than staying config-only.
  const [curves, setCurves] = useState(null)
  const [programs, setPrograms] = useState(null)
  const [weekProfiles, setWeekProfiles] = useState(null)
  const [monthProfiles, setMonthProfiles] = useState(null)
  const [yearProfiles, setYearProfiles] = useState(null)
  useEffect(() => {
    request(`/power-curves?processId=${process.id}`).then(setCurves)
    request(`/light-programs?processId=${process.id}`).then(setPrograms)
    request(`/weekly-profiles?processId=${process.id}`).then(setWeekProfiles)
    request(`/monthly-profiles?processId=${process.id}`).then(setMonthProfiles)
    request(`/yearly-profiles?processId=${process.id}`).then(setYearProfiles)
  }, [process.id])

  const listForType = (type) =>
    ({
      dailyCurve: curves,
      lightProfile: profiles,
      dailyProfile: programs,
      weeklyProfile: weekProfiles,
      monthlyProfile: monthProfiles,
      yearlyProfile: yearProfiles,
    })[type]

  const [activeType, setActiveType] = useState(process.config.activeProfileType ?? 'dailyProfile')
  const [activeId, setActiveId] = useState(process.config.activeProfileId ?? null)
  // the daily energy target - set in the aquarium dashboard's Service -> Settings (2026-10-14)
  const whDay = process.config.whDay ?? 0
  // Light power switch (AGENTS_TO_DO.md 2026-09-27) - Off/Auto; default on.
  const [lightOn, setLightOn] = useState(process.config.lightOn !== false)

  // One-time default seed (existing installs have no `activeProfileId`
  // yet) - falls back to whichever Day Profile is already `is_active`,
  // the same row `process.ts`'s own pre-existing (unrelated) `is_active`
  // convention already tracked, so a fresh install doesn't start on an
  // arbitrary empty selection.
  useEffect(() => {
    if (process.config.activeProfileId !== undefined) return
    if (activeType !== 'dailyProfile' || activeId !== null || !programs) return
    const current = programs.find((p) => p.is_active)
    if (current) setActiveId(current.id)
  }, [programs, activeType, activeId, process.config.activeProfileId])

  const profilesById = useMemo(() => Object.fromEntries((profiles ?? []).map((p) => [p.id, p])), [profiles])

  // Native (unscaled by WHDAY) Max/Plant for whichever type+template is
  // selected - only computable today for the three levels that already
  // have a live per-minute/per-channel breakdown somewhere in this
  // plugin (dailyCurve/lightProfile/dailyProfile); Week/Month/Year
  // Profiles have no such computation yet anywhere (that's cascading
  // MPT, the next step) - `null` renders as "-" below, same convention
  // every other "not available yet" value in this tab already uses.
  //
  // `maxTotalWh` (AGENTS_TO_DO.md 2026-09-19 item 5/6) is read straight
  // off the selected row's own already-cascaded `max_total_wh` for
  // every level, not re-derived here - unlike Max/Plant, it has no
  // separate client-side formula anywhere in this tab; mpt.ts's own
  // `computeMpt` is the single source of truth (a 4th independent
  // reimplementation of that scaling-headroom math here would just be
  // another way for it to drift from the server's own).
  //
  // As of the "Max/Max Plant/Max Common" round below, `maxW`/`plantWh`
  // from this function are no longer displayed directly (replaced by
  // `liveMax`, the real WHDAY-scaled/clamped peak read off `dayCells`)
  // - `maxTotalWh` is still needed here for the over-budget blink/
  // warning check further down, so this whole function stays.
  const computeMaxPlant = () => {
    if (activeId === null) return null
    if (activeType === 'dailyCurve') {
      const curve = curves?.find((c) => c.id === activeId)
      if (!curve) return null
      return {
        maxW: Math.max(...curve.points.map((p) => p.powerWatts), 0),
        plantWh: null,
        maxTotalWh: curve.max_total_wh,
      }
    }
    if (activeType === 'lightProfile') {
      const profile = profiles?.find((p) => p.id === activeId)
      if (!profile) return null
      const maxW = profile.base_power_watts
      if (!hasPlantChannels) return { maxW, plantWh: null, maxTotalWh: profile.max_total_wh }
      let plantSpectrum = 0
      let totalSpectrum = 0
      mainChannels.forEach((ch, i) => {
        if (!ch.enabled) return
        const s = profile.channel_spectrum?.[i] ?? 0
        totalSpectrum += s
        if (ch.isPlant) plantSpectrum += s
      })
      const totalWh = maxW * 24
      const plantWh = totalSpectrum > 0 ? totalWh * (plantSpectrum / totalSpectrum) : 0
      return { maxW, plantWh, maxTotalWh: profile.max_total_wh }
    }
    if (activeType === 'dailyProfile') {
      const program = programs?.find((p) => p.id === activeId)
      const curve = curves?.find((c) => c.id === program?.power_curve_id)
      if (!program || !curve) return null
      // `Max` matches the Day Profiles list's own convention exactly
      // (AquariumLightControlProgramsTab.jsx's own `rowMax`) - the
      // underlying curve's own declared ceiling, not a per-cell
      // channel-weighted sum (which would read differently for the
      // same program depending on which Light Profile happens to be
      // active at the single loudest minute - not what "Max" means
      // elsewhere in this UI).
      const hours = curve.step_minutes / 60
      const maxW = Math.max(...curve.points.map((pt) => pt.powerWatts), 0)
      let plantWh = 0
      curve.points.forEach((point) => {
        const period = periodAtMinute(program.periods, point.minute)
        const watts = channelWattsAtCell(period, profilesById, mainChannels, point.powerWatts)
        mainChannels.forEach((ch, i) => {
          if (ch.isPlant) plantWh += watts[i] * hours
        })
      })
      return { maxW, plantWh, maxTotalWh: program.max_total_wh }
    }
    // weeklyProfile/monthlyProfile/yearlyProfile - no live per-minute
    // breakdown to compute from client-side (a container level has no
    // curve of its own), so this reads the already-cascaded MPT
    // AGENTS_TO_DO.md 2026-09-13 step 7 stores on every profile row
    // instead. `null` (rendered "-") only until the row is saved at
    // least once post-step-7 (cascade runs on save, not retroactively).
    const list = listForType(activeType)
    const row = list?.find((r) => r.id === activeId)
    if (!row) return null
    if (row.max_watts === null && row.plant_wh === null) return null
    return { maxW: row.max_watts, plantWh: row.plant_wh, maxTotalWh: row.max_total_wh }
  }
  const maxPlant = computeMaxPlant()

  // Item 7 (AGENTS_TO_DO.md 2026-09-19) - the selected template's own
  // `maxTotalWh` is the largest Total/Day the running process can
  // actually reach without a channel clipping and losing spectrum
  // (process.ts's own `Math.min(targetW, channel.maxPowerWatts)`
  // silently enforces this already). The dial itself stays editable on
  // purpose - the user's own target value is worth preserving even
  // while it's unreachable with the currently-selected template.
  const overBudget = maxPlant?.maxTotalWh != null && whDay > maxPlant.maxTotalWh

  // Item 3 (AGENTS_TO_DO.md 2026-09-20) - the ACTIVE (type, id) row's
  // own `has_conflict`, straight off whichever list this panel already
  // fetched (`listForType`) - `dailyCurve`/`lightProfile` rows simply
  // never have the field (`undefined`, falsy here), correctly read as
  // "never conflicting" (`mpt.ts`'s own `CONFLICT_CAPABLE`). Library-
  // wide conflicts elsewhere (already surfaced via the tab badges/row
  // highlights) are deliberately NOT counted here - only the template
  // actually applied right now should bother the user
  // ("турбуємо користувача тільки тоді, коли він такий темплейт
  // застосовує").
  const activeHasConflict = Boolean(listForType(activeType)?.find((r) => r.id === activeId)?.has_conflict)

  // Control tab's own Test/Stop (step 11) - plays whatever the Type/
  // Template selectors above already have active, at whichever level
  // they're set to (`profileType: activeType`). No spectrumOverride
  // selector here on purpose (unlike Day Curves' own Test) - this
  // button previews EXACTLY what AUTO is already configured to output,
  // so a bare `dailyCurve` selection stays flat here too, matching this
  // same tab's own live AUTO output for that same selection today.
  const isTestingActive = isSameTestTarget(liveTest, 'profile', { profileType: activeType, profileId: activeId })
  const testActiveProfile = () =>
    startAquariumTest(process.id, { kind: 'profile', profileType: activeType, profileId: activeId, durationMs: testDurationSec * 1000 })
  // Accelerated-Test position along the SAME 0-1440 axis the real
  // `nowMinute` marker below already uses - see aquariumTest.js's own
  // `useTestVirtualMinute` header comment for why this needs no new
  // server push.
  const testVirtualMinute = useTestVirtualMinute(liveTest, isTestingActive)

  const activeCalcMethod = useMemo(() => {
    if (activeId === null || activeType === 'lightProfile') return null
    const row = listForType(activeType)?.find((r) => r.id === activeId)
    return row?.calc_method ?? null
  }, [activeType, activeId, curves, programs, weekProfiles, monthProfiles, yearProfiles])

  // Today's actual resolved output (AGENTS_TO_DO.md 2026-09-15 - "діаграма
  // дня... поточний денний темплейт") - the exact same `/dmctw` route
  // `process.ts`'s own AUTO mode reads every tick, reused here rather
  // than re-implementing the Year->Month->Week->Day resolution client-
  // side: whatever level `activeType`/`activeId` actually is, `/dmctw`
  // already walks it down to today's real per-minute per-channel Watts,
  // WHDAY-scaled and hardware-clamped exactly like the real output.
  // Refetched on mount and after either commit below changes what it
  // would resolve to - the whole day's plan doesn't otherwise change
  // tick to tick, unlike `metrics` above (which does, over the live
  // WS `process` domain).
  const [dmctw, setDmctw] = useState(null)
  const reloadDmctw = () => request(`/dmctw?processId=${process.id}`).then(setDmctw).catch(() => setDmctw(null))
  // Also refetched when the SERVER's date rolls over (live metrics'
  // `serverDate`) - `/dmctw` resolves "today" on the server, so a panel
  // left open past midnight would otherwise keep yesterday's day plan -
  // and when the daily energy target changes (set elsewhere now).
  const serverDate = metrics.serverDate ?? null
  useEffect(() => {
    reloadDmctw()
  }, [serverDate, whDay])

  const commitProfile = async (nextType, nextId) => {
    setActiveType(nextType)
    setActiveId(nextId)
    await api.setProcessConfig(process.id, { activeProfileType: nextType, activeProfileId: nextId })
    reloadDmctw()
  }


  const commitLightOn = async (value) => {
    setLightOn(value)
    await api.setProcessConfig(process.id, { lightOn: value })
  }

  // Minute-of-day "now" marker (AquariumProfileChart's own `nowUnit`) -
  // the SERVER's minute from the latest tick (live metrics), the same
  // one it picked `/dmctw`'s row with for the power shown above. The
  // browser's own clock would drift from it by the timezone difference
  // (found live 2026-09-26: browser CEST vs containers in UTC - the
  // marker sat 2h off the plotted value of the power numbers).
  const nowMinute = metrics.serverMinute ?? null

  const dayCells = useMemo(() => {
    if (!dmctw) return null
    return dmctw.rows.map((row) => {
      let totalW = 0
      let plantW = 0
      mainChannels.forEach((ch, i) => {
        if (!ch.enabled) return
        const w = row.channelWatts[i] ?? 0
        totalW += w
        if (ch.isPlant) plantW += w
      })
      return { unit: row.minute, totalW, plantW, color: mixCellColor(row.channelWatts, mainChannels) }
    })
  }, [dmctw, mainChannels])

  // Item 1 (AGENTS_TO_DO.md 2026-09-19, "Max/Max Plant/Max Common"
  // round) - deliberately the LIVE peak read straight off `dayCells`
  // (already WHDAY-scaled and hardware-clamped by `/dmctw`), not the
  // static native `max_watts`/`plant_max_watts` the tables show -
  // confirmed with the user directly ("з урахуванням коефіцієнту
  // WHDAY") this should move as Total/Day moves, unlike the tables'
  // own per-template ceiling.
  const liveMax = useMemo(() => {
    if (!dayCells || dayCells.length === 0) return null
    return {
      common: Math.max(...dayCells.map((c) => c.totalW)),
      plant: Math.max(...dayCells.map((c) => c.plantW)),
    }
  }, [dayCells])

  // The diagram draws `/dmctw`'s own `chartCells` - today's cells
  // (WHDAY-scaled, channel-clamped) that `rows` are sampled from through
  // curveShape.ts; AquariumProfileChart draws the same curve from them,
  // so the line under the "now" marker is exactly the live output above
  // it (AGENTS_TO_DO.md 2026-10-05 - the chart used to run ~half a curve
  // step behind the real output).
  const chartCells = useMemo(() => {
    if (!dmctw) return null
    return dmctw.chartCells.map((c) => ({ unit: c.minute, totalW: c.totalW, plantW: c.plantW, color: mixCellColor(c.channelWatts, mainChannels) }))
  }, [dmctw, mainChannels])

  // Single unified row (2026-09-14 fix - was two visually-disconnected
  // rows split by an `<hr>`, unclear what related to what) - Mode/Type/
  // Template drive AUTO's own output (DMCTW), Total/Day is the WHDAY
  // target itself, and the trailing Plant/Total are the live REAL
  // current output (`process.ts`'s own `setMetrics`, same numbers the
  // old separate live row used to show). Every column left-aligned
  // (AGENTS.md's own Resource Monitor/Control Node style note - labels/
  // fields align left, not centered) and every label/value pair uses
  // the same bold-for-live/regular-for-static weight distinction this
  // tab already established.

  // The aquarium Dashboard's compact strip (`controls="strip"`, the user 2026-11-09): a third of the
  // aquarium panel's height (`height`, px), the same proportion on a phone and a desktop - one row of
  // the mode, the clock and the live power, all one size, then the light band and the day curve. No
  // Wh/D and Max here; the process's own Control tab keeps the whole frame.
  // The strip's row (the Dashboard's, and the Control tab's frame's head): the mode, the clock and the
  // live power, all one size; `wide` - the day's target (Wh/D) and peak (Max) right after the mode, in
  // the muted colour. The mode's cell keeps the widest label's width (nothing moves when it changes),
  // except when wide - the target follows the mode closely there.
  const stripRow = (font, rowH, wide) => {
    const clock = nowMinute !== null ? minuteToHHMM(nowMinute) : '-'
    const watts = (v) => (
      <span>
        {v !== undefined ? v.toFixed(1) : '-'}
        <span className="aq-strip-unit">W</span>
      </span>
    )
    return (
      <div className="aq-strip-row" style={{ height: rowH, fontSize: font }} data-coreui-theme="dark">
        <span className="aq-strip-left">
          <span
            className="fw-bold"
            style={{ display: 'inline-grid', justifyItems: 'start', color: `var(--cui-${modeColor(mode)})` }}
          >
            {wide ? mode.toUpperCase() : modeLabels(mode)}
          </span>
          {wide && (
            <>
              <span
                className={overBudget ? 'aq-overbudget-blink' : undefined}
                title={tr("Target Wh a day - set in the aquarium's Service -> Settings")}
              >
                {whDay} Wh/D
              </span>
              <span
                title={tr('Max Power - peak power (W) today (Plant/Common), after Total/Day scaling and hardware clamping')}
              >
                {tr('Max')}{' '}
                {liveMax ? `${hasPlantChannels ? `${liveMax.plant.toFixed(1)}/` : ''}${liveMax.common.toFixed(1)}W` : '-'}
              </span>
            </>
          )}
        </span>
        <span title={tr('Server Time')}>
          {clock.slice(0, 2)}
          <span className="aq-strip-colon">:</span>
          {clock.slice(3)}
        </span>
        {hasPlantChannels && (
          <span className="aq-strip-item" style={{ color: PLANT_COLOR }} title={powerTitle(tr('Plant Power'), metrics.plantPowerW, liveMax?.plant)}>
            <PlantLevelIcon level={powerLevel(metrics.plantPowerW, liveMax?.plant)} height="1em" />
            {watts(metrics.plantPowerW)}
          </span>
        )}
        <span className="aq-strip-item" style={{ color: COMMON_COLOR }} title={powerTitle(tr('Light Power'), metrics.totalPowerW, liveMax?.common)}>
          {/* the bulb is drawn in the lower 80 % of its box: larger and lifted, so it matches the plant
              icon and sits on the text's middle */}
          <span style={{ transform: 'translateY(-0.12em)' }}>
            <LightBulbLevelIcon level={powerLevel(metrics.totalPowerW, liveMax?.common)} height="1.2em" />
          </span>
          {watts(metrics.totalPowerW)}
        </span>
      </div>
    )
  }
  // the row's own styles; its padding-top lowers the text by 0.05 em - capitals and digits have no
  // descenders, so centred by their line box they sat higher than the middle (the user, 2026-11-11:
  // 14 px above, 16-17 below at 2x)
  const stripCss = `
    .aq-strip-row { display: flex; align-items: center; gap: 1.1em; padding: 0.1em 0.8em 0;
      background: linear-gradient(180deg, #2d323d 0%, #16181d 100%); color: var(--cui-secondary-color);
      font-variant-numeric: tabular-nums; white-space: nowrap; line-height: 1; }
    .aq-strip-left { display: flex; align-items: center; gap: 1.1em; margin-right: auto; }
    .aq-strip-item { display: flex; align-items: center; gap: 0.3em; }
    .aq-strip-unit { font-size: 0.6em; margin-left: 0.08em; opacity: 0.85; }
    @keyframes aq-strip-colon { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
    .aq-strip-colon { animation: aq-strip-colon 1s step-end infinite; }
    @keyframes aq-overbudget-blink {
      0%, 100% { box-shadow: 0 0 0 2px var(--cui-danger, #e55353); border-radius: 0.25rem; }
      50% { box-shadow: 0 0 0 2px transparent; border-radius: 0.25rem; }
    }
    .aq-overbudget-blink { animation: aq-overbudget-blink 1s ease-in-out infinite; }
  `

  // The aquarium Dashboard's compact strip (`controls="strip"`, the user 2026-11-09): a third of the
  // aquarium panel's height (`height`, px), the same proportion on a phone and a desktop - the row
  // (never wide here), then the light band and the day curve. The process's own Control tab - the same
  // row over its full chart.
  if (controls === 'strip') {
    const h = Math.max(72, Math.round(height ?? 120))
    // the row's font follows the strip's width - the size of the lamp's label in the aquarium panel
    // under it (the same width); the row is 1.5 fonts high, the band and the curve share the rest
    const font = Math.max(10, stripWidth * STRIP_FONT_SHARE)
    const rowH = Math.round(font * 1.5)
    // the band as before the row was lowered (2026-11-09: font x 2 -> x 1.5) - only the curve grew
    const bandH = Math.round((h - Math.round(font * 2) - 4) * STRIP_BAND_SHARE)
    const curveH = h - rowH - bandH - 4
    return (
      <div className="aq-strip" ref={stripRef} style={{ height: h }}>
        <style>{`
          .aq-strip { border: 2px solid #000; border-radius: 4px; overflow: hidden; background: #000; }
          ${stripCss}
          /* the chart's pan container: no bottom margin (Bootstrap's mb-1), no scroll bar, no svg gaps */
          .aq-strip > .mb-1 { margin-bottom: 0 !important; overflow: hidden !important; }
          .aq-strip svg { display: block; }
        `}</style>
        {stripRow(font, rowH, false)}
        {chartCells && (
          <AquariumProfileChart
            totalUnits={1440}
            cellUnits={dmctw.chartCellUnits}
            cells={chartCells}
            maxPower={dmctw.referenceCeiling.common ?? maxPower}
            showPlantLine={hasPlantChannels}
            cellColor={(c) => c.color}
            smooth={dmctw.calcMethod === 'smooth'}
            formatUnitLabel={(m) => (m === 1440 ? '24:00' : minuteToHHMM(m))}
            majorUnits={[0, 360, 720, 1080, 1440]}
            minorCandidates={[60, 120, 180]}
            periods={dmctw.periods}
            topSeam
            nowUnit={testVirtualMinute ?? nowMinute}
            curveHeight={curveH}
            bandHeight={bandH}
            axisLabels={false}
          />
        )}
      </div>
    )
  }

  return (
    <div>
      {/* Item 7 (AGENTS_TO_DO.md 2026-09-19) - a real color-changing
          blink (not just opacity, unlike the header's own
          `wem-blink-ring`) so it reads as "this value is wrong" at a
          glance, not "this is merely live/updating". Scoped to this
          component via a plain class name, no new shared/core CSS. */}
      <style>{`
        @keyframes aq-overbudget-blink {
          0%, 100% { box-shadow: 0 0 0 2px var(--cui-danger, #e55353); border-radius: 0.25rem; }
          50% { box-shadow: 0 0 0 2px transparent; border-radius: 0.25rem; }
        }
        .aq-overbudget-blink { animation: aq-overbudget-blink 1s ease-in-out infinite; }

        /* Control frame (AGENTS_TO_DO.md 2026-09-27): one 2px rounded
           border around the control block + light band + power curves.
           Border/background are variables - the user picks final colors. */
        .aq-control-frame {
          --aq-frame-border: #000000;
          --aq-control-bg: linear-gradient(180deg, #2d323d 0%, #16181d 100%);
          border: 2px solid var(--aq-frame-border);
          border-radius: 7px;
          overflow: hidden;
        }
        .aq-control-frame > .mb-1 { margin-bottom: 0 !important; }
        .aq-control-block {
          background: var(--aq-control-bg);
          color: var(--cui-body-color);
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          column-gap: 2.5rem;
          row-gap: 1rem;
          padding: 1rem 1.5rem;
          font-size: 1.5rem;
          line-height: 1.2;
          /* Equal-width digits - changing live values (clock, power) don't
             resize their cells and shift the centered row. */
          font-variant-numeric: tabular-nums;
        }
        /* Two groups: controls (content width, hugging the left) and live
           power (takes the rest, centered). Grow factors 1 vs 1000 give the
           right group practically all spare width on a shared line, while
           a group wrapped onto its own line still stretches to full width. */
        .aq-control-left,
        .aq-control-right {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          row-gap: 1rem;
        }
        .aq-control-left { flex: 1 1 auto; column-gap: 2rem; }
        .aq-control-right { flex: 1000 1 auto; column-gap: 2.5rem; }
        .aq-control-item { display: flex; align-items: center; gap: 0.5rem; white-space: nowrap; }
        .aq-control-muted { color: var(--cui-secondary-color); }
        .aq-control-stepper .btn,
        .aq-control-stepper .form-control { font-size: 1.5rem; line-height: 1.2; padding: 0.25rem 0.75rem; }
        .aq-control-stepper .form-control { flex: 0 0 6.5rem !important; text-align: center; }
        .aq-control-power {
          display: flex;
          align-items: center;
          gap: 0.3em;
          font-size: 3rem;
          font-weight: 700;
          line-height: 1;
          white-space: nowrap;
        }
        .aq-control-power-value { display: inline-block; min-width: 4ch; text-align: right; }
        .aq-control-power-unit { font-size: 0.45em; font-weight: 400; margin-left: 0.08em; opacity: 0.85; }
        @keyframes aq-colon-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
        .aq-colon-blink { animation: aq-colon-blink 1s step-end infinite; }
        /* a phone: the label over the group, the group as wide as the screen - the template select
           takes what the type select and the buttons leave */
        @media (max-width: 767.98px) {
          .aq-active-template { flex-wrap: wrap; width: 100%; }
          .aq-active-template > .input-group { flex: 1 1 100%; min-width: 0; }
          .aq-active-template > .input-group > .form-select { flex: 1 1 0 !important; min-width: 0; }
          .aq-active-template > .input-group > .form-select:first-of-type { flex: 0 0 7rem !important; }
        }
      `}</style>
      {/* A real board's latched faults: the node keeps such a channel off until cleared - after the
          cause is fixed (a channel still faulty latches again at once). */}
      {controls !== 'none' && boardFaults.length > 0 && (
        <CAlert color="danger" className="d-flex flex-wrap align-items-center column-gap-3 row-gap-2 py-2 mb-2">
          <div className="me-auto">
            <strong>{tr('The light node keeps these channels off:')}</strong>
            {boardFaults.map((f) => (
              <div key={f.channel}>
                {f.name}: {tr(BOARD_FAULT_TEXT[f.state] ?? 'fault')}
              </div>
            ))}
            {clearError && <div className="small">{clearError}</div>}
          </div>
          {metrics.canClearFaults && (
            <CButton color="danger" variant="outline" size="sm" disabled={clearing} onClick={clearFaults}>
              {tr('Clear faults')}
            </CButton>
          )}
        </CAlert>
      )}
      {/* One row (AGENTS_TO_DO.md 2026-09-27): what AUTO plays + this tab's
          own Test/Stop. Mode, Total/Day, Max, the clock and live power
          moved into the control frame below the row. Type + Template +
          Smooth stay one joined input group (AGENTS_TO_DO.md 2026-09-25):
          Smooth is a read-only input-group-text tinted like its old badge;
          the conflict blink sits on the Template select itself (a wrapper
          div would break the joined borders), `zIndex` lifts its
          box-shadow above the neighbouring Smooth cell. */}
      {controls !== 'none' && (
      <div className="d-flex flex-wrap align-items-center column-gap-4 row-gap-2">
        {controls === 'all' && (
        <div className="d-flex align-items-center gap-2 aq-active-template">
          <span className="text-body-secondary small text-nowrap">{tr('Active Template:')}</span>
          <CInputGroup size="sm" className="flex-nowrap">
            {/* Off/Auto switch - Off silences AUTO only; Manual and Test
                keep working in both states. */}
            <CButton
              color={lightOn ? 'success' : 'secondary'}
              onClick={() => commitLightOn(!lightOn)}
              title={tr('Power On/Off')}
              aria-pressed={lightOn}
            >
              <CIcon icon={cilPowerStandby} />
            </CButton>
            <CFormSelect
              style={{ flex: '0 0 10rem' }}
              value={activeType}
              onChange={(e) => commitProfile(e.target.value, null)}
              aria-label={tr('Template type')}
            >
              {PROFILE_TYPES.map(({ type, label }) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
            </CFormSelect>
            <CFormSelect
              className={activeHasConflict ? 'aq-overbudget-blink' : undefined}
              style={{ flex: '0 0 16rem', zIndex: activeHasConflict ? 5 : undefined }}
              value={activeId ?? ''}
              onChange={(e) => commitProfile(activeType, e.target.value ? Number(e.target.value) : null)}
              aria-label={tr('Template')}
            >
              <option value="">{tr('- none -')}</option>
              {(listForType(activeType) ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.max_total_wh != null ? tr('{{name}}, {{toFixed}}Wh/day', { name: t.name, toFixed: t.max_total_wh.toFixed(0) }) : t.name}
                </option>
              ))}
            </CFormSelect>
            <CInputGroupText
              className={
                activeCalcMethod ? (activeCalcMethod === 'smooth' ? 'text-bg-info' : 'text-bg-secondary') : undefined
              }
              style={{ width: '4.5rem' }}
              title={tr('Calculation method of the active template')}
            >
              {activeCalcMethod ? (activeCalcMethod === 'smooth' ? tr('Smooth') : tr('Raw')) : '-'}
            </CInputGroupText>
          </CInputGroup>
        </div>
        )}
        <div className="d-flex align-items-center gap-2">
          <span className="text-body-secondary small text-nowrap">{tr('Fast Test:')}</span>
          <CInputGroup size="sm" className="flex-nowrap">
            <CFormSelect
              style={{ flex: '0 0 6rem' }}
              value={testDurationSec}
              onChange={(e) => setTestDurationSec(Number(e.target.value))}
              aria-label={tr('Test duration')}
            >
              {TEST_DURATION_OPTIONS_SEC.map((s) => (
                <option key={s} value={s}>
                  {s} {tr('sec')}
                </option>
              ))}
            </CFormSelect>
            <AquariumTestStopButton
              active={isTestingActive}
              disabled={activeId === null}
              onStart={testActiveProfile}
              onStop={() => stopAquariumTest(process.id)}
            />
          </CInputGroup>
        </div>
      </div>
      )}

      {/* Control frame (AGENTS_TO_DO.md 2026-09-27) - control block, light
          band and power curves as one bordered unit. The block's own
          `data-coreui-theme="dark"` keeps its CoreUI controls/text legible
          on the dark background in either page theme. Only the live power
          numbers are bold - everything else here is secondary. */}
      <div className={controls === 'none' ? 'aq-control-frame' : 'aq-control-frame mt-3'}>
        <div ref={stripRef}>
          <style>{stripCss}</style>
          {(() => {
            const font = Math.min(STRIP_FONT_PX[1], Math.max(STRIP_FONT_PX[0], stripWidth / STRIP_NARROW_EM))
            return stripRow(font, Math.round(font * 1.5), stripWidth >= font * STRIP_WIDE_EM)
          })()}
        </div>
        {/* the earlier, larger head (kept - the user may ask for it again, 2026-11-11):
            <ControlBlockLarge mode={mode} whDay={whDay} overBudget={overBudget} liveMax={liveMax}
              hasPlantChannels={hasPlantChannels} nowMinute={nowMinute} metrics={metrics} /> */}

        {chartCells && (
          <AquariumProfileChart
            totalUnits={1440}
            cellUnits={dmctw.chartCellUnits}
            cells={chartCells}
            maxPower={dmctw.referenceCeiling.common ?? maxPower}
            showPlantLine={hasPlantChannels}
            cellColor={(c) => c.color}
            smooth={dmctw.calcMethod === 'smooth'}
            formatUnitLabel={(m) => (m === 1440 ? '24:00' : minuteToHHMM(m))}
            majorUnits={[0, 360, 720, 1080, 1440]}
            minorCandidates={[15, 30, 60, 120]}
            periods={dmctw.periods}
            topSeam
            nowUnit={testVirtualMinute ?? nowMinute}
          />
        )}
      </div>

      {overBudget && (
        // No `color="danger"` on purpose (AGENTS_TO_DO.md 2026-09-19 item
        // 7 - "без активації фону danger"/"пояснити м'яко") - the blinking
        // Total/Day input above already carries the urgency, this is just
        // the explanation, so it stays a calmer `warning`.
        <CAlert color="warning" className="mt-3 mb-0">
          {tr('The selected template can\'t reach a Total/Day of')} {whDay}{tr('Wh - its own maximum is')}{' '}
          {maxPlant.maxTotalWh.toFixed(0)}{tr('Wh before the spectrum would shift. Choose a different template, or lower the Total/Day target.')}
        </CAlert>
      )}
      {activeHasConflict && (
        // Item 3 (AGENTS_TO_DO.md 2026-09-20) - a DIFFERENT problem than
        // overBudget above (a period already clips at native scale,
        // independent of Total/Day) - the blinking Template selector
        // above already carries the urgency, same calmer `warning` here.
        <CAlert color="warning" className={overBudget ? 'mt-2 mb-0' : 'mt-3 mb-0'}>
          {tr('The active template has at least one period that clips a channel against its own curve, regardless of Total/Day - see its own tab (row highlighted) for which period.')}
        </CAlert>
      )}
    </div>
  )
}

/**
 * Expandable-row detail for the "aquarium-light-control" process kind
 * (`Node Aquarium Light.txt`/`Node Aquarium Light Control Panel.txt`,
 * AGENTS_TO_DO.md 2026-08-23, 2026-09-01 Light Program Editor roadmap
 * for the "Light Profiles"/"Power Curves" rename+addition) - a tab
 * strip + conditionally-rendered content (not `CTabContent`/`CTabPanel`,
 * so an inactive tab doesn't keep fetching). The strip is the shared
 * sub-tab one (src/components/SubTabs, 2026-10-15).
 *
 * This process kind's own *runner* lives in a target project's own
 * plugins/aquarium-light-control/process.ts (not nexus-edge core) -
 * same split control-node/weather-control already established.
 */
const AquariumLightControlPanel = ({ process }) => {
  const [activeTab, setActiveTab] = useState('control')

  // Item 2 (AGENTS_TO_DO.md 2026-09-20) - "Icon+TabName+ERRORS_COUNT"
  // per tab, independent of whichever tab is currently open (a switched-
  // away tab's own component unmounts - AquariumLightControlPanel.jsx's
  // own header comment on why - so the count has to live here instead).
  // Refetched on every tab switch (cheap at this project's own scale,
  // same "a handful of profiles" reasoning dmctw.ts's own header comment
  // already uses to justify not caching) rather than wiring a dedicated
  // live-push channel just for this.
  const [conflictCounts, setConflictCounts] = useState({})
  useEffect(() => {
    let cancelled = false
    Promise.all(
      TABS.filter((t) => t.conflictRoute).map((t) =>
        request(`${t.conflictRoute}?processId=${process.id}`).then((rows) => [t.key, rows.filter((r) => r.has_conflict).length]),
      ),
    ).then((entries) => {
      if (!cancelled) setConflictCounts(Object.fromEntries(entries))
    })
    return () => {
      cancelled = true
    }
  }, [activeTab, process.id])

  return (
    <div className="pt-0 pb-3 px-2">
      {/* the shared sub-tab strip (src/components/SubTabs, 2026-10-15) - in
          the aquarium's Service popup it sits under the popup's tabs */}
      <SubTabs
        tabs={TABS.map(({ key, label, Icon }) => ({
          key,
          label,
          icon: <Icon />,
          badge: conflictCounts[key] > 0 && <CBadge color="danger">{conflictCounts[key]}</CBadge>,
        }))}
        tab={activeTab}
        onChange={setActiveTab}
        size="md"
      />
      {activeTab === 'control' && <ControlTab process={process} />}
      {activeTab === 'year-profiles' && <AquariumLightControlYearProfilesTab process={process} />}
      {activeTab === 'month-profiles' && <AquariumLightControlMonthProfilesTab process={process} />}
      {activeTab === 'week-profiles' && <AquariumLightControlWeekProfilesTab process={process} />}
      {activeTab === 'programs' && <AquariumLightControlProgramsTab process={process} />}
      {activeTab === 'templates' && <AquariumLightControlTemplatesTab process={process} />}
      {activeTab === 'power-curves' && <AquariumLightControlPowerCurvesTab process={process} />}
    </div>
  )
}

/**
 * The light process's row in Processes: the whole panel with its tabs - a
 * light node may run without an aquarium (2026-12-06; from 2026-10-15 to
 * then the row had the control frame only, the library being edited in the
 * aquarium's Service -> Main Light - which a light of its own lacks).
 */
export const AquariumLightControlProcessPanel = ({ process }) => (
  <div className="pt-0 pb-3 px-2">
    <AquariumLightControlPanel process={process} />
  </div>
)

/** A Dashboard card per light: its control frame and the fast test only. */
export const AquariumLightControlCard = ({ process }) => (
  <div className="pt-0 pb-3 px-2">
    <ControlTab process={process} controls="fastTest" />
  </div>
)

export default AquariumLightControlPanel
// The Control tab on its own - also the aquarium dashboard's Main Light tab
// (plugins/aquarium-dashboard, AGENTS_TO_DO.md 2026-10-06).
export { ControlTab as AquariumLightControlTab }
// The aquarium Dashboard's compact light strip (2026-11-09) - `height` in px.
export const AquariumLightStrip = ({ process, height }) => <ControlTab process={process} controls="strip" height={height} />
