import React, { useEffect, useState } from 'react'
import {
  CAlert,
  CCard,
  CCardBody,
  CFormSelect,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { api } from 'src/api/client'
import GroupTitle from '../../GroupTitle'
import { NumberCell, nonNegative } from './parts'

// Service -> Settings -> Logs (AGENTS_TO_DO.md 2026-10-16, the time
// series): how each value the aquarium logs is recorded - the series its
// base process declares (plugins/aquarium/seriesDefaults.ts gives their
// defaults), written by the core Data Logger:
// - Record - every period (a measured value - the period's average, a
//   counter - its last reading), on change (by more than the deadband, and
//   at least every "at least every"), or not at all;
// - Expires after - a reading older than this is not logged (a sensor
//   that stopped answering leaves a gap, not a flat line).
// The charts and the statistics read these series; a changed policy holds
// from the next point on (what is recorded stays). Saved at once.

const MIN = 60
const HOUR = 3600
const DAY = 86400
const PERIODS = [MIN, 5 * MIN, 15 * MIN, 30 * MIN, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY]
const MAX_INTERVALS = [15 * MIN, HOUR, 6 * HOUR, DAY]
const STALE = [MIN, 5 * MIN, 15 * MIN, HOUR, 6 * HOUR, DAY]

const MODES = [
  { value: 'period', label: 'Every period' },
  { value: 'change', label: 'On change' },
  { value: 'off', label: 'Off' },
]

const duration = (s) =>
  s % DAY === 0 ? `${s / DAY} ${s === DAY ? 'day' : 'days'}` : s % HOUR === 0 ? `${s / HOUR} h` : `${Math.round(s / MIN)} min`

// the groups the values are shown in, by their key
const GROUPS = [
  { name: 'Measured values', test: () => true },
  { name: 'Supplies', test: (k) => /^(bottle|cartridge)\d\.level$|^co2Days\./.test(k) },
  { name: 'Equipment', test: (k, kind) => kind === 'state' && !k.startsWith('power.') },
  { name: 'Power', test: (k) => k.startsWith('power.') },
  { name: 'Counters', test: (k) => k.startsWith('counter.') },
]
const groupOf = (s) => [...GROUPS].reverse().find((g) => g.test(s.valueKey, s.kind)).name

// A select of durations (s); `none` - the null option's label (omitted - a
// duration is required). A saved value off the list is shown too.
const DurationSelect = ({ value, options, none, onChange, label, disabled }) => {
  const shown = value != null && !options.includes(value) ? [...options, value].sort((a, b) => a - b) : options
  return (
    <CFormSelect
      size="sm"
      aria-label={label}
      disabled={disabled}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    >
      {none && <option value="">{none}</option>}
      {!none && value == null && <option value="">-</option>}
      {shown.map((s) => (
        <option key={s} value={s}>
          {duration(s)}
        </option>
      ))}
    </CFormSelect>
  )
}

const SeriesRow = ({ s, onSave }) => {
  const periodic = s.mode === 'period'
  const onChange = s.mode === 'change'
  const setMode = (mode) =>
    // a period series needs its period: the default 15 min when it had none
    onSave(s, mode === 'period' && !s.periodS ? { mode, periodS: 15 * MIN } : { mode })
  return (
    <CTableRow className="border-top">
      <CTableDataCell>
        <div className="fw-semibold">{s.name}</div>
        <div className="small text-body-secondary lh-sm">
          {s.valueKey}
          {s.unit ? `, ${s.unit}` : ''}
        </div>
      </CTableDataCell>
      <CTableDataCell>
        <CFormSelect size="sm" aria-label={`${s.name} - record`} value={s.mode} onChange={(e) => setMode(e.target.value)}>
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </CFormSelect>
      </CTableDataCell>
      <CTableDataCell>
        {periodic ? (
          <DurationSelect value={s.periodS} options={PERIODS} label={`${s.name} - period`} onChange={(periodS) => onSave(s, { periodS })} />
        ) : (
          <span className="small text-body-tertiary">-</span>
        )}
      </CTableDataCell>
      <CTableDataCell>
        {onChange ? (
          <NumberCell
            value={s.deadband}
            placeholder="0"
            check={(n) => n === null || nonNegative(n)}
            label={`${s.name} - deadband${s.unit ? `, ${s.unit}` : ''}`}
            onCommit={(deadband) => onSave(s, { deadband })}
          />
        ) : (
          <span className="small text-body-tertiary">-</span>
        )}
      </CTableDataCell>
      <CTableDataCell>
        {onChange ? (
          <DurationSelect
            value={s.maxIntervalS}
            options={MAX_INTERVALS}
            none="Default"
            label={`${s.name} - at least every`}
            onChange={(maxIntervalS) => onSave(s, { maxIntervalS })}
          />
        ) : (
          <span className="small text-body-tertiary">-</span>
        )}
      </CTableDataCell>
      <CTableDataCell>
        <DurationSelect
          value={s.staleS}
          options={STALE}
          none="Never"
          disabled={s.mode === 'off'}
          label={`${s.name} - expires after`}
          onChange={(staleS) => onSave(s, { staleS })}
        />
      </CTableDataCell>
    </CTableRow>
  )
}

// `live` - useAquariumLive's result (the pane is shown with a base process only).
const LogsPane = ({ live }) => {
  const processId = live?.control?.id
  const [series, setSeries] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    if (!processId) return
    api
      .listSeries({ processId })
      .then(setSeries)
      .catch((err) => setError(err.message))
  }, [processId])

  const save = (s, changes) => {
    setError(null)
    api
      .updateSeries(s.id, changes)
      .then((row) => setSeries((rows) => rows.map((r) => (r.id === row.id ? row : r))))
      .catch((err) => setError(`${s.name}: ${err.message}`))
  }

  if (series === null) return error ? <CAlert color="danger">{error}</CAlert> : null
  const groups = GROUPS.map((g) => ({
    name: g.name,
    rows: series.filter((s) => groupOf(s) === g.name).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.rows.length > 0)

  return (
    <div className="d-flex flex-column gap-3">
      <div className="form-text mt-0">
        How each value is recorded for the charts and the statistics; a change holds from the next point on.
      </div>
      {error && <CAlert color="danger">{error}</CAlert>}
      {groups.map((g) => (
        <CCard key={g.name} className="shadow-sm">
          <CCardBody className="p-3">
            <GroupTitle>{g.name}</GroupTitle>
            <CTable small borderless className="align-middle mb-0">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell className="small">Value</CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '10rem' }}>
                    Record
                  </CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '8rem' }}>
                    Period
                  </CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '8rem' }}>
                    Deadband
                  </CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '9rem' }}>
                    At least every
                  </CTableHeaderCell>
                  <CTableHeaderCell className="small" style={{ width: '9rem' }}>
                    Expires after
                  </CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {g.rows.map((s) => (
                  <SeriesRow key={s.id} s={s} onSave={save} />
                ))}
              </CTableBody>
            </CTable>
          </CCardBody>
        </CCard>
      ))}
    </div>
  )
}

export default LogsPane
