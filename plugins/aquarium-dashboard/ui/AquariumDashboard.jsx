import React, { useEffect, useMemo, useState } from 'react'
import {
  CCard,
  CCardBody,
  CCardHeader,
  CFormCheck,
  CFormInput,
  CFormSelect,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { usePersistedState } from 'src/hooks/usePersistedState'
import { request } from 'src/api/client'
import { SETTING_KEYS } from '../../aquarium/gauges.ts'
import AquariumCabinet from './AquariumCabinet'
import AquariumInfoPanel from './AquariumInfoPanel'
import ControlPanel from './ControlPanel'
import DashboardPopups from './DashboardPopups'
import GaugeConfigModal, { LIMIT_FIELDS } from './GaugeConfigModal'
import LightPanel from './LightPanel'
import PhotoBlock from './PhotoBlock'
import { DEMO_ELEMENTS, DEMO_STORAGE_KEY } from './demoElements'
import { LiveSeriesProvider } from './seriesSource'
import { useAquariumLive } from './useAquariumLive'
import { DEMO_DURATION, FRAME_DT, buildDemoFrames } from './demoScenario'
import { STATES, STATE_COLORS, STATE_LABELS, ZONE_COLORS } from './panelTheme'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'

// Aquarium Dashboard (AGENTS_TO_DO.md 2026-09-29, live since 2026-10-09,
// layout AQUARIUM V5.png 2026-10-11): the chosen aquarium drawn whole,
// right on the page (no card around it) - the main light's panel on top
// (shown / hidden by the Light icon), the tank scene, and the cabinet
// under it with the newest photo and the control panel (nameplate,
// Light / History / Tasks / Config icons, maintenance). Live data:
// useAquariumLive - modules found by id, values through the shared gauge
// definitions. A gauge's limits / target / WEM levels (its gear,
// GaugeConfigModal.jsx, and the Config popup) are saved into the
// aquarium's base process config `gauges`, where the process takes them
// from. The demo (no aquarium yet, or `?demo` in the page address) plays
// the demo data and its scenario (for videos and the site) - with the
// demo table of element states, which edits local demo state only.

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

// `?demo` in the page address (HashRouter: after the `#/...` path). Read
// from the address itself - a plugin can't import react-router (nexus-edge
// AGENTS.md section 71) - and followed on hash changes.
const hasDemoParam = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').has('demo')
const useDemoParam = () => {
  const [on, setOn] = useState(hasDemoParam)
  useEffect(() => {
    const update = () => setOn(hasDemoParam())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return on
}

// `aquariumId` - this aquarium only (a Dashboard card of one aquarium,
// 2026-10-16): no chooser, no demo; without it the aquarium chosen on
// the nameplate. `part` - "all" or "scene" (the tank scene alone - its own
// card and the dashboard's preview).
const AquariumDashboard = ({ aquariumId: fixedId = null, part = 'all' }) => {
  // `lightPanel` - the light panel shown; `<popup>Tab` - a popup's open tab
  const [prefs, setPrefs] = usePersistedState('aquarium.dashboard', {
    aquariumId: null,
    lightPanel: true,
    historyTab: 'parameters',
    serviceTab: 'control',
  })
  // 'history' | 'service' | 'maintenance' | 'photos' | null; `maintenanceItem`
  // - the maintenance list's item whose popup is open
  const [popup, setPopup] = useState(null)
  const [maintenanceItem, setMaintenanceItem] = useState(null)
  const [photosChanged, setPhotosChanged] = useState(0)
  const live = useAquariumLive(fixedId ?? prefs.aquariumId)
  const [demoElements, setDemoElements] = useState(DEMO_ELEMENTS)
  // the demo on purpose (kept for videos and the site, no button for it)
  const demoMode = useDemoParam()
  const demo = !fixedId && (demoMode || (!live.loading && !live.aquarium))
  const frames = useMemo(() => (demoMode ? buildDemoFrames(demoElements) : []), [demoMode, demoElements])
  const demoFrame = useDemoFrame(demoMode, frames)
  // gauge settings saved but not yet back from the next reload
  const [pendingGauges, setPendingGauges] = useState({})
  const [saveError, setSaveError] = useState(null)

  const patch = (id, changes) => setDemoElements((list) => list.map((e) => (e.id === id ? { ...e, ...changes } : e)))
  const patchLimit = (e, field, value) => patch(e.id, { limits: { ...e.limits, [field]: value } })
  const patchExtra = (e, key, changes) => patch(e.id, { extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) })

  const liveElementsShown = useMemo(() => {
    if (demo || !live.elements) return []
    // overlay settings saved but not reloaded yet
    return live.elements.map((e) => {
      if (e.kind !== 'gauge') return e
      const over = (key, v) => ({ ...v, ...(pendingGauges[`${e.id}.${key}`] ?? {}) })
      const main = over('main', Object.fromEntries(SETTING_KEYS.map((k) => [k, e[k]])))
      return { ...e, ...main, extra: e.extra.map((x) => over(x.key, x)) }
    })
  }, [demo, live.elements, pendingGauges])
  const elements = demo ? demoElements : liveElementsShown

  // One value of a gauge (gaugeModel.js) - shared by the gear popup and
  // Service -> Settings. Demo: local state. Live: the aquarium's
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
    const entry = { ...Object.fromEntries(SETTING_KEYS.map((k) => [k, v[k] ?? null])), ...changes }
    const gaugeKey = `${id}.${key}`
    setPendingGauges((p) => ({ ...p, [gaugeKey]: entry }))
    setSaveError(null)
    // this value alone, stamped with its author by the server
    request(`/aquarium-gauges/${live.control.id}`, { method: 'PUT', body: JSON.stringify({ key: gaugeKey, entry }) })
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
  if (live.loading && !demoMode) return <CSpinner size="sm" />
  if (fixedId && !live.aquarium) return <div className="text-body-secondary small">This aquarium is not there.</div>
  const storageKey = demo ? DEMO_STORAGE_KEY : `aquarium.${live.aquarium.id}`
  const liveShown = demo ? null : live
  const name = demo ? 'Aquarium (demo)' : live.aquarium.name
  const lightAvailable = demo || Boolean(live.light)

  if (part === 'scene') {
    const scene = <AquariumInfoPanel elements={shown} storageKey={storageKey} />
    return demo ? scene : <LiveSeriesProvider aquariumNodeId={live.aquarium.id}>{scene}</LiveSeriesProvider>
  }

  const content = (
    // container of the `cqw` sizes (the cabinet, the panel's title row)
    <div className="mb-4" style={{ containerType: 'inline-size' }}>
      {lightAvailable && prefs.lightPanel && (
        <div className="mb-2">
          <LightPanel live={liveShown} />
        </div>
      )}
      <AquariumInfoPanel elements={shown} onConfigureGauge={setConfigId} storageKey={storageKey} />
      <AquariumCabinet>
        {/* the photo sets the row height; the panel fills it */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)' }}>
          <PhotoBlock aquariumNodeId={demo ? null : live.aquarium.id} reloadToken={photosChanged} onOpen={() => setPopup('photos')} />
          <div style={{ position: 'relative' }}>
            <ControlPanel
              elements={shown}
              live={liveShown}
              name={name}
              onSelectAquarium={fixedId ? null : (aquariumId) => setPrefs({ aquariumId })}
              lightShown={prefs.lightPanel}
              lightAvailable={lightAvailable}
              onToggleLight={() => setPrefs({ lightPanel: !prefs.lightPanel })}
              onOpen={(next, item) => {
                setPopup(next)
                setMaintenanceItem(item ?? null)
              }}
            />
          </div>
        </div>
      </AquariumCabinet>
      <DashboardPopups
        popup={popup}
        maintenanceItem={maintenanceItem}
        onClose={() => setPopup(null)}
        name={name}
        prefs={prefs}
        setPrefs={setPrefs}
        live={liveShown}
        elements={shown}
        settingsElements={elements}
        onValueChange={patchValue}
        onPhotosChanged={() => setPhotosChanged((n) => n + 1)}
      />
    </div>
  )

  return (
    <>
      {saveError && <div className="text-danger small mb-2">Gauge settings not saved: {saveError}</div>}
      {!demo && live.error && <div className="text-danger small mb-2">{live.error}</div>}
      {demo ? content : <LiveSeriesProvider aquariumNodeId={live.aquarium.id}>{content}</LiveSeriesProvider>}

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
                          {e.extra
                            ?.filter((x) => !x.device)
                            .map((x) => (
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
                      <CTableDataCell>{zone && <span style={{ color: ZONE_COLORS[zone], fontWeight: 600 }}>{zone}</span>}</CTableDataCell>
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
