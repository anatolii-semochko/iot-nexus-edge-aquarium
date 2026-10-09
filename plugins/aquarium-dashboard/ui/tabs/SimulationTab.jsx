import React, { useState } from 'react'
import { CAlert, CBadge, CButton, CCol, CFormSwitch, CRow } from '@coreui/react'
import { api, request } from 'src/api/client'

// Simulation tab (AGENTS_TO_DO.md 2026-10-09, S2) - the aquarium-simulation
// process of this aquarium: its switch, the model's truth (what perfect,
// drift-free sensors would read), fault injection, and the physical acts a
// person does in the real world (clean the filter, swap the CO2
// cylinders, refill the bottles...). "Take test samples" files manual
// tests from the model's truth (+ a drop test's own error), as a person
// with a test kit would. Shown only for an aquarium with a simulation
// process; for later placement elsewhere in the UI.

const FAULTS = [
  ['waterTempSensor', 'Water temperature sensor fails'],
  ['roomTempSensor', 'Room temperature sensor fails'],
  ['flowSensor', 'Flow sensor fails'],
  ['phSensor', 'pH sensor fails'],
  ['doSensor', 'O2 sensor fails'],
  ['pumpJammed', 'Circulation pump jammed'],
  ['heaterStuckOn', 'Heater relay stuck on'],
  ['overflowBlocked', 'Overflow (drain) blocked'],
  ['leak', 'Leak'],
  ['noFreshWater', 'No fresh-water supply'],
  ['freshValveLeak', 'Fresh-water valve leaks'],
  ['co2ValveStuckOpen', 'CO2 valve stuck open'],
  ['co2RegulatorDrift', 'CO2 regulator drifts (too many bubbles)'],
  ['biofilterCrash', 'Biofilter crash (nitrification stops)'],
]
const CHANNEL_FAULTS = [
  ['dosingPumpJammed', 'jammed'],
  ['dosingHoseClogged', 'hose clogged'],
]
const ACTIONS = [
  ['cleanFilter', 'Clean the bio-filter', {}],
  ['refillCo2', 'Swap / refill the CO2 storage', {}],
  ['refillBottle', 'Refill all fertilizer bottles', {}],
  ['triggerBloom', 'Biological bloom', {}],
  ['fishDeath', 'A fish dies (ammonia spike)', {}],
]
const TRUTH = [
  ['waterTemp', 'Water', '°C'],
  ['roomTemp', 'Room', '°C'],
  ['o2Sat', 'O2', '%'],
  ['o2', 'O2', 'mg/L'],
  ['co2', 'CO2', 'mg/L'],
  ['ph', 'pH', ''],
  ['kh', 'KH', 'dKH'],
  ['ec', 'EC', 'µS/cm'],
  ['no3', 'NO3', 'mg/L'],
  ['nh4', 'NH4', 'mg/L'],
  ['bloom', 'Bloom', '0-1'],
  ['flowLph', 'Flow', 'L/h'],
  ['clogPercent', 'Clogging', '%'],
  ['levelExcessL', 'Level vs. overflow', 'L'],
  ['freshTotalL', 'Fresh water total', 'L'],
  ['co2Bar', 'CO2 storage', 'bar'],
  ['co2Percent', 'CO2 storage', '%'],
  ['bubbleRate', 'Bubbles', '/min'],
  ['photosynthesis', 'Photosynthesis', 'mg O2/L/h'],
]
// a drop test's own error (+/-)
const TEST_ERROR = { KH: 0.5, pH: 0.1, NO3: 2, NH4: 0.02 }

