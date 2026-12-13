import React, { useEffect, useMemo, useState } from 'react'
import {
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CFormCheck,
  CFormInput,
  CFormSelect,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { usePersistedState } from 'src/hooks/usePersistedState'
import { zoneAt } from 'src/components/indicators/PrecisionRoundGauge'
import { cloggingPerDay, maintenanceItems } from '../../aquarium/maintenance.ts'
import AquariumView from '../../aquarium-dashboard/ui/AquariumView'
import { DashboardSourceProvider } from '../../aquarium-dashboard/ui/dashboardSource'
import { LIMIT_FIELDS } from '../../aquarium-dashboard/ui/GaugeConfigModal'
import { STATES, STATE_COLORS, STATE_LABELS, ZONE_COLORS } from '../../aquarium-dashboard/ui/panelTheme'
import { SeriesProvider } from '../../aquarium-dashboard/ui/seriesSource'
import sampleImage from './assets/aquarium-image.jpg'
import { DEMO_ELEMENTS, DEMO_STORAGE_KEY } from './demoElements'
import { DEMO_DURATION, FRAME_DT, buildDemoFrames } from './demoScenario'
import { demoSeries } from './demoSeries'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium-demo')

// The aquarium demo (AGENTS_TO_DO.md 2026-10-16, tech debt 16 - its own
// package, for videos and the site; was mixed into the live dashboard):
// the same view (aquarium-dashboard/ui/AquariumView) over the demo
// elements - edited in the "Element states" table, local and not saved -
// with the demo's series shapes, maintenance, statistics and sample photo
// (the series / dashboard sources). "Play the scenario" runs the 60-second
// scenario (demoScenario.js) in a loop.

// Elements whose limits the table edits.
const TABLE_LIMITS = new Set(['bottle'])
// Elements with a zone column.
const HAS_ZONE = new Set(['gauge', 'bottle'])
const HAS_VALUE = new Set(['gauge', 'bottle', 'lamp'])

const num = (text) => (text === '' ? null : Number(text))

const NumberCell = ({ value, onChange }) => (
  <CFormInput size="sm" type="number" step="any" style={{ width: '5.5rem' }} value={value ?? ''} onChange={(e) => onChange(num(e.target.value))} />
)

// the demo's series: its shapes by gauge id
const demoSource = (seriesKey, value, period, now) => demoSeries(seriesKey.split('.')[0], value, period, now)

// What the demo doesn't simulate - fixed maintenance items.
const MAINTENANCE_STUBS = [
  { id: 'waterChange', title: tr('Water change'), detail: tr('20 % of the volume'), days: 3 },
  { id: 'glass', title: tr('Glass cleaning'), detail: tr('Front and side panes'), days: 2 },
  { id: 'uvLamp', title: tr('UV lamp replacement'), detail: tr('Lamp hours: 6 400 of 9 000'), days: 108 },
  { id: 'pumpService', title: tr('Circulation pump service'), detail: tr('Impeller and housing'), days: 41 },
]
const DAY_MS = 86400000
const HOUR_MS = 3600000

// [group, name, unit, per day, decimals] - the Statistic tab's fixed rates
const DEMO_RATES = [
  [tr('Water'), tr('Fresh water refill'), 'L', 4.2, 1],
  ['CO2', 'CO2', 'g', 11.5, 0],
  [tr('Fertilizers'), 'N', 'ml', 3.0, 1],
  [tr('Fertilizers'), 'P', 'ml', 1.2, 1],
  [tr('Fertilizers'), 'K', 'ml', 2.4, 1],
  [tr('Fertilizers'), 'Fe', 'ml', 0.8, 1],
  [tr('Fertilizers'), tr('Micro'), 'ml', 1.0, 1],
  [tr('Electricity'), tr('Main Light'), 'kWh', 0.6, 2],
  [tr('Electricity'), tr('Heater'), 'kWh', 0.35, 2],
  [tr('Electricity'), tr('Circulation pump'), 'kWh', 0.68, 2],
  [tr('Electricity'), tr('Air compressor'), 'kWh', 0.05, 2],
  [tr('Electricity'), tr('UV sterilizer'), 'kWh', 0.03, 2],
  [tr('Other'), tr('Filter cartridges'), 'pcs', 1 / 180, 2],
]

const DEMO_SOURCE = {
  // the shared list (aquarium/maintenance.ts) over the demo elements, the clogging trend from the demo series, and the stubs
  maintenanceItems: (elements, series) => {
    const clogEl = elements.find((e) => e.id === 'clogging')
    const hour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
    const clogging = clogEl && clogEl.state !== 'absent' ? series('clogging.main', clogEl, { start: hour - 30 * DAY_MS, end: hour }) : null
    const items = maintenanceItems({ elements, control: null, dosing: null, cloggingRate: cloggingPerDay(clogging, null), now: Date.now() })
    return [...MAINTENANCE_STUBS, ...items].sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
  },
  // today / this month / this year at the fixed daily rates
  statistics: () => {
    const now = new Date()
    const dayFraction = (now.getHours() * 60 + now.getMinutes()) / 1440
    const periods = [
      [tr('Today'), dayFraction],
      [tr('This month'), now.getDate() - 1 + dayFraction],
      [tr('This year'), (now - new Date(now.getFullYear(), 0, 1)) / DAY_MS],
    ]
    return {
      periods: periods.map(([label]) => label),
      rows: DEMO_RATES.map(([group, name, unit, rate, decimals]) => [group, name, unit, periods.map(([, days]) => rate * days), decimals]),
    }
  },
  samplePhoto: sampleImage,
}

// Plays the scenario in a loop - the frame follows wall-clock time.
const useScenarioFrame = (playing, frames) => {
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

// `part` - "all" or "scene" (the scene alone - a card's preview); `table` - the element states table shown.
const AquariumDemo = ({ part = 'all', table = true }) => {
  const [prefs, setPrefs] = usePersistedState('aquarium.demo.dashboard', { lightPanel: true, historyTab: 'parameters', serviceTab: 'control' })
  const [elements, setElements] = useState(DEMO_ELEMENTS)
  const [playing, setPlaying] = useState(false)
  const frames = useMemo(() => (playing ? buildDemoFrames(elements) : []), [playing, elements])
  const frame = useScenarioFrame(playing, frames)

  const patch = (id, changes) => setElements((list) => list.map((e) => (e.id === id ? { ...e, ...changes } : e)))
  const patchLimit = (e, field, value) => patch(e.id, { limits: { ...e.limits, [field]: value } })
  const patchExtra = (e, key, changes) => patch(e.id, { extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) })
  // a gauge setting (the gear, Service -> Settings) - local
  const patchValue = (id, key, changes) =>
    setElements((list) =>
      list.map((e) => {
        if (e.id !== id) return e
        if (key === 'main') return { ...e, ...changes }
        return { ...e, extra: e.extra.map((x) => (x.key === key ? { ...x, ...changes } : x)) }
      }),
    )

  const view = (
    <SeriesProvider source={demoSource}>
      <DashboardSourceProvider value={DEMO_SOURCE}>
        <AquariumView
          elements={frame ?? elements}
          settingsElements={elements}
          live={null}
          name="Aquarium (demo)"
          storageKey={DEMO_STORAGE_KEY}
          part={part}
          prefs={prefs}
          setPrefs={setPrefs}
          onValueChange={patchValue}
          lightAvailable
        />
      </DashboardSourceProvider>
    </SeriesProvider>
  )
  if (part === 'scene' || !table) return view

  return (
    <>
      {view}
      <CCard className="mb-4">
        <CCardHeader className="d-flex align-items-center justify-content-between gap-2">
          <span>
            <strong>{tr('Element states')}</strong> <span className="text-body-secondary small">{tr('(the demo, not saved)')}</span>
          </span>
          <CButton size="sm" color="primary" variant={playing ? undefined : 'outline'} onClick={() => setPlaying((p) => !p)}>
            {playing ? tr('Stop the scenario') : tr('Play the scenario')}
          </CButton>
        </CCardHeader>
        <CCardBody>
          <CTable small hover responsive className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>{tr('Element')}</CTableHeaderCell>
                <CTableHeaderCell>{tr('State')}</CTableHeaderCell>
                <CTableHeaderCell>{tr('Value')}</CTableHeaderCell>
                <CTableHeaderCell>{tr('Unit')}</CTableHeaderCell>
                {LIMIT_FIELDS.map(([, label]) => (
                  <CTableHeaderCell key={label}>{label}</CTableHeaderCell>
                ))}
                <CTableHeaderCell>{tr('Zone')}</CTableHeaderCell>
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
                            title={tr('Wh/D - today\'s target energy')}
                            onChange={(ev) => patch(e.id, { whDay: num(ev.target.value) })}
                          />
                        )}
                        {e.kind === 'bottle' && (
                          <>
                            <CFormInput
                              size="sm"
                              style={{ width: '4.5rem' }}
                              value={e.fertilizer ?? ''}
                              title={tr('Fertilizer short name')}
                              onChange={(ev) => patch(e.id, { fertilizer: ev.target.value })}
                            />
                            <CFormInput
                              size="sm"
                              type="number"
                              step="0.01"
                              style={{ width: '5rem' }}
                              value={e.volumeL ?? ''}
                              title={tr('Volume, L')}
                              onChange={(ev) => patch(e.id, { volumeL: num(ev.target.value) })}
                            />
                            <CFormInput
                              size="sm"
                              type="number"
                              step="1"
                              style={{ width: '4.5rem' }}
                              value={e.daysLeft ?? ''}
                              title={tr('Days until empty')}
                              onChange={(ev) => patch(e.id, { daysLeft: num(ev.target.value) })}
                            />
                            <CFormInput
                              size="sm"
                              type="color"
                              style={{ width: '2.5rem', padding: '0.15rem' }}
                              value={e.capColor ?? '#f39c12'}
                              title={tr('Cap / spout color')}
                              onChange={(ev) => patch(e.id, { capColor: ev.target.value })}
                            />
                          </>
                        )}
                      </div>
                      {e.kind === 'weather' && (
                        <CFormCheck label={tr('Thunder')} checked={Boolean(e.thunder)} onChange={(ev) => patch(e.id, { thunder: ev.target.checked })} />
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
    </>
  )
}

export default AquariumDemo
