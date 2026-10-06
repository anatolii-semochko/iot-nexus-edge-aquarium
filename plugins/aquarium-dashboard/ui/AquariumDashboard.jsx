import React, { useEffect, useMemo, useState } from 'react'
import {
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CFormCheck,
  CFormInput,
  CFormSelect,
  CTab,
  CTabList,
  CTabs,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { usePersistedState } from 'src/hooks/usePersistedState'
import AquariumInfoPanel from './AquariumInfoPanel'
import GaugeConfigModal, { LIMIT_FIELDS } from './GaugeConfigModal'
import { AQUARIUM_ID, DEMO_ELEMENTS } from './demoElements'
import ConfigurationTab from './tabs/ConfigurationTab'
import HistoryTab from './tabs/HistoryTab'
import LogsTab from './tabs/LogsTab'
import MainLightTab from './tabs/MainLightTab'
import ServiceTab from './tabs/ServiceTab'
import StatisticTab from './tabs/StatisticTab'
import { DEMO_DURATION, FRAME_DT, buildDemoFrames } from './demoScenario'
import { STATES, STATE_COLORS, STATE_LABELS, ZONE_COLORS } from './panelTheme'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'

// Temporary Dashboard template (AGENTS_TO_DO.md 2026-09-29): the aquarium
// info panel plus a demo table of element states under it. The table
// edits local state only - nothing is saved; real device/process wiring
// comes later. Gauge limits are edited in the gauge's own configuration
// popup (its gear, GaugeConfigModal.jsx - 2026-10-06); the table keeps the
// bottles' and the lamp's.

// Elements whose limits the table edits.
const TABLE_LIMITS = new Set(['bottle'])
// Elements with a zone column.
const HAS_ZONE = new Set(['gauge', 'bottle'])
const HAS_VALUE = new Set(['gauge', 'bottle', 'lamp'])

const num = (text) => (text === '' ? null : Number(text))

const NumberCell = ({ value, onChange }) => (
  <CFormInput
    size="sm"
    type="number"
    step="any"
    style={{ width: '5.5rem' }}
    value={value ?? ''}
    onChange={(e) => onChange(num(e.target.value))}
  />
)

// Plays the 15-second demo scenario in a loop (demoScenario.js) - for a
// short video of the panel; the frame follows wall-clock time.
const useDemoFrame = (playing, frames) => {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (!playing) return undefined
    const start = performance.now()
    let raf = 0
    const tick = (now) => {
      const t = ((now - start) / 1000) % DEMO_DURATION
      setIndex(Math.min(frames.length - 1, Math.floor(t / FRAME_DT)))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, frames])
  return playing ? frames[index] : null
}

// Tabs under the aquarium scene (AGENTS_TO_DO.md 2026-10-06) - only the
// open one is mounted (no fetching behind closed tabs); the open one is
// remembered in the cookie `<AQUARIUM_ID>.dashboard.tab`.
const TABS = [
  { key: 'service', label: 'Service' },
  { key: 'logs', label: 'Logs' },
  { key: 'history', label: 'History' },
  { key: 'mainLight', label: 'Main Light' },
  { key: 'statistic', label: 'Statistic' },
  { key: 'configuration', label: 'Configuration' },
]

