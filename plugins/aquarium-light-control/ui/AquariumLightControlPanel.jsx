import React, { useEffect, useState } from 'react'
import { CBadge, CCol, CRow, CTab, CTabList, CTabs } from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { cilCalendar, cilEqualizer, cilLightbulb, cilSpeedometer } from '@coreui/icons'
import { request } from 'src/api/client'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import AquariumLightControlTemplatesTab from './AquariumLightControlTemplatesTab'
import AquariumLightControlPowerCurvesTab from './AquariumLightControlPowerCurvesTab'
import AquariumLightControlProgramsTab from './AquariumLightControlProgramsTab'

const TABS = [
  { key: 'control', label: 'Control', icon: cilSpeedometer },
  { key: 'programs', label: 'Programs', icon: cilCalendar },
  { key: 'templates', label: 'Light Profiles', icon: cilLightbulb },
  { key: 'power-curves', label: 'Power Curves', icon: cilEqualizer },
]

// "1. Control" (Node Aquarium Light.txt) - mode/template/power totals,
// live via the process's own metrics (plugins/aquarium-light-control/
// process.ts's setMetrics call, same mechanism every other process
// panel's own live numbers already use).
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
      {activeTab === 'programs' && <AquariumLightControlProgramsTab process={process} />}
      {activeTab === 'templates' && <AquariumLightControlTemplatesTab process={process} />}
      {activeTab === 'power-curves' && <AquariumLightControlPowerCurvesTab process={process} />}
    </div>
  )
}

export default AquariumLightControlPanel