const SimulationTab = ({ live }) => {
  const sim = live.simulation
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState(null)
  if (!sim) return <CAlert color="info">This aquarium has no simulation process.</CAlert>
  const m = sim.metrics ?? {}
  const model = m.model ?? {}
  const faults = sim.config?.faults ?? {}
  const on = sim.status !== 'off'

  const run = async (fn, done) => {
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      await fn()
      if (done) setNote(done)
      live.refresh()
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
    run(() => api.setProcessConfig(sim.id, { actionRequest: { id: Date.now(), action: name, ...extra } }), `${label} - done in the model`)
  const takeSamples = () =>
    run(async () => {
      const truth = { KH: model.kh, pH: model.ph, NO3: model.no3, NH4: model.nh4 }
      for (const [parameter, value] of Object.entries(truth)) {
        if (typeof value !== 'number') continue
        const noisy = Math.max(0, value + (Math.random() * 2 - 1) * TEST_ERROR[parameter])
        const decimals = parameter === 'NH4' ? 2 : 1
        await request('/aquarium-manual-tests', {
          method: 'POST',
          body: JSON.stringify({ aquariumNodeId: live.aquarium.id, parameter, value: Number(noisy.toFixed(decimals)), note: 'simulated drop test' }),
        })
      }
    }, 'Manual tests KH, pH, NO3, NH4 filed from the model')
  const activeFaults = FAULTS.filter(([k]) => faults[k]).length + CHANNEL_FAULTS.reduce((n, [k]) => n + (faults[k] ?? []).filter(Boolean).length, 0)

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      {note && <CAlert color="success">{note}</CAlert>}
      <div className="d-flex align-items-center gap-3 mb-3">
        <CFormSwitch
          label={on ? 'Simulation running' : 'Simulation stopped'}
          checked={on}
          disabled={busy}
          onChange={() => run(() => api.doProcessAction(sim.id, on ? 'OFF' : 'ON'))}
        />
        {m.biologyDefaults && <CBadge color="secondary">simulation defaults (Biology empty)</CBadge>}
        {activeFaults > 0 && <CBadge color="danger">{activeFaults} fault(s) active</CBadge>}
      </div>
      <CRow className="g-3">
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-1">Model truth</div>
            <div className="small text-body-secondary mb-2">What perfect sensors would read - probes drift until calibrated.</div>
            {TRUTH.map(([key, label, unit]) => (
              <div key={`${key}${unit}`} className="d-flex justify-content-between small border-bottom py-1">
                <span className="text-body-secondary">{label}</span>
                <span className="fw-semibold">
                  {model[key] ?? '-'} <span className="text-body-secondary fw-normal">{unit}</span>
                </span>
              </div>
            ))}
            <div className="d-flex justify-content-between small py-1">
              <span className="text-body-secondary">Bottles</span>
              <span className="fw-semibold">{(model.bottleMl ?? []).join(' / ')} ml</span>
            </div>
          </div>
        </CCol>
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-2">Faults</div>
            {FAULTS.map(([key, label]) => (
              <CFormSwitch key={key} label={label} checked={Boolean(faults[key])} disabled={busy} onChange={() => toggle(key)} />
            ))}
            {CHANNEL_FAULTS.map(([key, label]) => (
              <div key={key} className="small mt-2">
                Dosing pump {label}:{' '}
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
                Clear all faults
              </CButton>
            )}
          </div>
        </CCol>
        <CCol lg={4}>
          <div className="border rounded p-2 h-100">
            <div className="fw-semibold mb-2">A person in the real world</div>
            <div className="d-grid gap-1">
              {ACTIONS.map(([name, label, extra]) => (
                <CButton key={name} size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => action(name, extra, label)}>
                  {label}
                </CButton>
              ))}
              <CButton size="sm" color="primary" variant="outline" disabled={busy} onClick={takeSamples}>
                Take test samples (KH, pH, NO3, NH4)
              </CButton>
              <CButton size="sm" color="danger" variant="outline" className="mt-2" disabled={busy} onClick={() => action('reset', {}, 'Model reset')}>
                Reset the model
              </CButton>
            </div>
          </div>
        </CCol>
      </CRow>
    </div>
  )
}

export default SimulationTab
