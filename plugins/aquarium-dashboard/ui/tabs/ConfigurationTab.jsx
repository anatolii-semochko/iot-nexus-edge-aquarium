import React, { useEffect, useState } from 'react'
import { CFormInput, CFormSelect, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { api } from 'src/api/client'
import { formatSmartDateTime } from 'src/utils/format'
import AuthorAvatar from '../../../aquarium/ui/AuthorAvatar'
import { LIMIT_FIELDS } from '../GaugeConfigModal'
import { gaugeValues } from '../gaugeModel'

// Configuration tab (AGENTS_TO_DO.md 2026-10-06): per measured value its
// target, the zone limits (the same ones the gauges' gear popup edits -
// one state, both places agree) and which WEM message level is raised
// when the value leaves the green zone (warning) or the yellow zone
// (error). Message levels are the core's own (Message Levels, GET
// /message-levels). The first column: who last changed the value's
// settings, the last one: when (`updatedBy` / `updatedAt`, stamped by the
// server - 2026-10-11).

const DEFAULT_WEM = { warning: 1, error: 1 }
const num = (text) => (text === '' ? null : Number(text))

// Defined at module level - a component declared inside the tab would be
// remounted on every render and lose input focus while typing.
const NumberField = ({ value, onChange }) => (
  <CFormInput size="sm" type="number" step="any" style={{ width: '5.5rem' }} value={value ?? ''} onChange={(e) => onChange(num(e.target.value))} />
)
const LevelSelect = ({ levels, value, onChange }) => (
  <CFormSelect size="sm" style={{ width: '6.5rem' }} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}>
    <option value="">Off</option>
    {levels.map((l) => (
      <option key={l} value={l}>
        Level {l}
      </option>
    ))}
  </CFormSelect>
)

// `onValueChange(elementId, valueKey, changes)`
const ConfigurationTab = ({ elements, onValueChange }) => {
  const [levels, setLevels] = useState({ warning: [], error: [] })
  useEffect(() => {
    api
      .listMessageLevels()
      .then((rows) => {
        const byType = { warning: [], error: [] }
        rows.forEach((row) => byType[row.type]?.push(row.level))
        Object.values(byType).forEach((list) => list.sort((a, b) => a - b))
        setLevels(byType)
      })
      .catch(() => setLevels({ warning: [1, 2, 3, 4], error: [1, 2, 3, 4] }))
  }, [])

  const [users, setUsers] = useState({})
  useEffect(() => {
    api
      .listUserDirectory()
      .then((rows) => setUsers(Object.fromEntries(rows.map((u) => [u.id, u]))))
      .catch(() => setUsers({}))
  }, [])

  const gauges = elements.filter((e) => e.kind === 'gauge')

  return (
    <CTable small hover responsive className="align-middle mb-0">
      <CTableHead>
        <CTableRow>
          <CTableHeaderCell style={{ width: '3rem' }} title="Who last changed these settings">
            By
          </CTableHeaderCell>
          <CTableHeaderCell>Value</CTableHeaderCell>
          <CTableHeaderCell>Target</CTableHeaderCell>
          {LIMIT_FIELDS.map(([, label]) => (
            <CTableHeaderCell key={label}>{label}</CTableHeaderCell>
          ))}
          <CTableHeaderCell title="WEM warning raised when the value leaves the green zone">WEM yellow</CTableHeaderCell>
          <CTableHeaderCell title="WEM error raised when the value leaves the yellow zone">WEM red</CTableHeaderCell>
          <CTableHeaderCell title="When these settings were last changed">Changed</CTableHeaderCell>
        </CTableRow>
      </CTableHead>
      <CTableBody>
        {gauges.map((e) =>
          gaugeValues(e)
            .filter((v) => !v.onoff)
            .map((v, i) => {
              const change = (changes) => onValueChange(e.id, v.key, changes)
              const wem = v.wem ?? DEFAULT_WEM
              return (
                <CTableRow key={`${e.id}:${v.key}`}>
                  <CTableDataCell>
                    <AuthorAvatar user={users[v.updatedBy] ?? null} emptyTitle="Default settings - not changed yet" />
                  </CTableDataCell>
                  <CTableDataCell className="text-nowrap">
                    {i === 0 ? <span className="fw-semibold">{e.name}</span> : <span className="ps-3">{v.title}</span>}
                    {v.unit && <span className="text-body-secondary">, {v.unit}</span>}
                  </CTableDataCell>
                  <CTableDataCell>
                    <NumberField value={v.target} onChange={(target) => change({ target })} />
                  </CTableDataCell>
                  {LIMIT_FIELDS.map(([field]) => (
                    <CTableDataCell key={field}>
                      <NumberField value={v.limits?.[field]} onChange={(n) => change({ limits: { ...v.limits, [field]: n } })} />
                    </CTableDataCell>
                  ))}
                  <CTableDataCell>
                    <LevelSelect levels={levels.warning} value={wem.warning} onChange={(level) => change({ wem: { ...wem, warning: level } })} />
                  </CTableDataCell>
                  <CTableDataCell>
                    <LevelSelect levels={levels.error} value={wem.error} onChange={(level) => change({ wem: { ...wem, error: level } })} />
                  </CTableDataCell>
                  <CTableDataCell className="small text-body-secondary text-nowrap">{v.updatedAt ? formatSmartDateTime(v.updatedAt) : 'Default'}</CTableDataCell>
                </CTableRow>
              )
            }),
        )}
      </CTableBody>
    </CTable>
  )
}

export default ConfigurationTab
