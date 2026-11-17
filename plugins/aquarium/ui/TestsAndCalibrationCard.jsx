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
import ExpandToggleButton from 'src/components/table/ExpandToggleButton'
import { NARROW_ONLY, NarrowFieldsRow, SmartDateTime, WIDE_ONLY, cx } from 'src/components/table/narrow'
import AuthorAvatar, { authorOf } from './AuthorAvatar'
import ProbeCalibrationWizard, { PROCEDURES } from './ProbeCalibrationWizard'
import { formatNumber } from './fields'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const tr = packageT('aquarium')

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
// `readOnly` - the records only (History): no entry, no delete.
export const ManualTests = ({ aquariumNodeId, services, rows, readOnly = false }) => {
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
      {!readOnly && (
        <CInputGroup size="sm" className="mb-2">
          <CFormSelect value={parameter} onChange={(e) => setParameter(e.target.value)} style={{ maxWidth: '7rem' }}>
            {TEST_PARAMETERS.map(([p]) => (
              <option key={p} value={p}>
                {p}
                {due.has(p) ? tr('(due)') : ''}
              </option>
            ))}
          </CFormSelect>
          <CFormInput
            type="number"
            step="any"
            min={0}
            value={value}
            placeholder={UNIT[parameter]}
            onChange={(e) => setValue(e.target.value)}
          />
          <CButton color="primary" disabled={busy || value === ''} onClick={addTest}>
            {tr('Add test')}
          </CButton>
        </CInputGroup>
      )}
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
            <CTableHeaderCell style={{ width: '3rem' }} title={tr('Who entered the test')}>
              {tr('By')}
            </CTableHeaderCell>
            <CTableHeaderCell>{tr('When')}</CTableHeaderCell>
            <CTableHeaderCell>{tr('Test')}</CTableHeaderCell>
            <CTableHeaderCell className="text-end">{tr('Value')}</CTableHeaderCell>
            {!readOnly && <CTableHeaderCell />}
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
              {!readOnly && (
                <CTableDataCell className="text-end">
                  <CButton size="sm" color="link" className="p-0" disabled={busy} onClick={() => remove(t.id)}>
                    {tr('delete')}
                  </CButton>
                </CTableDataCell>
              )}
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
export const CALIBRATION_INFO = {
  ph: tr('Glass pH electrode. Two points: rinse with distilled water, pH 7.00 buffer (sets the offset), rinse, pH 4.01 buffer (sets the slope), waiting for a stable reading in each. CO2 stays closed meanwhile - the pH loop has no reading.'),
  ec: tr('Conductivity cell. One point: rinse, 1413 µS/cm standard solution at about 25 °C, wait for a stable reading - sets the cell constant. Keep the cell free of air bubbles.'),
  no3: tr('Nitrate ion-selective electrode. Two points: 10 mg/L then 100 mg/L standard, rinsing between them and waiting for a stable reading - offset and slope. Condition the probe in the low standard first.'),
  nh4: tr('Ammonium ion-selective electrode. Two points: 1 mg/L then 10 mg/L standard, rinsing between them and waiting for a stable reading - offset and slope. Avoid touching the membrane.'),
  do: tr('Dissolved oxygen probe. One point in air: dry the membrane, hold it in water-saturated air (100 %), wait for a stable reading - sets the saturation. Replace the membrane / electrolyte when it drifts.'),
}

// Probe status for the table: what the base process reports.
const STATUS = {
  never: { label: tr('Never calibrated'), color: 'danger' },
  due: { label: tr('Due'), color: 'warning' },
  ok: { label: tr('Calibrated'), color: 'success' },
}

// The probes this aquarium has (`services.probes` - the base process's
// topology, switched-off devices left out): who calibrated each last,
// what the calibration is and how it goes, when, its status, and the
// wizard. No probe - nothing to show (the dashboard then hides the tab).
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
  const statusOf = (probe, last) => (!last ? STATUS.never : calDue.has(PROBE_LABELS[probe]) ? STATUS.due : STATUS.ok)
  const probes = Object.keys(PROCEDURES).filter((probe) => installed.has(probe))
  if (probes.length === 0) return null
  return (
    <div>
      {error && <CAlert color="danger">{error}</CAlert>}
      <CTable small className="align-middle mb-0">
        <CTableHead>
          <CTableRow>
            <CTableHeaderCell style={{ width: '3rem' }} title={tr('Who did the last calibration')}>
              {tr('By')}
            </CTableHeaderCell>
            <CTableHeaderCell style={{ width: '11rem' }}>{tr('Probe')}</CTableHeaderCell>
            <CTableHeaderCell>{tr('What it is and how it goes')}</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '11rem' }}>{tr('Last calibrated')}</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '9rem' }}>{tr('Status')}</CTableHeaderCell>
            <CTableHeaderCell style={{ width: '8rem' }} />
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {probes.map((probe) => {
            const last = latest.find((c) => c.probe === probe)
            const status = statusOf(probe, last)
            return (
              <CTableRow key={probe}>
                <CTableDataCell>{last ? <AuthorAvatar user={authorOf(last)} /> : null}</CTableDataCell>
                <CTableDataCell className="fw-semibold">{PROCEDURES[probe].label}</CTableDataCell>
                <CTableDataCell className="small">{CALIBRATION_INFO[probe]}</CTableDataCell>
                <CTableDataCell className="small text-nowrap">{last ? formatSmartDateTime(last.calibrated_at) : tr('Never')}</CTableDataCell>
                <CTableDataCell>
                  <CBadge color={status.color}>{status.label}</CBadge>
                </CTableDataCell>
                <CTableDataCell className="text-end">
                  <CButton
                    size="sm"
                    color="primary"
                    variant="outline"
                    title={tr('Calibrate the {{label}} probe step by step', { label: PROCEDURES[probe].label })}
                    onClick={() => setWizard(probe)}
                  >
                    {tr('Calibrate')}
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

// Every probe calibration, newest first (History -> Calibration): who,
// when, which probe, the points and the resulting correction. Records only
// - calibrating is Service -> Calibration (or a MAINTENANCE label). On a phone (components/table/narrow.jsx)
// the points and the correction are in a row's expanded part.
export const CalibrationHistory = ({ aquariumNodeId }) => {
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState([])
  const [error, setError] = useState(null)
  useEffect(() => {
    request(`/aquarium-calibrations?aquariumNodeId=${aquariumNodeId}&limit=200`)
      .then(setRows)
      .catch((err) => setError(err.message))
  }, [aquariumNodeId])
  if (error) return <CAlert color="danger">{error}</CAlert>
  if (!rows) return null
  if (rows.length === 0) return <div className="small text-body-secondary">{tr('No calibrations yet.')}</div>
  const pointsOf = (data) =>
    (data?.points ?? []).map((p) => `${formatNumber(Number(p.reading), 2)} -> ${formatNumber(Number(p.reference), 2)}`).join(', ')
  const fitOf = (data) =>
    [
      data?.slope != null && `slope ${formatNumber(Number(data.slope), 3)}`,
      data?.offset != null && `offset ${formatNumber(Number(data.offset), 3)}`,
    ]
      .filter(Boolean)
      .join(', ')
  return (
    <CTable small className="align-middle mb-0">
      <CTableHead>
        <CTableRow>
          <CTableHeaderCell style={{ width: '3rem' }}>{tr('By')}</CTableHeaderCell>
          <CTableHeaderCell>{tr('When')}</CTableHeaderCell>
          <CTableHeaderCell>{tr('Probe')}</CTableHeaderCell>
          <CTableHeaderCell className={WIDE_ONLY}>{tr('Points (reading')} {'->'} {tr('reference)')}</CTableHeaderCell>
          <CTableHeaderCell className={WIDE_ONLY}>{tr('Correction')}</CTableHeaderCell>
          <CTableHeaderCell className={NARROW_ONLY} />
        </CTableRow>
      </CTableHead>
      <CTableBody>
        {rows.map((c) => {
          const expanded = open.includes(c.id)
          return (
            <React.Fragment key={c.id}>
              <CTableRow>
                <CTableDataCell>
                  <AuthorAvatar user={authorOf(c)} />
                </CTableDataCell>
                <CTableDataCell className="small text-nowrap">
                  <SmartDateTime iso={c.calibrated_at} />
                </CTableDataCell>
                <CTableDataCell className="fw-semibold">{PROCEDURES[c.probe]?.label ?? c.probe}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, 'small')}>{pointsOf(c.data)}</CTableDataCell>
                <CTableDataCell className={cx(WIDE_ONLY, 'small')}>{fitOf(c.data)}</CTableDataCell>
                <CTableDataCell className={cx(NARROW_ONLY, 'text-end')}>
                  <ExpandToggleButton
                    expanded={expanded}
                    onClick={() => setOpen(expanded ? open.filter((id) => id !== c.id) : [...open, c.id])}
                  />
                </CTableDataCell>
              </CTableRow>
              {expanded && (
                <NarrowFieldsRow
                  fields={[
                    { label: `${tr('Points (reading')} -> ${tr('reference)')}`, value: pointsOf(c.data) },
                    { label: tr('Correction'), value: fitOf(c.data) },
                  ]}
                />
              )}
            </React.Fragment>
          )
        })}
      </CTableBody>
    </CTable>
  )
}

// Both - the Aquarium Control process panel: the tests, the calibration
// table under them (it needs the full width).
const TestsAndCalibrationCard = ({ aquariumNodeId, services }) => (
  <div className="border rounded p-2 h-100">
    <div className="fw-semibold mb-2">{tr('Manual tests & calibration')}</div>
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
