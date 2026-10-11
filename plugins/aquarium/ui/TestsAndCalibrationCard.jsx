import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormInput,
  CFormSelect,
  CInputGroup,
  CRow,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { request } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import AuthorAvatar, { authorOf } from './AuthorAvatar'
import ProbeCalibrationWizard, { PROCEDURES } from './ProbeCalibrationWizard'

/**
 * Aquarium-wide manual tests and probe calibrations (AGENTS_TO_DO.md
 * 2026-10-09, T7/N4) - one aquarium = its Aquarium Control node id.
 * `ManualTests` and `ProbeCalibration` are separate (the dashboard's
 * Config popup has a tab for each); the card shows both.
 * - Manual test: a drop-test result a person enters (with the unit of the
 *   parameter); the reminders, the KH-based CO2 mode and the probe-vs-test
 *   check use it; the simulation takes it in as the truth.
 * - Calibration: the probe's wizard (ProbeCalibrationWizard - reference
 *   solutions, stable readings, offset/slope). `services` = the base
 *   process's metrics (what is due, the last records, which probes are
 *   installed).
 */

export const TEST_PARAMETERS = [
  ['KH', 'dKH'],
  ['GH', 'dGH'],
  ['pH', 'pH'],
  ['NO3', 'mg/L'],
  ['NO2', 'mg/L'],
  ['NH4', 'mg/L'],
  ['PO4', 'mg/L'],
  ['Fe', 'mg/L'],
]
const UNIT = Object.fromEntries(TEST_PARAMETERS)
const PROBE_LABELS = { ph: 'pH', ec: 'EC', no3: 'NO3', nh4: 'NH4', do: 'DO' }

// Manual drop tests: add a result, what is due, the latest records.
// `rows` - how many of the latest records to list (all 20 by default).
export const ManualTests = ({ aquariumNodeId, services, rows }) => {
  const [parameter, setParameter] = useState('KH')
  const [value, setValue] = useState('')
  const [history, setHistory] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    request(`/aquarium-manual-tests?aquariumNodeId=${aquariumNodeId}&limit=20`)
      .then(setHistory)
      .catch((err) => setError(err.message))
  }, [aquariumNodeId, reload])

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      setReload((r) => r + 1)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const addTest = () =>
    run(async () => {
      await request('/aquarium-manual-tests', {
        method: 'POST',
        body: JSON.stringify({ aquariumNodeId, parameter, value: Number(value) }),
      })
      setValue('')
    })
  const remove = (id) => run(() => request(`/aquarium-manual-tests/${id}`, { method: 'DELETE' }))
  const due = new Set(services?.testsDue ?? [])

  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CInputGroup size="sm" className="mb-2">
        <CFormSelect value={parameter} onChange={(e) => setParameter(e.target.value)} style={{ maxWidth: '7rem' }}>
          {TEST_PARAMETERS.map(([p]) => (
            <option key={p} value={p}>
              {p}
              {due.has(p) ? ' (due)' : ''}
            </option>
          ))}
        </CFormSelect>
        <CFormInput type="number" step="any" min={0} value={value} placeholder={UNIT[parameter]} onChange={(e) => setValue(e.target.value)} />
        <CButton color="primary" disabled={busy || value === ''} onClick={addTest}>
          Add test
        </CButton>
      </CInputGroup>
      <div className="small mb-1">
        {TEST_PARAMETERS.map(([p]) => (
          <CBadge key={p} color={due.has(p) ? 'warning' : 'success'} className="me-1">
            {p}
            {services?.lastTests?.[p] ? ` ${services.lastTests[p].value}` : ''}
          </CBadge>
        ))}
      </div>
      <CTable small className="mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell style={{ width: '3rem' }} title="Who entered the test">
              By
            </CTableHeaderCell>
            <CTableHeaderCell>When</CTableHeaderCell>
            <CTableHeaderCell>Test</CTableHeaderCell>
            <CTableHeaderCell className="text-end">Value</CTableHeaderCell>
            <CTableHeaderCell />
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {history.slice(0, rows ?? history.length).map((t) => (
            <CTableRow key={t.id}>
              <CTableDataCell>
                <AuthorAvatar user={authorOf(t)} />
              </CTableDataCell>
              <CTableDataCell className="small text-body-secondary">{formatSmartDateTime(t.tested_at)}</CTableDataCell>
              <CTableDataCell>{t.parameter}</CTableDataCell>
              <CTableDataCell className="text-end">
                {t.value} <span className="text-body-secondary small">{UNIT[t.parameter]}</span>
              </CTableDataCell>
              <CTableDataCell className="text-end">
                <CButton size="sm" color="link" className="p-0" disabled={busy} onClick={() => remove(t.id)}>
                  delete
                </CButton>
              </CTableDataCell>
            </CTableRow>
          ))}
        </CTableBody>
      </CTable>
    </div>
  )
}

