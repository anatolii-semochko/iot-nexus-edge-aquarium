import React, { useEffect, useMemo, useState } from 'react'
import {
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CFormCheck,
  CFormInput,
  CFormSelect,
  CSpinner,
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
import { api } from 'src/api/client'
import AquariumInfoPanel from './AquariumInfoPanel'
import GaugeConfigModal, { LIMIT_FIELDS } from './GaugeConfigModal'
import { DEMO_ELEMENTS, DEMO_STORAGE_KEY } from './demoElements'
import { LiveSeriesProvider } from './seriesSource'
import { useAquariumLive } from './useAquariumLive'
import SimulationTab from './tabs/SimulationTab'
import ConfigurationTab from './tabs/ConfigurationTab'
import HistoryTab from './tabs/HistoryTab'
import LogsTab from './tabs/LogsTab'
import MainLightTab from './tabs/MainLightTab'
import ServiceTab from './tabs/ServiceTab'
import StatisticTab from './tabs/StatisticTab'
import { DEMO_DURATION, FRAME_DT, buildDemoFrames } from './demoScenario'
import { STATES, STATE_COLORS, STATE_LABELS, ZONE_COLORS } from './panelTheme'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'

// Aquarium Dashboard (AGENTS_TO_DO.md 2026-09-29, live since 2026-10-09):
// the aquarium info panel and its tabs over the chosen aquarium's live
// data (useAquariumLive - modules found by id, values through the shared
// gauge definitions). A gauge's limits / target / WEM levels (its gear,
// GaugeConfigModal.jsx, and the Configuration tab) are saved into the
// aquarium's base process config `gauges`, where the process takes them
// from. "Play demo" switches to the demo data and its 60-second scenario
// (for videos and the site) - with the demo table of element states,
// which edits local demo state only.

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
// remembered in the cookie `aquarium.dashboard`. Simulation - only for an
// aquarium with a simulation process.
const TABS = [
  { key: 'service', label: 'Service' },
  { key: 'logs', label: 'Logs' },
  { key: 'history', label: 'History' },
  { key: 'mainLight', label: 'Main Light' },
  { key: 'statistic', label: 'Statistic' },
  { key: 'configuration', label: 'Configuration' },
  { key: 'simulation', label: 'Simulation', live: true },
]

const AquariumDashboard = () => {
  const [prefs, setPrefs] = usePersistedState('aquarium.dashboard', { tab: 'service', aquariumId: null })
  const live = useAquariumLive(prefs.aquariumId)
  const [demoElements, setDemoElements] = useState(DEMO_ELEMENTS)
  const [demoMode, setDemoMode] = useState(false)
  const demo = demoMode || (!live.loading && !live.aquarium)
  const frames = useMemo(() => (demoMode ? buildDemoFrames(demoElements) : []), [demoMode, demoElements])
  const demoFrame = useDemoFrame(demoMode, frames)
  // gauge settings saved but not yet back from the next reload
  const [pendingGauges, setPendingGauges] = useState({})
  const [saveError, setSaveError] = useState(null)

  const tabs = TABS.filter((t) => !t.live || (!demo && live.simulation))
  const activeTab = tabs.some((t) => t.key === prefs.tab) ? prefs.tab : 'service'

  const patch = (id, changes) => setDemoElements((list) => list.map((e) => (e.id === id ? { ...e, ...changes } : e)))
  const patchLimit = (e, field, value) => patch(e.id, { limits: { ...e.limits, [field]: value } })
  const patchExtra = (e, key, changes) =>
    patch(e.id, { extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) })

  const liveElementsShown = useMemo(() => {
    if (demo || !live.elements) return []
    // overlay settings saved but not reloaded yet
    return live.elements.map((e) => {
      if (e.kind !== 'gauge') return e
      const over = (key, v) => ({ ...v, ...(pendingGauges[`${e.id}.${key}`] ?? {}) })
      const main = over('main', { limits: e.limits, target: e.target, wem: e.wem })
      return { ...e, ...main, extra: e.extra.map((x) => over(x.key, x)) }
    })
  }, [demo, live.elements, pendingGauges])
  const elements = demo ? demoElements : liveElementsShown

  // One value of a gauge (gaugeModel.js) - shared by the gear popup and
  // the Configuration tab. Demo: local state. Live: the aquarium's
  // base-process config `gauges["<gauge>.<value>"]`.
  const patchValue = (id, key, changes) => {
    if (demo) {
      setDemoElements((list) =>
        list.map((e) => {
          if (e.id !== id) return e
          if (key === 'main') return { ...e, ...changes }
          return { ...e, extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) }
        }),
      )
      return
    }
    const e = elements.find((x) => x.id === id)
    const v = key === 'main' ? e : e.extra.find((x) => x.key === key)
    const entry = { limits: v.limits, target: v.target ?? null, wem: v.wem, ...changes }
    const gaugeKey = `${id}.${key}`
    setPendingGauges((p) => ({ ...p, [gaugeKey]: entry }))
    const saved = live.control?.config?.gauges ?? {}
    setSaveError(null)
    api
      .setProcessConfig(live.control.id, { gauges: { ...saved, ...pendingGauges, [gaugeKey]: entry } })
      .then(() => live.refresh())
      .catch((err) => setSaveError(err.message))
  }
  const [configId, setConfigId] = useState(null)
  const configElement = elements.find((e) => e.id === configId) ?? null
  const changeGaugeLimit = (key, field, value) => {
    const v = key === 'main' ? configElement : configElement.extra.find((x) => x.key === key)
    patchValue(configElement.id, key, { limits: { ...v.limits, [field]: value } })
  }
  const shown = demoFrame ?? elements
  if (live.loading && !demoMode) {
    return (
      <CCard className="mb-4">
        <CCardBody>
          <CSpinner size="sm" />
        </CCardBody>
      </CCard>
    )
  }
  const storageKey = demo ? DEMO_STORAGE_KEY : `aquarium.${live.aquarium.id}`

  const content = (
    <>
      {/* the scene and the tabs share one side padding: the card's own + px-2 */}
      <div className="px-2">
        <AquariumInfoPanel elements={shown} onConfigureGauge={setConfigId} storageKey={storageKey} />
      </div>
      <div className="px-2">
        <CTabs activeItemKey={activeTab} onChange={(tab) => setPrefs({ tab })} className="mt-3">
          <CTabList variant="tabs" className="mb-3">
            {tabs.map((t) => (
              <CTab key={t.key} itemKey={t.key}>
                {t.label}
              </CTab>
            ))}
          </CTabList>
        </CTabs>
        {activeTab === 'service' && <ServiceTab elements={shown} live={demo ? null : live} />}
        {activeTab === 'logs' && <LogsTab processes={demo ? undefined : live.processes} />}
        {activeTab === 'history' && <HistoryTab elements={shown} />}
        {activeTab === 'mainLight' && <MainLightTab live={demo ? null : live} />}
        {activeTab === 'statistic' && <StatisticTab live={demo ? null : live} />}
        {activeTab === 'configuration' && <ConfigurationTab elements={elements} onValueChange={patchValue} />}
        {activeTab === 'simulation' && !demo && <SimulationTab live={live} />}
      </div>
    </>
  )

  return (
    <>
      <CCard className="mb-4">
        <CCardHeader className="d-flex align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <strong>{demo ? 'Aquarium (demo)' : live.aquarium.name}</strong>
            {!demo && live.aquariums.length > 1 && (
              <CFormSelect size="sm" style={{ width: 'auto' }} value={live.aquarium.id} onChange={(e) => setPrefs({ aquariumId: Number(e.target.value) })}>
                {live.aquariums.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </CFormSelect>
            )}
          </div>
          <CButton size="sm" color={demoMode ? 'secondary' : 'primary'} variant="outline" onClick={() => setDemoMode((d) => !d)}>
            {demoMode ? 'Back to live' : `Play demo (${DEMO_DURATION} s loop)`}
          </CButton>
        </CCardHeader>
        <CCardBody>
          {saveError && <div className="text-danger small mb-2">Gauge settings not saved: {saveError}</div>}
          {!demo && live.error && <div className="text-danger small mb-2">{live.error}</div>}
          {demo ? content : <LiveSeriesProvider aquariumNodeId={live.aquarium.id}>{content}</LiveSeriesProvider>}
        </CCardBody>
      </CCard>

      {demo && (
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
              {demoElements.map((e) => {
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
      )}

      <GaugeConfigModal element={configElement} onClose={() => setConfigId(null)} onLimitChange={changeGaugeLimit} />
    </>
  )
}

export default AquariumDashboard
