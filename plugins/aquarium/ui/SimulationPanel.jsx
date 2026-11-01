import React, { useState } from 'react'
import { CAlert, CBadge, CButton, CCol, CFormSwitch, CRow } from '@coreui/react'
import { api, request } from 'src/api/client'
import { useProcessLiveState } from 'src/api/useLiveProcess'
import { PanelFrame, sendAction } from './fields'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium')

// Expandable-row panel of the "aquarium-simulation" process kind
// (AGENTS_TO_DO.md 2026-10-09 S2, moved off the dashboard to the
// Simulator page 2026-10-10): the model's truth (what perfect, drift-free
// sensors would read), fault injection, and the physical acts a person
// does in the real world (clean the filter, swap the CO2 cylinders, refill
// the bottles...). "Take test samples" files manual tests from the model's
// truth (+ a drop test's own error), as a person with a test kit would.
// The ON/OFF switch is the Simulator row's own.

const FAULTS = [
  ['waterTempSensor', t('Water temperature sensor fails')],
  ['roomTempSensor', t('Room temperature sensor fails')],
  ['flowSensor', t('Flow sensor fails')],
  ['phSensor', t('pH sensor fails')],
  ['doSensor', t('O2 sensor fails')],
  ['pumpJammed', t('Circulation pump jammed')],
  ['heaterStuckOn', t('Heater relay stuck on')],
  ['overflowBlocked', t('Overflow (drain) blocked')],
  ['leak', t('Leak')],
  ['noFreshWater', t('No fresh-water supply')],
  ['freshValveLeak', t('Fresh-water valve leaks')],
  ['co2ValveStuckOpen', t('CO2 valve stuck open')],
  ['co2RegulatorDrift', t('CO2 regulator drifts (too many bubbles)')],
  ['biofilterCrash', t('Biofilter crash (nitrification stops)')],
]
const CHANNEL_FAULTS = [
  ['dosingPumpJammed', 'jammed'],
  ['dosingHoseClogged', t('hose clogged')],
]
const ACTIONS = [
  ['cleanFilter', t('Clean the bio-filter'), {}],
  ['refillCo2', t('Swap / refill the CO2 storage'), {}],
  ['refillBottle', t('Refill all fertilizer bottles'), {}],
  ['triggerBloom', t('Biological bloom'), {}],
  ['fishDeath', t('A fish dies (ammonia spike)'), {}],
]
const TRUTH = [
  ['waterTemp', t('Water'), '°C'],
  ['roomTemp', t('Room'), '°C'],
  ['o2Sat', 'O2', '%'],
  ['o2', 'O2', 'mg/L'],
  ['co2', 'CO2', 'mg/L'],
  ['ph', 'pH', ''],
  ['kh', 'KH', 'dKH'],
  ['ec', 'EC', 'µS/cm'],
  ['no3', 'NO3', 'mg/L'],
  ['nh4', 'NH4', 'mg/L'],
  ['bloom', t('Bloom'), '0-1'],
  ['flowLph', t('Flow'), 'L/h'],
  ['clogPercent', t('Clogging'), '%'],
  ['levelExcessL', t('Level vs. overflow'), 'L'],
  ['freshTotalL', t('Fresh water total'), 'L'],
  ['co2Bar', t('CO2 storage'), 'bar'],
  ['co2Percent', t('CO2 storage'), '%'],
  ['bubbleRate', t('Bubbles'), '/min'],
  ['photosynthesis', t('Photosynthesis'), t('mg O2/L/h')],
]
// a drop test's own error (+/-)
const TEST_ERROR = { KH: 0.5, pH: 0.1, NO3: 2, NH4: 0.02 }