// What each calibration is and how it goes - the Calibration table's
// description column (the wizard, ProbeCalibrationWizard, walks through
// the same steps).
const CALIBRATION_INFO = {
  ph: 'Glass pH electrode. Two points: rinse with distilled water, pH 7.00 buffer (sets the offset), rinse, pH 4.01 buffer (sets the slope), waiting for a stable reading in each. CO2 stays closed meanwhile - the pH loop has no reading.',
  ec: 'Conductivity cell. One point: rinse, 1413 µS/cm standard solution at about 25 °C, wait for a stable reading - sets the cell constant. Keep the cell free of air bubbles.',
  no3: 'Nitrate ion-selective electrode. Two points: 10 mg/L then 100 mg/L standard, rinsing between them and waiting for a stable reading - offset and slope. Condition the probe in the low standard first.',
  nh4: 'Ammonium ion-selective electrode. Two points: 1 mg/L then 10 mg/L standard, rinsing between them and waiting for a stable reading - offset and slope. Avoid touching the membrane.',
  do: 'Dissolved oxygen probe. One point in air: dry the membrane, hold it in water-saturated air (100 %), wait for a stable reading - sets the saturation. Replace the membrane / electrolyte when it drifts.',
}

// Probe status for the table: what the base process reports.
const STATUS = {
  absent: { label: 'Not installed', color: 'light', text: 'secondary' },
  never: { label: 'Never calibrated', color: 'danger' },
  due: { label: 'Due', color: 'warning' },
  ok: { label: 'Calibrated', color: 'success' },
}

// Every calibratable probe: who calibrated it last, what the calibration
// is and how it goes, when, its status, and the wizard. Probes not
// installed in this aquarium are listed greyed out (the module or device
// they need is missing).
export const ProbeCalibration = ({ aquariumNodeId, services, onSaved }) => {
  const [wizard, setWizard] = useState(null) // probe being calibrated
  const [latest, setLatest] = useState([])
  const [error, setError] = useState(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    request(`/aquarium-calibrations/latest?aquariumNodeId=${aquariumNodeId}`)
      .then(setLatest)
      .catch((err) => setError(err.message))
  }, [aquariumNodeId, reload])
  const installed = new Set(services?.probes ?? [])
  const calDue = new Set(services?.calibrationDue ?? [])
  const statusOf = (probe, last) =>
    !installed.has(probe) ? STATUS.absent : !last ? STATUS.never : calDue.has(PROBE_LABELS[probe]) ? STATUS.due : STATUS.ok
  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable small className="align-middle mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell style={{ width: '3rem' }} title="Who did the last calibration">
              By
            </CTableHeaderCell>
            <CTableHeaderCell style={{ width: '11rem' }}>Probe</CTableHeaderCell>
            <CTableHeaderCell>What it is and how it goes</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '11rem' }}>Last calibrated</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '9rem' }}>Status</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '8rem' }} />
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {Object.keys(PROCEDURES).map((probe) => {
            const last = latest.find((c) => c.probe === probe)
            const status = statusOf(probe, last)
            const absent = status === STATUS.absent
            return (
              <CTableRow key={probe} className={absent ? 'text-body-secondary' : undefined}>
                <CTableDataCell>{last ? <AuthorAvatar user={authorOf(last)} /> : null}</CTableDataCell>
                <CTableDataCell className="fw-semibold">{PROCEDURES[probe].label}</CTableDataCell>
                <CTableDataCell className="small">{CALIBRATION_INFO[probe]}</CTableDataCell>
                <CTableDataCell className="small text-nowrap">{last ? formatSmartDateTime(last.calibrated_at) : 'Never'}</CTableDataCell>
                <CTableDataCell>
                  <CBadge color={status.color} textColor={status.text}>
                    {status.label}
                  </CBadge>
                </CTableDataCell>
                <CTableDataCell className="text-end">
                  <CButton
                    size="sm"
                    color="primary"
                    variant="outline"
                    disabled={absent}
                    title={absent ? 'This probe is not installed in the aquarium' : `Calibrate the ${PROCEDURES[probe].label} probe step by step`}
                    onClick={() => setWizard(probe)}
                  >
                    Calibrate
                  </CButton>
                </CTableDataCell>
              </CTableRow>
            )
          })}
        </CTableBody>
      </CTable>
      {wizard && (
        <ProbeCalibrationWizard
          aquariumNodeId={aquariumNodeId}
          probe={wizard}
          onClose={() => setWizard(null)}
          onSaved={() => {
            setReload((r) => r + 1)
            onSaved?.()
          }}
        />
      )}
    </div>
  )
}

// Both - the Aquarium Control process panel: the tests, the calibration
// table under them (it needs the full width).
const TestsAndCalibrationCard = ({ aquariumNodeId, services }) => (
  <div className="border rounded p-2 h-100">
    <div className="fw-semibold mb-2">Manual tests & calibration</div>
    <CRow className="g-2">
      <CCol xs={12}>
        <ManualTests aquariumNodeId={aquariumNodeId} services={services} rows={8} />
      </CCol>
      <CCol xs={12}>
        <ProbeCalibration aquariumNodeId={aquariumNodeId} services={services} />
      </CCol>
    </CRow>
  </div>
)

export default TestsAndCalibrationCard
