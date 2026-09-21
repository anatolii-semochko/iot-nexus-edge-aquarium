import React, { useEffect, useMemo, useState } from 'react'
import { CBadge, CCol, CFormSelect, CRow, CTab, CTabList, CTabs } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import {
  cilCalendar,
  cilCalendarCheck,
  cilEqualizer,
  cilGrid,
  cilLightbulb,
  cilLoopCircular,
  cilSpeedometer,
} from '@coreui/icons'
import { api, request } from 'src/api/client'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import NumericStepper from 'src/views/devices/NumericStepper'
import AquariumLightControlTemplatesTab from './AquariumLightControlTemplatesTab'
import AquariumLightControlPowerCurvesTab from './AquariumLightControlPowerCurvesTab'
import AquariumLightControlProgramsTab from './AquariumLightControlProgramsTab'
import AquariumLightControlWeekProfilesTab from './AquariumLightControlWeekProfilesTab'
import AquariumLightControlMonthProfilesTab from './AquariumLightControlMonthProfilesTab'
import AquariumLightControlYearProfilesTab from './AquariumLightControlYearProfilesTab'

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
const TABS = [
  { key: 'control', label: 'Control', icon: cilSpeedometer },
  { key: 'year-profiles', label: 'Year Profiles', icon: cilLoopCircular },
  { key: 'month-profiles', label: 'Month Profiles', icon: cilCalendarCheck },
  { key: 'week-profiles', label: 'Week Profiles', icon: cilGrid },
  { key: 'programs', label: 'Day Profiles', icon: cilCalendar },
  { key: 'power-curves', label: 'Day Curves', icon: cilEqualizer },
  { key: 'templates', label: 'Spectrum Profiles', icon: cilLightbulb },
]