const AquariumDashboard = () => {
  const [tabState, setTabState] = usePersistedState(`${AQUARIUM_ID}.dashboard.tab`, { tab: 'service' })
  const activeTab = TABS.some((t) => t.key === tabState.tab) ? tabState.tab : 'service'
  const [elements, setElements] = useState(DEMO_ELEMENTS)
  const [demo, setDemo] = useState(false)
  const frames = useMemo(() => (demo ? buildDemoFrames(elements) : []), [demo, elements])
  const demoFrame = useDemoFrame(demo, frames)
  const patch = (id, changes) => setElements((list) => list.map((e) => (e.id === id ? { ...e, ...changes } : e)))
  const patchLimit = (e, field, value) => patch(e.id, { limits: { ...e.limits, [field]: value } })
  // A gauge's extra value (gaugeModel.js) - `changes` merged into it.
  const patchExtra = (e, key, changes) =>
    patch(e.id, { extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) })
  // One value of a gauge (gaugeModel.js): the main value's fields live on
  // the element, the others on their `extra` entry. Shared by the gear
  // popup and the Configuration tab.
  const patchValue = (id, key, changes) =>
    setElements((list) =>
      list.map((e) => {
        if (e.id !== id) return e
        if (key === 'main') return { ...e, ...changes }
        return { ...e, extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) }
      }),
    )
  const [configId, setConfigId] = useState(null)
  const configElement = elements.find((e) => e.id === configId) ?? null
  const changeGaugeLimit = (key, field, value) => {
    const v = key === 'main' ? configElement : configElement.extra.find((x) => x.key === key)
    patchValue(configElement.id, key, { limits: { ...v.limits, [field]: value } })
  }
  const shown = demoFrame ?? elements

  return (
    <>
      <CCard className="mb-4">
        <CCardHeader className="d-flex align-items-center justify-content-between">
          <strong>Aquarium</strong>
          <CButton size="sm" color={demo ? 'secondary' : 'primary'} variant="outline" onClick={() => setDemo((d) => !d)}>
            {demo ? 'Stop demo' : `Play demo (${DEMO_DURATION} s loop)`}
          </CButton>
        </CCardHeader>
        <CCardBody>
          {/* the scene and the tabs share one side padding: the card's own + px-2 */}
          <div className="px-2">
            <AquariumInfoPanel elements={shown} onConfigureGauge={setConfigId} />
          </div>
          <div className="px-2">
          <CTabs activeItemKey={activeTab} onChange={(tab) => setTabState({ tab })} className="mt-3">
            <CTabList variant="tabs" className="mb-3">
              {TABS.map((t) => (
                <CTab key={t.key} itemKey={t.key}>
                  {t.label}
                </CTab>
              ))}
            </CTabList>
          </CTabs>
          {activeTab === 'service' && <ServiceTab elements={shown} />}
          {activeTab === 'logs' && <LogsTab />}
          {activeTab === 'history' && <HistoryTab elements={shown} />}
          {activeTab === 'mainLight' && <MainLightTab />}
          {activeTab === 'statistic' && <StatisticTab />}
          {activeTab === 'configuration' && <ConfigurationTab elements={elements} onValueChange={patchValue} />}
          </div>
        </CCardBody>
      </CCard>

      <CCard className="mb-4">
        <CCardHeader>
          <strong>Element states</strong> <span className="text-body-secondary small">(temporary demo, not saved)</span>
        </CCardHeader>
        <CCardBody>
          <CTable small hover responsive className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Element</CTableHeaderCell>
                <CTableHeaderCell>State</CTableHeaderCell>
                <CTableHeaderCell>Value</CTableHeaderCell>
                <CTableHeaderCell>Unit</CTableHeaderCell>
                {LIMIT_FIELDS.map(([, label]) => (
                  <CTableHeaderCell key={label}>{label}</CTableHeaderCell>
                ))}
                <CTableHeaderCell>Zone</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {elements.map((e) => {
                const zone = HAS_ZONE.has(e.kind) && e.value != null ? zoneAt(e.value, e.limits) : null
                return (
                  <CTableRow key={e.id}>
                    <CTableDataCell className="text-nowrap">{e.name}</CTableDataCell>
                    <CTableDataCell>
                      <CFormSelect
                        size="sm"
                        style={{ width: '7.5rem', color: STATE_COLORS[e.state], fontWeight: 600 }}
                        value={e.state}
                        onChange={(ev) => patch(e.id, { state: ev.target.value })}
                      >
                        {STATES.map((s) => (
                          <option key={s} value={s}>
                            {STATE_LABELS[s]}
                          </option>
                        ))}
                      </CFormSelect>
                    </CTableDataCell>
                    <CTableDataCell>
                      <div className="d-flex align-items-center gap-2">
                        {HAS_VALUE.has(e.kind) && <NumberCell value={e.value} onChange={(v) => patch(e.id, { value: v })} />}
                        {/* device activities follow their device's state - not edited here */}
                        {e.extra?.filter((x) => !x.device).map((x) => (
                          <span key={x.key} className="d-flex align-items-center gap-1" title={x.title}>
                            <span className="text-body-secondary small text-nowrap">{x.title}</span>
                            <NumberCell value={x.value} onChange={(v) => patchExtra(e, x.key, { value: v })} />
                            <span className="text-body-secondary small">{x.unit}</span>
                          </span>
                        ))}
                        {e.kind === 'lamp' && (
                          <CFormInput
                            size="sm"
                            type="number"
                            step="1"
                            style={{ width: '5rem' }}
                            value={e.whDay ?? ''}
                            title="Wh/D - today's target energy"
                            onChange={(ev) => patch(e.id, { whDay: num(ev.target.value) })}
                          />
                        )}
                        {e.kind === 'bottle' && (
                          <>
                            <CFormInput
                              size="sm"
                              style={{ width: '4.5rem' }}
                              value={e.fertilizer ?? ''}
                              title="Fertilizer short name"
                              onChange={(ev) => patch(e.id, { fertilizer: ev.target.value })}
                            />
                            <CFormInput
                              size="sm"
                              type="number"
                              step="0.01"
                              style={{ width: '5rem' }}
                              value={e.volumeL ?? ''}
                              title="Volume, L"
                              onChange={(ev) => patch(e.id, { volumeL: num(ev.target.value) })}
                            />
                            <CFormInput
                              size="sm"
                              type="number"
                              step="1"
                              style={{ width: '4.5rem' }}
                              value={e.daysLeft ?? ''}
                              title="Days until empty"
                              onChange={(ev) => patch(e.id, { daysLeft: num(ev.target.value) })}
                            />
                            <CFormInput
                              size="sm"
                              type="color"
                              style={{ width: '2.5rem', padding: '0.15rem' }}
                              value={e.capColor ?? '#f39c12'}
                              title="Cap / spout color"
                              onChange={(ev) => patch(e.id, { capColor: ev.target.value })}
                            />
                          </>
                        )}
                      </div>
                      {e.kind === 'weather' && (
                        <CFormCheck
                          label="Thunder"
                          checked={Boolean(e.thunder)}
                          onChange={(ev) => patch(e.id, { thunder: ev.target.checked })}
                        />
                      )}
                    </CTableDataCell>
                    <CTableDataCell className="text-body-secondary">{e.unit ?? ''}</CTableDataCell>
                    {LIMIT_FIELDS.map(([field]) => (
                      <CTableDataCell key={field}>
                        {(TABLE_LIMITS.has(e.kind) || (e.kind === 'lamp' && field === 'max')) && (
                          <NumberCell value={e.limits?.[field]} onChange={(v) => patchLimit(e, field, v)} />
                        )}
                      </CTableDataCell>
                    ))}
                    <CTableDataCell>
                      {zone && (
                        <span style={{ color: ZONE_COLORS[zone], fontWeight: 600 }}>{zone}</span>
                      )}
                    </CTableDataCell>
                  </CTableRow>
                )
              })}
            </CTableBody>
          </CTable>
        </CCardBody>
      </CCard>

      <GaugeConfigModal element={configElement} onClose={() => setConfigId(null)} onLimitChange={changeGaugeLimit} />
    </>
  )
}

export default AquariumDashboard
