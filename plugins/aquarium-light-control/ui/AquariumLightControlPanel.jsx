import React, { useState } from 'react'
import { CAlert, CBadge, CCol, CRow, CTab, CTabList, CTabs } from '@coreui/react'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import AquariumLightControlTemplatesTab from './AquariumLightControlTemplatesTab'

const TABS = [
  { key: 'control', label: 'Control' },
  { key: 'programs', label: 'Programs' },
  { key: 'templates', label: 'Templates' },
]

// "1. Control" (Node Aquarium Light.txt) - mode/template/power totals,
// live via the process's own metrics (plugins/aquarium-light-control/
// process.ts's setMetrics call, same mechanism every other process
// panel's own live numbers already use). No daily diagram here yet -
// that needs the ADLT (Programs tab), which doesn't exist yet either;
// this tab shows only what's actually computable today.
const ControlTab = ({ process }) => {
  const live = useProcessLiveState(process.id)
  const metrics = live.metrics ?? process.metrics ?? {}
  const mode = metrics.mode ?? 'auto'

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
      </CCol>
      <CCol xs="auto" className="text-center">
        <div className="text-body-secondary small">Total power</div>
        <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
          {metrics.totalPowerW !== undefined ? `${metrics.totalPowerW.toFixed(1)}W` : '-'}
        </div>
      </CCol>
      <CCol xs="auto" className="text-center">
        <div className="text-body-secondary small">Siesta power</div>
        <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
          {metrics.siestaPowerW !== undefined ? `${metrics.siestaPowerW.toFixed(1)}W` : '-'}
        </div>
      </CCol>
      <CCol xs="auto" className="text-center">
        <div className="text-body-secondary small">Non-siesta power</div>
        <div style={{ fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.6 }}>
          {metrics.nonSiestaPowerW !== undefined ? `${metrics.nonSiestaPowerW.toFixed(1)}W` : '-'}
        </div>
      </CCol>
    </CRow>
  )
}

// "2. Programs" (Node Aquarium Light.txt) - explicitly deferred by the
// user ("Систему роботи і редагування імітації світлового дня будемо
// робити окремою таскою, на початок - встанови якусь заглушку") - a
// placeholder, not built. AUTO mode holds every main channel at 0W
// until this exists (plugins/aquarium-light-control/process.ts's own
// Scope note).
const ProgramsTab = () => (
  <CAlert color="info" className="mb-0">
    Daily light program editor (ADLT) - not built yet, deliberately deferred. AUTO mode currently
    holds every main channel at 0W. Use Manual mode (the panel's own Button 2, or a direct device
    override) to apply a Template in the meantime.
  </CAlert>
)

/**
 * Expandable-row detail for the "aquarium-light-control" process kind
 * (`Node Aquarium Light.txt`/`Node Aquarium Light Control Panel.txt`,
 * AGENTS_TO_DO.md 2026-08-23) - three tabs matching the spec's own
 * numbered structure (Control/Programs/Templates), same `CTabs`/
 * `CTabList` + conditionally-rendered content pattern LogsList.jsx
 * already uses (not `CTabContent`/`CTabPanel`, so an inactive tab
 * doesn't keep fetching).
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
              {tab.label}
            </CTab>
          ))}
        </CTabList>
      </CTabs>
      {activeTab === 'control' && <ControlTab process={process} />}
      {activeTab === 'programs' && <ProgramsTab />}
      {activeTab === 'templates' && <AquariumLightControlTemplatesTab process={process} />}
    </div>
  )
}

export default AquariumLightControlPanel