const SimulationPanel = ({ process: sim, onConfigChange }) => {
  const live = useProcessLiveState(sim.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState(null)
  const m = live.metrics ?? sim.metrics ?? {}
  const model = m.model ?? {}
  const faults = sim.config?.faults ?? {}

  const run = async (fn, done) => {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      await fn()
      if (done) setNote(done)
      onConfigChange?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const setFaults = (next) => run(() => api.setProcessConfig(sim.id, { faults: next }))
  const toggle = (key) => setFaults({ ...faults, [key]: !faults[key] })
  const toggleChannel = (key, i) => {
    const list = [...(faults[key] ?? [false, false, false, false, false])]
    list[i] = !list[i]
    setFaults({ ...faults, [key]: list })
  }
  const action = (name, extra, label) =>
    run(() => sendAction(sim.id, name, extra), t('{{label}} - done in the model', { label }))
  const takeSamples = () =>
    run(async () => {
      const truth = { KH: model.kh, pH: model.ph, NO3: model.no3, NH4: model.nh4 }
      for (const [parameter, value] of Object.entries(truth)) {
        if (typeof value !== 'number') continue
        const noisy = Math.max(0, value + (Math.random() * 2 - 1) * TEST_ERROR[parameter])
        const decimals = parameter === 'NH4' ? 2 : 1
        await request('/aquarium-manual-tests', {
          method: 'POST',
          body: JSON.stringify({ aquariumNodeId: sim.node_id, parameter, value: Number(noisy.toFixed(decimals)), note: t('simulated drop test') }),
        })
      }
    }, t('Manual tests KH, pH, NO3, NH4 filed from the model'))
  const activeFaults = FAULTS.filter(([k]) => faults[k]).length + CHANNEL_FAULTS.reduce((n, [k]) => n + (faults[k] ?? []).filter(Boolean).length, 0)

  return (
    <PanelFrame>
      {error && <CAlert color="danger">{error}</CAlert>}
      {note && <CAlert color="success">{note}</CAlert>}
      <div className="d-flex align-items-center gap-2 mb-2">
        {m.biologyDefaults && <CBadge color="secondary">{t('simulation defaults (Biology empty)')}</CBadge>}
        {activeFaults > 0 && <CBadge color="danger">{activeFaults} {t('fault(s) active')}</CBadge>}
      </div>
      <CRow className="g-3">
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-1">{t('Model truth')}</div>
            <div className="small text-body-secondary mb-2">{t('What perfect sensors would read - probes drift until calibrated.')}</div>
            {TRUTH.map(([key, label, unit]) => (
              <div key={`${key}${unit}`} className="d-flex justify-content-between small border-bottom py-1">
                <span className="text-body-secondary">{label}</span>
                <span className="fw-semibold">
                  {model[key] ?? '-'} <span className="text-body-secondary fw-normal">{unit}</span>
                </span>
              </div>
            ))}
            <div className="d-flex justify-content-between small py-1">
              <span className="text-body-secondary">{t('Bottles')}</span>
              <span className="fw-semibold">{(model.bottleMl ?? []).join(' / ')} ml</span>
            </div>
          </div>
        </CCol>
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-2">{t('Faults')}</div>
            {FAULTS.map(([key, label]) => (
              <CFormSwitch key={key} label={label} checked={Boolean(faults[key])} disabled={busy} onChange={() => toggle(key)} />
            ))}
            {CHANNEL_FAULTS.map(([key, label]) => (
              <div key={key} className="small mt-2">
                {t('Dosing pump')} {label}:{' '}
                {[0, 1, 2, 3, 4].map((i) => (
                  <CButton
                    key={i}
                    size="sm"
                    className="ms-1 py-0"
                    color={(faults[key] ?? [])[i] ? 'danger' : 'secondary'}
                    variant={(faults[key] ?? [])[i] ? undefined : 'outline'}
                    disabled={busy}
                    onClick={() => toggleChannel(key, i)}
                  >
                    {i + 1}
                  </CButton>
                ))}
              </div>
            ))}
            {activeFaults > 0 && (
              <CButton size="sm" color="secondary" variant="outline" className="mt-3" disabled={busy} onClick={() => setFaults({})}>
                {t('Clear all faults')}
              </CButton>
            )}
          </div>
        </CCol>
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-2">{t('A person in the real world')}</div>
            <div className="d-grid gap-1">
              {ACTIONS.map(([name, label, extra]) => (
                <CButton key={name} size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => action(name, extra, label)}>
                  {label}
                </CButton>
              ))}
              <CButton size="sm" color="primary" variant="outline" disabled={busy} onClick={takeSamples}>
                {t('Take test samples (KH, pH, NO3, NH4)')}
              </CButton>
              <CButton size="sm" color="danger" variant="outline" className="mt-2" disabled={busy} onClick={() => action('reset', {}, t('Model reset'))}>
                {t('Reset the model')}
              </CButton>
            </div>
          </div>
        </CCol>
      </CRow>
    </PanelFrame>
  )
}

export default SimulationPanel
