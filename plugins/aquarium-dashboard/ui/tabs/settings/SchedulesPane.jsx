import React, { useRef, useState } from 'react'
import { CButton, CCard, CCardBody, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react'
import { LIGHT_PARENT } from '../../../../aquarium/services.ts'
import { DEVICE_ICONS } from '../../deviceIcons'
import ScheduleModal from '../../ScheduleModal'
import { configsOf, SERVICE_NAMES } from '../../serviceModel'
import { ScheduleIcon } from '../../serviceIcons'

// Service -> Settings -> Schedules (AGENTS_TO_DO.md 2026-10-14; was the
// calendar on each Control card): every service the aquarium has with
// its schedule in short and the gaps against its parents' schedules;
// Edit opens the service's schedule form (ScheduleModal - each schedule
// is its module's own setting). The light's schedule is its program -
// the Main Light tab.

const windowsText = (list) => (list?.length ? list.map((w) => `${w.on}-${w.off}`).join(', ') : 'never')

// A service's schedule in words.
const scheduleText = (id, cfg, live) => {
  switch (id) {
    case 'filtration':
    case 'heating':
      return windowsText(cfg.services[id].schedule)
    case 'aeration':
      return cfg.control.aeration.mode === 'oxygen'
        ? `By O2 (AUTO); fallback ${windowsText(cfg.control.aeration.windows)}`
        : windowsText(cfg.control.aeration.windows)
    case 'waterExchange':
      return `Doses at ${cfg.control.waterChange.times.join(', ') || 'no time'}`
    case 'co2':
      return live.light
        ? `From ${cfg.co2.window.startBeforeLightMin} min before the light comes on to ${cfg.co2.window.stopBeforeLightEndMin} min before it goes off`
        : windowsText(cfg.co2.window.schedule)
    case 'nutrition':
      return live.light && cfg.dosing.timing.mode === 'beforeLight'
        ? `${cfg.dosing.timing.beforeLightMin} min before the light comes on`
        : `Daily at ${cfg.dosing.timing.time}`
    case 'uv':
      return windowsText(cfg.control.uv.windows)
    default:
      // an internal filter - its services schedule
      return id.startsWith('internalFilter') ? windowsText(cfg.services[id]?.schedule) : ''
  }
}

// `live` - useAquariumLive's result; `services` - servicesView;
// `onOpenTab(key)` - switches the Service popup's tab (the light's program).
const SchedulesPane = ({ live, services, onOpenTab }) => {
  const root = useRef(null)
  const [open, setOpen] = useState(null)
  const cfg = configsOf(live)
  const shown = services.filter((s) => s.installed)
  const container = root.current?.closest('.modal') ?? null
  return (
    <div ref={root}>
      <CCard className="shadow-sm">
        <CCardBody className="p-3">
          <CTable small borderless className="align-middle mb-0">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell className="small">Service</CTableHeaderCell>
                <CTableHeaderCell className="small">Schedule</CTableHeaderCell>
                <CTableHeaderCell />
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {shown.map((s) => {
                const Icon = DEVICE_ICONS[s.icon]
                const light = s.id === LIGHT_PARENT
                return (
                  <CTableRow key={s.id} className="border-top">
                    <CTableDataCell style={{ width: '14rem' }}>
                      <span className="d-inline-flex align-items-center gap-2 fw-semibold">
                        <span style={{ width: '1.6rem', height: '1.6rem', color: 'var(--cui-secondary-color)' }}>
                          <Icon />
                        </span>
                        {s.name}
                      </span>
                    </CTableDataCell>
                    <CTableDataCell>
                      <div className="small">
                        {light ? 'Its program (year / month / week / day profiles)' : scheduleText(s.id, cfg, live)}
                      </div>
                      {s.gaps.length > 0 && (
                        <div className="small text-danger">
                          {s.gaps.map((g) => `${SERVICE_NAMES[g.parent]} doesn't run ${g.on}-${g.off}`).join('; ')}
                        </div>
                      )}
                    </CTableDataCell>
                    <CTableDataCell className="text-end" style={{ width: '9rem' }}>
                      <CButton
                        size="sm"
                        color={s.gaps.length > 0 ? 'danger' : 'primary'}
                        variant="outline"
                        className="d-inline-flex align-items-center gap-1"
                        onClick={() => (light ? onOpenTab?.('mainLight') : setOpen(s.id))}
                        title={light ? 'The light program - Main Light' : `${s.name} - edit the schedule`}
                      >
                        <span style={{ width: '1.1rem', height: '1.1rem' }}>
                          <ScheduleIcon />
                        </span>
                        {light ? 'Main Light' : 'Edit'}
                      </CButton>
                    </CTableDataCell>
                  </CTableRow>
                )
              })}
            </CTableBody>
          </CTable>
        </CCardBody>
      </CCard>
      {open && (
        <ScheduleModal service={services.find((s) => s.id === open)} live={live} container={container} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}

export default SchedulesPane
