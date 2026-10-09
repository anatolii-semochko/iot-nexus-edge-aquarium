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
import ProbeCalibrationWizard from './ProbeCalibrationWizard'

/**
 * Aquarium-wide manual tests and probe calibrations (AGENTS_TO_DO.md
 * 2026-10-09, T7/N4) - one aquarium = its Aquarium Control node id.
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

const TestsAndCalibrationCard = ({ aquariumNodeId, services }) => {
  const [parameter, setParameter] = useState('KH')
  const [value, setValue] = useState('')
  const [history, setHistory] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [wizard, setWizard] = useState(null) // probe being calibrated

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
  const calDue = new Set(services?.calibrationDue ?? [])

  return (
    <div className="border rounded p-2 h-100">
      <div className="fw-semibold mb-2">Manual tests & calibration</div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CRow className="g-2">
        <CCol lg={6}>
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
                <CTableHeaderCell>When</CTableHeaderCell>
                <CTableHeaderCell>Test</CTableHeaderCell>
                <CTableHeaderCell className="text-end">Value</CTableHeaderCell>
                <CTableHeaderCell />
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {history.slice(0, 8).map((t) => (
                <CTableRow key={t.id}>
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
        </CCol>
        <CCol lg={6}>
          <div className="small text-body-secondary mb-1">Probes installed in this aquarium</div>
          {(services?.probes ?? []).length === 0 && <div className="small">None</div>}
          {(services?.probes ?? []).map((probe) => (
            <div key={probe} className="d-flex justify-content-between align-items-center border-bottom py-1 small">
              <span>
                <span className="fw-semibold">{PROBE_LABELS[probe]}</span>{' '}
                <span className="text-body-secondary">
                  calibrated{' '}
                  {services?.lastCalibrations?.[probe] ? formatSmartDateTime(services.lastCalibrations[probe]) : 'never'}
                </span>{' '}
                {calDue.has(PROBE_LABELS[probe]) && <CBadge color="warning">due</CBadge>}
              </span>
              <CButton size="sm" color="secondary" variant="outline" disabled={busy} onClick={() => setWizard(probe)}>
                Calibrate...
              </CButton>
            </div>
          ))}
        </CCol>
      </CRow>
      {wizard && (
        <ProbeCalibrationWizard
          aquariumNodeId={aquariumNodeId}
          probe={wizard}
          onClose={() => setWizard(null)}
          onSaved={() => setReload((r) => r + 1)}
        />
      )}
    </div>
  )
}

export default TestsAndCalibrationCard
