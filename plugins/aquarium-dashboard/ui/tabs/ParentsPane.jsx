import React from 'react'
import { CCard, CCardBody, CFormCheck, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { LIGHT_PARENT, servicesInCycles, wouldCycle } from '../../../aquarium/services.ts'
import { packageT } from 'src/i18n'
// the package's words (its own locales/, then the core's)
const t = packageT('aquarium-dashboard')

// Service -> System -> Parents (AGENTS_TO_DO.md 2026-10-14/15; was the
// gear on each Control card, then a Settings sub-tab): which services
// each one needs - a service
// runs only while its parents work (no heating in a flow-through heater
// while the pump stands). A matrix: a row per service the aquarium has
// (not the light - it needs none), a column per possible parent. A box
// that would close a loop is disabled (its reason in the title); a loop
// already there (a config edited elsewhere) is shown red. Saved at once.

// `services` - servicesView; `edits` - useConfigEdits.
const ParentsPane = ({ services, edits }) => {
  const shown = services.filter((s) => s.installed)
  const rows = shown.filter((s) => s.id !== LIGHT_PARENT)
  const cfgServices = edits.config('control')?.services ?? {}
  const cycles = servicesInCycles(cfgServices)
  const toggle = (id, parent) => {
    const list = cfgServices[id]?.parents ?? []
    const next = list.includes(parent) ? list.filter((p) => p !== parent) : [...list, parent]
    edits.commit({ owner: 'control', path: ['services', id, 'parents'] }, next)
  }
  return (
    <CCard className="shadow-sm">
      <CCardBody className="p-3">
        <div className="form-text mt-0 mb-2">{t('A service runs only while the services ticked in its row work.')}</div>
        <CTable small borderless responsive className="align-middle text-center mb-0">
          <CTableHead>
            <CTableRow>
              <CTableHeaderCell className="small text-start">{t('Service needs')}</CTableHeaderCell>
              {shown.map((p) => (
                <CTableHeaderCell key={p.id} className="small" style={{ width: '6.5rem' }}>
                  {p.name}
                </CTableHeaderCell>
              ))}
            </CTableRow>
          </CTableHead>
          <CTableBody>
            {rows.map((s) => {
              const parents = cfgServices[s.id]?.parents ?? []
              return (
                <CTableRow key={s.id} className="border-top">
                  <CTableDataCell className="fw-semibold text-start">{s.name}</CTableDataCell>
                  {shown.map((p) => {
                    if (p.id === s.id)
                      return (
                        <CTableDataCell key={p.id} className="text-body-tertiary">
                          -
                        </CTableDataCell>
                      )
                    const on = parents.includes(p.id)
                    const loop = wouldCycle(cfgServices, s.id, p.id)
                    return (
                      <CTableDataCell key={p.id} title={loop && !on ? t('{{name}} already depends on {{name2}} - a loop', { name: p.name, name2: s.name }) : undefined}>
                        <CFormCheck
                          className="d-inline-block"
                          checked={on}
                          disabled={loop && !on}
                          invalid={on && cycles.has(s.id) && loop}
                          onChange={() => toggle(s.id, p.id)}
                          aria-label={t('{{name}} needs {{name2}}', { name: s.name, name2: p.name })}
                        />
                      </CTableDataCell>
                    )
                  })}
                </CTableRow>
              )
            })}
          </CTableBody>
        </CTable>
      </CCardBody>
    </CCard>
  )
}

export default ParentsPane
