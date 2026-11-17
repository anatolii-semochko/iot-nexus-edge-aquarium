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
  const loopTitle = (s, p) =>
    wouldCycle(cfgServices, s.id, p.id) && !(cfgServices[s.id]?.parents ?? []).includes(p.id)
      ? t('{{name}} already depends on {{name2}} - a loop', { name: p.name, name2: s.name })
      : undefined
  // a box: service `s` needs `p` (`label` - shown next to it, the phone's cards)
  const parentCheck = (s, p, label) => {
    const on = (cfgServices[s.id]?.parents ?? []).includes(p.id)
    const loop = wouldCycle(cfgServices, s.id, p.id)
    return (
      <CFormCheck
        className={label ? undefined : 'd-inline-block'}
        id={label ? `parent-${s.id}-${p.id}` : undefined}
        label={label}
        checked={on}
        disabled={loop && !on}
        invalid={on && cycles.has(s.id) && loop}
        onChange={() => toggle(s.id, p.id)}
        aria-label={t('{{name}} needs {{name2}}', { name: s.name, name2: p.name })}
      />
    )
  }
  return (
    <CCard className="shadow-sm">
      <CCardBody className="p-3">
        <div className="form-text mt-0 mb-2">{t('A service runs only while the services ticked in its row work.')}</div>
        <div className="d-none d-md-block">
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
                      return (
                        <CTableDataCell key={p.id} title={loopTitle(s, p)}>
                          {parentCheck(s, p)}
                        </CTableDataCell>
                      )
                    })}
                  </CTableRow>
                )
              })}
            </CTableBody>
          </CTable>
        </div>
        {/* a phone: a card per service - what it needs, ticked by name (the grid is 8 columns wide) */}
        <div className="d-md-none">
          {rows.map((s) => (
            <div key={s.id} className="border-top py-2">
              <div className="fw-semibold mb-1">{s.name}</div>
              <div className="d-flex flex-wrap column-gap-3">
                {shown
                  .filter((p) => p.id !== s.id)
                  .map((p) => (
                    <span key={p.id} title={loopTitle(s, p)}>
                      {parentCheck(s, p, p.name)}
                    </span>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </CCardBody>
    </CCard>
  )
}

export default ParentsPane