// The 6 profile-hierarchy levels (AGENTS_TO_DO.md 2026-09-12 Seasons/
// profile-hierarchy spec) a Control tab "type" selector can pick from -
// `route` is that level's own API path, `list` is the state key holding
// its already-fetched rows below.
const PROFILE_TYPES = [
  { type: 'yearlyProfile', label: 'Year Profile', route: '/yearly-profiles' },
  { type: 'monthlyProfile', label: 'Month Profile', route: '/monthly-profiles' },
  { type: 'weeklyProfile', label: 'Week Profile', route: '/weekly-profiles' },
  { type: 'dailyProfile', label: 'Day Profile', route: '/light-programs' },
  { type: 'dailyCurve', label: 'Day Curve', route: '/power-curves' },
  { type: 'lightProfile', label: 'Spectrum Profile', route: '/light-templates' },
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

// "1. Control" (Node Aquarium Light.txt) - mode/template/power totals,
// live via the process's own metrics (plugins/aquarium-light-control/
// process.ts's setMetrics call, same mechanism every other process
// panel's own live numbers already use). This top section reflects
// REAL current hardware output and is untouched by the profile-
// hierarchy section below it.
const ControlTab = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const metrics = live.metrics ?? process.metrics ?? {}
  const mode = metrics.mode ?? 'auto'
  const mainChannels = process.config.mainChannels ?? []
  const hasPlantChannels = mainChannels.some((c) => c.enabled && c.isPlant)

  const [profiles, setProfiles] = useState(null)
  useEffect(() => {
    request('/light-templates').then(setProfiles)
  }, [])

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
    request('/power-curves').then(setCurves)
    request('/light-programs').then(setPrograms)
    request('/weekly-profiles').then(setWeekProfiles)
    request('/monthly-profiles').then(setMonthProfiles)
    request('/yearly-profiles').then(setYearProfiles)
  }, [])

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
  const [whDay, setWhDay] = useState(process.config.whDay ?? 0)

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
  const computeMaxPlant = () => {
    if (activeId === null) return null
    if (activeType === 'dailyCurve') {
      const curve = curves?.find((c) => c.id === activeId)
      if (!curve) return null
      return { maxW: Math.max(...curve.points.map((p) => p.powerWatts), 0), plantWh: null }
    }
    if (activeType === 'lightProfile') {
      const profile = profiles?.find((p) => p.id === activeId)
      if (!profile) return null
      const maxW = profile.base_power_watts
      if (!hasPlantChannels) return { maxW, plantWh: null }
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
      return { maxW, plantWh }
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
      return { maxW, plantWh }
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
    return { maxW: row.max_watts, plantWh: row.plant_wh }
  }
  const maxPlant = computeMaxPlant()

  const commitProfile = async (nextType, nextId) => {
    setActiveType(nextType)
    setActiveId(nextId)
    await api.setProcessConfig(process.id, { activeProfileType: nextType, activeProfileId: nextId })
  }

  const commitWhDay = async (value) => {
    setWhDay(value)
    await api.setProcessConfig(process.id, { whDay: value })
  }

  // "До візуалізації назви темплейту додаємо добову Вт/год" (AGENTS_TO_DO.md
  // 2026-09-01 Light Program Editor roadmap step 10, the original spec's
  // own example: "Active Plant with Siesta (180/432Wh)"). Well-defined
  // here without needing a Power Curve - MANUAL mode holds a Light
  // Profile's own `base_power_watts` constant indefinitely once
  // selected (plugins/aquarium-light-control/process.ts's own MANUAL
  // branch), so "if this ran all day" is just `base_power_watts * 24`,
  // no curve integral needed (unlike the Power Curves tab's own dropped
  // %Plant attempt, which genuinely had no "total" to work from).
  const activeProfile = profiles?.find((p) => p.name === metrics.templateName)
  let whSuffix = null
  if (activeProfile) {
    const totalWh = activeProfile.base_power_watts * 24
    if (!hasPlantChannels) {
      whSuffix = `(${totalWh.toFixed(0)}Wh)`
    } else {
      let plantSpectrum = 0
      let totalSpectrum = 0
      mainChannels.forEach((ch, i) => {
        if (!ch.enabled) return
        const s = activeProfile.channel_spectrum?.[i] ?? 0
        totalSpectrum += s
        if (ch.isPlant) plantSpectrum += s
      })
      const plantWh = totalSpectrum > 0 ? totalWh * (plantSpectrum / totalSpectrum) : 0
      whSuffix = `(${plantWh.toFixed(0)} / ${totalWh.toFixed(0)}Wh)`
    }
  }

  return (
    <>
      <CRow className="g-4">
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Mode</div>
          <CBadge
            color={mode === 'manual' ? 'warning' : 'success'}
            className="px-3 py-2"
            style={{ fontSize: '1rem' }}
          >
            {mode.toUpperCase()}
          </CBadge>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Template</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
            {metrics.templateName ?? (mode === 'manual' ? 'OFF' : '-')}
          </div>
          {whSuffix && <div className="text-body-secondary small">{whSuffix}</div>}
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Plant power</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
            {metrics.plantPowerW !== undefined ? `${metrics.plantPowerW.toFixed(1)}W` : '-'}
          </div>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Total power</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
            {metrics.totalPowerW !== undefined ? `${metrics.totalPowerW.toFixed(1)}W` : '-'}
          </div>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Non-plant power</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
            {metrics.nonPlantPowerW !== undefined ? `${metrics.nonPlantPowerW.toFixed(1)}W` : '-'}
          </div>
        </CCol>
      </CRow>

      <hr className="my-4" />

      <div className="text-body-secondary small mb-2">
        Seasons profile - drives AUTO output live (DMCTW, step 8)
      </div>
      <CRow className="g-4 align-items-end">
        <CCol xs="auto">
          <div className="text-body-secondary small">Type</div>
          <CFormSelect
            size="sm"
            style={{ width: '10rem' }}
            value={activeType}
            onChange={(e) => commitProfile(e.target.value, null)}
          >
            {PROFILE_TYPES.map(({ type, label }) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </CFormSelect>
        </CCol>
        <CCol xs="auto" style={{ minWidth: '12rem' }}>
          <div className="text-body-secondary small">Template</div>
          <CFormSelect
            size="sm"
            value={activeId ?? ''}
            onChange={(e) => commitProfile(activeType, e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">- none -</option>
            {(listForType(activeType) ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </CFormSelect>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Max</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>
            {maxPlant ? `${maxPlant.maxW.toFixed(1)}W` : '-'}
          </div>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Plant</div>
          <div style={{ fontSize: '1.25rem', fontWeight: 600 }}>
            {maxPlant?.plantWh != null ? `${maxPlant.plantWh.toFixed(0)}Wh` : '-'}
          </div>
        </CCol>
        <CCol xs="auto" className="text-center">
          <div className="text-body-secondary small">Total (WHDAY)</div>
          <NumericStepper value={whDay} step={1} min={0} editable onCommit={commitWhDay} />
        </CCol>
      </CRow>
    </>
  )
}

/**
 * Expandable-row detail for the "aquarium-light-control" process kind
 * (`Node Aquarium Light.txt`/`Node Aquarium Light Control Panel.txt`,
 * AGENTS_TO_DO.md 2026-08-23, 2026-09-01 Light Program Editor roadmap
 * for the "Light Profiles"/"Power Curves" rename+addition) - same
 * `CTabs`/`CTabList` + conditionally-rendered content pattern
 * LogsList.jsx already uses (not `CTabContent`/`CTabPanel`, so an
 * inactive tab doesn't keep fetching).
 *
 * This process kind's own *runner* lives in a target project's own
 * plugins/aquarium-light-control/process.ts (not nexus-edge core) -
 * same split control-node/weather-control already established.
 */
const AquariumLightControlPanel = ({ process }) => {
  const [activeTab, setActiveTab] = useState('control')

  return (
    <div className="pt-0 pb-3 px-2">
      <CTabs activeItemKey={activeTab} onChange={setActiveTab}>
        <CTabList variant="tabs" className="mb-3">
          {TABS.map((tab) => (
            <CTab key={tab.key} itemKey={tab.key}>
              <CIcon icon={tab.icon} className="me-2 align-middle" />
              {tab.label}
            </CTab>
          ))}
        </CTabList>
      </CTabs>
      {activeTab === 'control' && <ControlTab process={process} />}
      {activeTab === 'year-profiles' && <AquariumLightControlYearProfilesTab />}
      {activeTab === 'month-profiles' && <AquariumLightControlMonthProfilesTab />}
      {activeTab === 'week-profiles' && <AquariumLightControlWeekProfilesTab />}
      {activeTab === 'programs' && <AquariumLightControlProgramsTab process={process} />}
      {activeTab === 'templates' && <AquariumLightControlTemplatesTab process={process} />}
      {activeTab === 'power-curves' && <AquariumLightControlPowerCurvesTab process={process} />}
    </div>
  )
}

export default AquariumLightControlPanel
